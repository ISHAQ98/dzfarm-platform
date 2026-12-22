import { randomUUID } from "node:crypto";
import compression from "compression";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env, isProduction, isTest } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { globalLimiter } from "./middleware/rate-limit.js";
import {
  noStoreForCredentials,
  parseQueryString,
  rejectForeignOrigins,
  rejectUnsafeInput,
  requestTimeout,
  requireJsonBody,
} from "./middleware/security.js";
import { healthRouter } from "./modules/health/health.routes.js";

/** Strict headers for a JSON API: nothing may render, frame or embed its responses */
const apiHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  // note: change it to avoid error ( chatgpt recommendation)
  // crossOriginEmbedderPolicy: { policy: "same-site" },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: "same-origin" },
  referrerPolicy: { policy: "no-referrer" },
  strictTransportSecurity: isProduction
    ? { maxAge: 63_072_000, includeSubDomains: true, preload: false }
    : false,
  xFrameOptions: { action: "deny" },
});
export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");

  app.set("trust proxy", env.TRUST_PROXY);
  // qs with hard limits and no prototype keys (see middleware/security.ts)

  app.set("query parser", parseQueryString);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id =
          typeof incoming === "string" && /^[\w.-]{1,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      autoLogging: !isTest,
      customLogLevel: (_req, res, error) =>
        error || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
    }),
  );

  app.use(apiHelmet);
  app.use(
    cors({
      origin(origin, callback) {
        // Server-to-server calls and native apps send no Origin header.
        // Disallowed origins get no CORS headers (and a 403 from rejectForeignOrigins).
        if (!origin || env.CORS_ORIGINS.includes(origin)) return callback(null, true);
        callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      // X-Internal-Key is deliberately absent: browsers can never send it.
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id", "RateLimit", "RateLimit-Policy", "Retry-After"],
      maxAge: 600,
    }),
  );

  app.use(rejectForeignOrigins);
  app.use(compression());
  app.use("/api", requestTimeout(env.REQUEST_TIMEOUT_MS));
  app.use("/api", globalLimiter);

  // JSON only (415 otherwise).
  app.use("/api", requireJsonBody());
  app.use(express.json({ limit: "1mb", strict: true }));
  app.use(rejectUnsafeInput);
  app.use(noStoreForCredentials);

  app.use("/health", healthRouter);

  app.get("/", (_req, res) => {
    res.json({
      success: true,
      data: {
        name: "DzFarm API",
        version: "v1",
        health: "/health",
      },
    });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  if (!isProduction) logger.debug("App created in %s mode", env.NODE_ENV);

  return app;
}
