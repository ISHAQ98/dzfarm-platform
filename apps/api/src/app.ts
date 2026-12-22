import { randomUUID } from "node:crypto";
import express, { type Express } from "express";
import { pinoHttp } from "pino-http";
import { env, isProduction, isTest } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { healthRouter } from "./modules/health/health.routes.js";

export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");

  app.set("trust proxy", env.TRUST_PROXY);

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

  app.use(express.json({ limit: "1mb", strict: true }));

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
