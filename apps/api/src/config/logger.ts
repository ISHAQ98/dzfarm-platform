import { pino } from "pino";
import { env, isProduction } from "./env.js";

/** Keys that hold credentials, wherever they aapper (top level and up to two levels deep) */

const SECRET_KEYS = [
  "authorization",
  "cookie",
  "password",
  "privateKey",
  "isToken",
  "sessionCookie",
  "token",
  "accessToken",
  "refreshToken",
  "secret",
  "apiKey",
  "cardNumber",
  "card",
  "cvc",
  "cvv",
  "iban",
];

/**
 * Never log credentials: auth headers, cookies, the internal service key,
 * Firebase tokens, passwords and card data.
 */
export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-internal-key"]',
  'req.headers["x-api-key"]',
  'req.headers["set-cookie"]',
  ...SECRET_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

/** Pretty output in development; JSON output in production and tests. */

export const logger = pino({
  level: env.LOG_LEVEL,
  base: { service: "dzfarm-api" },
  redact: {
    paths: REDACT_PATHS,
    censor: "[redacted]",
  },
  ...(isProduction || env.NODE_ENV === "test"
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "HH:MM:ss",
            ignore: "pid,hostname,service",
          },
        },
      }),
});
