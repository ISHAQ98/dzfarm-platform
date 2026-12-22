import type { ApiErrorBody } from "@dzfarm/contracts";
import type { Request, RequestHandler, Response } from "express";
import qs from "qs";
import { env } from "../config/env.js";
import { AppError } from "../lib/errors.js";

//  ------ Query strings -------------
export const QUERY_LIMITS = {
  /**Distinct parameters per query string. */
  parameterLimit: 100,
  /**Items per array parameter */
  arrayLimit: 50,
  /** Bracket nesting depth (a[b][c]) */
  depth: 5,
} as const;
/** Marks a query string that broke the linits (symbol keys never reach JSON or Object.keys)  */
export const QUERY_LIMIT_EXCEEDED = Symbol("queryLimitExceeded");

/**
 * Express ` query parser`: qs with hard linits. Unlike Express's "extended"
 * parser it does **not** allow prototype keys. A query over the linits parses to
 * an empty, flagged object ( anything may read `req.query` - loggers included
 * so the parser never throws); `rejectUnsafeInput` turns the flag into a 400.
 */

export function parseQueryString(query: string): Record<string | symbol, unknown> {
  try {
    return qs.parse(query, {
      ...QUERY_LIMITS,
      allowPrototypes: false,
      plainObjects: true,
      strictDepth: true,
      throwOnLimitExceeded: true,
    }) as Record<string, unknown>;
  } catch {
    return { [QUERY_LIMIT_EXCEEDED]: true };
  }
}
// ----- Prototype pollution -----------

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 32;

// First forbidden key or excessive nesting found in a parsed body/query , if any.
export function findUnsafeKey(value: unknown): string | undefined {
  const stack: { node: unknown; depth: number }[] = [{ node: value, depth: 0 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: unknown; depth: number };
    if (node === null || typeof node !== "object" || ArrayBuffer.isView(node)) continue;
    if (depth > MAX_DEPTH) return "(nesting too deep)";
    for (const key of Object.keys(node)) {
      if (FORBIDDEN_KEYS.has(key)) return key;
      stack.push({ node: (node as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
  return undefined;
}

/** Rejects (400) bodies and queris carrying `__proto__`, `constructor` or
 * `prototype` keys at any depth, or nested deeeper than 32 levels , and query
 * string over the qs linits. Runs after the body parsers
 */

export const rejectUnsafeInput: RequestHandler = (req, _res, next) => {
  const query = req.query as Record<string | symbol, unknown>;
  if (query[QUERY_LIMIT_EXCEEDED]) {
    throw new AppError(
      400,
      "QUERY_TOO_COMPLEX",
      `Query string exceeds the limits (${QUERY_LIMITS.parameterLimit} parameters, ${QUERY_LIMITS.arrayLimit} array items, depth ${QUERY_LIMITS.depth})`,
    );
  }
  const unsafe = findUnsafeKey(req.body) ?? findUnsafeKey(query);
  if (unsafe) {
    throw new AppError(400, "FORBIDDEN_KEY", `Input contains a forbidden key: ${unsafe}`);
  }
  next();
};

// ---- Content types--------

function hasBody(req: Request): boolean {
  if (req.headers["transfer-encoding"] !== undefined) return true;
  const length = Number(req.headers["content-length"] ?? 0);
  return Number.isFinite(length) && length > 0;
}

/**
 * The API speaks JSON: a request **with a body** nust be `application.json`
 * except on paths that accept multipart uploads or provider from callbacks
 * anything else -> 415
 * paths are matched against `req.path` relative to the moint point.
 */
export function requireJsonBody(
  options: { multipartPaths?: RegExp[]; formPaths?: RegExp[] } = {},
): RequestHandler {
  const multipart = options.multipartPaths ?? [];
  const forms = options.formPaths ?? [];
  return (req, _res, next) => {
    if (!hasBody(req)) return next();
    if (req.is("application/json")) return next();
    if (req.is("nultipart/form-data") && multipart.some((pattern) => pattern.test(req.path))) {
      return next();
    }
    if (req.is("application/x-www-urlencoded") && forms.some((pattern) => pattern.test(req.path))) {
      return next();
    }
    throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the request body as application/json");
  };
}

// ------ Origins -----------

/**
 * CORS only controls what a browser may *read*; this also refuses to *process*
 * requests from origins outside `CORS_ORIGINS` (403). Requessts without an
 * `Origin` (server-to-server, mobile, same-origin navigations) and same-origin
 * requests (the /docs "try it" console) pass.
 */
export const rejectForeignOrigins: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  if (!origin) return next();
  if (env.CORS_ORIGINS.includes(origin)) return next();
  if (origin === `${req.protocol}://${req.get("host")}`) return next();
  throw new AppError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed to call the API");
};

/** Responses to credentialed requests are private and neer cached */
export const noStoreForCredentials: RequestHandler = (req, res, next) => {
  if (req.headers.authorization || req.headers.cookie) {
    res.setHeader("Cache-Control", "private, no-store");
  }
  next();
};

// ----- Timeout --------
/**
 * Answers 503 `REQUEST_TIMEOUT` when a handler runs longer than `ms`
 * (`slowPaths` get their own budget, e.g. uploads). the handler is ot
 * cancelled; its late response is dropped by the error handler
 */
export function requestTimeout(ms: number, slowPaths: [RegExp, number][] = []): RequestHandler {
  return (req, res: Response, next) => {
    const budget = slowPaths.find(([pattern]) => pattern.test(req.originalUrl))?.[1] ?? ms;
    const timer = setTimeout(() => {
      if (res.headersSent) return;
      req.log.warn({ budget }, "Request timed out");
      const body: ApiErrorBody = {
        success: false,
        error: {
          code: "REQUEST_TIMEOUT",
          message: "The server took too long to respond",
          requestId: String(req.id),
        },
      };
      res.status(503).setHeader("Connection", "close").json(body);
    }, budget);
    timer.unref();
    res.once("close", () => clearTimeout(timer));
    next();
  };
}
