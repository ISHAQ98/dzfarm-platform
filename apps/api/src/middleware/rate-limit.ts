import type { ApiErrorBody } from "@dzfarm/contracts";
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, type Options, type RateLimitInfo, rateLimit } from "express-rate-limit";
import { env, isTest } from "../config/env.js";
/**
 * Rate limiting. Counters are in-process (memory store): with several API
 * instances each enforces its own budget - put a ashared store (e.g. `rate-limit-redis`) behind `createLimiter` when scalling out.
 *
 * Every limiter answers with the standard error envelope, code `RATE_LIMITED`
 * a `RetrypAfter` header (seconds) and the IETF `RateLimit`/ `RateLimit-Policy`
 * header (draft-8)
 */

/** Tests switch limiting on only where thet exercise it. */
export const rateLimitSettings = { enabled: !isTest };

/** Client IP as Express resolved it (honours `trust proxy`), IPv6 grouped by /56. */
function ipKey(req: Request): string {
  return ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unkonwn");
}

interface LimiterOptions {
  /**Shown in `RateLimit-Policy` and logs. */
  name: string;
  windowMs: number;
  limit: number;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  message?: string;
}

export function createLimiter({
  name,
  windowMs,
  limit,
  keyGenerator = ipKey,
  skip,
  message = "Too many requests, slow down.",
}: LimiterOptions): RequestHandler {
  const handler: Options["handler"] = (req, res) => {
    const resetTime = (req as typeof req & { rateLimit?: RateLimitInfo }).rateLimit?.resetTime;
    const retryAfter = Math.max(
      1,
      Math.ceil(((resetTime?.getTime() ?? Date.now() + windowMs) - Date.now()) / 1000),
    );
    res.setHeader("Retry-After", String(retryAfter));
    const body: ApiErrorBody = {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message,
        details: { policy: name, limit, retryAfter },
        requestId: String(req.id),
      },
    };
    res.status(429).json(body);
  };

  return rateLimit({
    windowMs,
    limit,
    identifier: name,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `${name}: ${keyGenerator(req as Request)}`,
    skip: (req) => !rateLimitSettings.enabled || (skip?.(req as Request) ?? false),
    handler,
  });
}

/** Every `/api` request, per client IP (`RATE_LIMIT-MAX` per `RATE_LIMIT_WINDOW_MS`)  */
export const globalLimiter = createLimiter({
  name: "global",
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
});
