import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/**
 * *Environment files:
 * - production (`NODE_ENV=production`): `apps/api/.env.production` this app's keys only
 * (generate with `pnpm env:productoin`),
 * - developnent: the monorepo's global rot `.env`, shared by every app.
 * - test: no file - the test runner provides everything.
 * variables aleady in ` process.env ` set by the host always win over files .
 */

const here = path.dirname(fileURLToPath(import.meta.url));

function findUp(start: string, marker: string): string | undefined {
  let dir = start;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(path.join(dir, marker))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

function loadEnvFiles(): string | undefined {
  const mode = process.env.NODE_ENV;
  if (mode === "test") return undefined;

  // From src/config or dist/config: the mearest package.json is apps/api, the workspace file is the repo root.
  const appDir = findUp(here, "package.json");
  const repoRoot = findUp(here, "pnpm-workspace.yaml");

  //   Development also reads an optional, git-ignored root `.env.local` first: its values win
  //   over `.env` (loadEnvFile never overwrites a variable that is already set),
  // so a machine
  const candidates =
    mode === "production"
      ? [appDir && path.join(appDir, ".env.production")]
      : [repoRoot && path.join(repoRoot, ".env.local"), repoRoot && path.join(repoRoot, ".env")];

  const files = candidates.filter((candidate): candidate is string =>
    Boolean(candidate && existsSync(candidate)),
  );
  for (const file of files) process.loadEnvFile(file);
  return files.at(-1);
}

export const loadedEnvFile = loadEnvFiles();

const list = z
  .string()
  .default("")
  .transform((value) =>
    value
      .replace(/[[\]]/g, "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );

const optional = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(8000),
    API_PORT: z.coerce.number().int().positive().optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),

    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
    MONGODB_DB_NAME: optional,

    /** Browser origins allowed to call the API (storefront, admin, ...) */
    CORS_ORIGINS: list.default(["http://localhost:3000", "http://localhost:3001"]),

    /**Firebase Admin credentials - the same firebase project the storefront uses. */

    FIREBASE_PROJECT_ID: optional,
    FIREBASE_CLIENT_EMAIL: optional,
    FIREBASE_PRIVATE_KEY: optional,
    /**Firt sign-9n fron one of these emails is promoted to admin. */

    ADMIN_EMAILS: list,

    IMAGEKIT_PUBLIC_KEY: optional,
    IMAGEKIT_PRIVATE_KEY: optional,
    IMAGEKIT_URL_ENDPOINT: optional,

    /**ROOT FOLDER IN THE IMAGEKIT media library. */
    IMAGEKIT_ROOT_FOLDER: z.string().default("dzfarm"),

    /**
     * Sanity - orders and reviews are still written there by the storefront , so the
     * API reads/moderates the live documents, EAch falls back to the stroefront's key.
     */
    SANITY_PROJECT_ID: optional,
    SANITY_DATASET: optional,
    SANITY_API_VERSION: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().default("2025-02-19"),
    ),
    /** Write token (status changes. moderation) . reads use it too when no read token is set.*/

    SANITY_API_TOKEN: optional,
    SANITY_API_READ_TOKEN: optional,

    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60 * 1000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),

    //   ------ Security group (auth/hardening) -----------
    /**
     * Sahred secret the storefron/admin **servers** send as `X-Internal_key` to
     * mint sessions (`POST /api/v1/auth/sesion`). > 32 chars; required in production
     */

    INTERNAL_API_KEY: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().min(32, "INTERNAL_API_KEY must be at least 32 characters").optional(),
    ),

    /**
     * Express `trust proxy`: hops of reverse proxies in front of the API (number),
     * `true`/`false`, or a comma-separated list of trusted submets/presents.
     */
    TRUST_PROXY: z
      .string()
      .default("1")
      .transform((value): boolean | number | string => {
        const trimmed = value.trim();
        if (/^\d+$/.test(trimmed)) return Number(trimmed);
        if (trimmed === "true") return true;
        if (trimmed === "false") return false;
        return trimmed;
      }),
    /** Requests still running after this many ms get a 503 `REAUEST_TIMEOUT`, */
    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
    /**
     * ------Checkout & payments -----
     * node: here i will add lemonsquezzy menthod of payment
     * stripe secret key sk_test / sk-live - lives only in the api
     */
    STRIPE_SECRET_KEY: optional,
    //   signing secret of the webhook endpoint (whsec_) for `/payments/stripe/webhook`
    //  note: here i will add chargily payment method
    STRIPE_WEBHOOK_SECRET: optional,
    SSLCOMMERZ_STORE_ID: optional,
    SSLCOMMERZ_STORE_PASSWORD: optional,

    // `true` -> securepay.sslcommerz.con anything else -> the sandbox.
    SSLCOMMERZ_IS_LIVE: z
      .string()
      .optional()
      .transform((value) => value?.trim().toLowerCase() === "true"),

    // pUblic storefron origin - paynent success/cancel redirects land there.
    STOREFRONT_URL: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z
        .string()
        .default("http://localhost:3000")
        .transform((value) => value.replace(/\/+$/, "")),
    ),
    /** Public iprigin of this API = SSLCommerz posts its callback there.
     */
    API_PUBLIC_URL: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z
        .string()
        .default("http://localhost:8000")
        .transform((value) => value.replace(/\/+$/, "")),
    ),
    /** GA4 Measurement Protocol - server-side `purchase` events after a Stripe payment . */
    GA4_MEASUREMENT_ID: optional,
    GA4_API_SECRET: optional,
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV !== "production") return;
    if (!value.INTERNAL_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["INTERNAL_API_KEY"],
        message: "INTERNAL_API_KEY is required in production (openssl rand - base64 48",
      });
    }
    if (value.CORS_ORIGINS.some((origin) => origin === "*" || origin.includes("*"))) {
      ctx.addIssue({
        code: "custom",
        path: ["CORE_ORIGINS"],
        message: "Wildcard origins are not allowed in production - list each origin",
      });
    }
  });

const parsed = envSchema.safeParse({
  ...process.env,
  PORT: process.env.PORT ?? process.env.API_PORT,
  // The Admin SDK project id is the same project as the web SDK's.
  FIREBASE_PROJECT_ID:
    process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  // Sanity keys default to the storefront's (same project and dataset).
  SANITY_PROJECT_ID: process.env.SANITY_PROJECT_ID || process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
  SANITY_DATASET: process.env.SANITY_DATASET || process.env.NEXT_PUBLIC_SANITY_DATASET,
  SANITY_API_VERSION: process.env.SANITY_API_VERSION || process.env.NEXT_PUBLIC_SANITY_API_VERSION,
  //   The storefront's own base url doubles as its public origin.

  STOREFRONT_URL: process.env.STOREFRONT_URL || process.env.NEXT_PUBLIC_BASE_URL,
});

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  • ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(
    `Invalid API environment:\n${issues}\nDevelopent: fill in the root .env.
        Production: run 'pnpm env:production' and edit apps/api/.env.production.`,
  );
}

export const env = parsed.data;
export type Env = typeof env;

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";

export const firebaseConfigured = Boolean(
  env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY,
);

export const imageKitConfigured = Boolean(
  env.IMAGEKIT_PRIVATE_KEY && env.IMAGEKIT_PUBLIC_KEY && env.IMAGEKIT_URL_ENDPOINT,
);

/** orders payments and reviews endpoints need a Sanity project, dataset and a token. */
export const sanityConfigured = Boolean(
  env.SANITY_PROJECT_ID &&
    env.SANITY_DATASET &&
    (env.SANITY_API_TOKEN || env.SANITY_API_READ_TOKEN),
);

/** Stripe checkout needs the secret key; the webhook also needs its signing secret */
export const stripeConfigured = Boolean(env.STRIPE_SECRET_KEY);
export const stripeWebhookConfigured = Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);

export const sslconmmerzConfigured = Boolean(
  env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD,
);
