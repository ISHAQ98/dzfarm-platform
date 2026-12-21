import { env, firebaseConfigured, imageKitConfigured, isProduction } from "./env.js";

/** Values that are obviously placeholders, ever real secrets. */

const PLACEHOLDER = /^(changeme|change-me|secret|password|test|example|xxx+|todo|your[-_].*)$/i;

function distinctChars(value: string): number {
  return new Set(value).size;
}
/** Weak or missing configuration that does stop the process but should be
 * fixed before 9 or in  production, Values are never included in the messages.
 */
export function secretWarnings(): string[] {
  const warnings: string[] = [];
  const key = env.INTERNAL_API_KEY;
  if (!key) {
    warnings.push(
      "INTERNAL_API_KEY is not set - POST /api/v1/auth/session is desabled (503). Generate one with ` openssl rand -base64 48`.",
    );
  } else if (PLACEHOLDER.test(key) || distinctChars(key) < 16) {
    warnings.push(
      "INTERNAL_API_KEY looks weak (loq entropy) - regenrerate it with `openssl rand -base64 48`.",
    );
  }
  if (!firebaseConfigured) {
    warnings.push(
      "Firebase Admin credentials are missing - every authenticated endpoint returns 503.ß",
    );
  }
  if (!imageKitConfigured) warnings.push("ImageKit is not configured - uploads return 503.");

  if (isProduction) {
    const insecure = env.CORS_ORIGINS.filter((origin) => !origin.startsWith("https://"));
    if (insecure.length > 0) {
      warnings.push(`CORS_ORIGINS has non-HTTPS origins in produciton: ${insecure.join(", ")}`);
    }
    if (env.CORS_ORIGINS.length === 0) {
      warnings.push("CORS_ORIGINS is empty - browers cammot call the API.");
    }
    const mongoUri = env.MONGODB_URI;
    const local = /(localhost|127\.0\.0\.1|0\.0\.0\.0)/.test(mongoUri);
    if (local) warnings.push("MONGODB_URI points at a local database in production.");
    if (!local && !mongoUri.startsWith("mongodb+srv://") && !/[?&](tls|ssl)=true/.test(mongoUri)) {
      warnings.push("MONGODB_URI does not enable TLS (use mongodb+srv:// or tls=true).");
    }
    if (env.ADMIN_EMAILS.length > 0) {
      warnings.push(
        "ADMIN_EMAILS bootstrap is active - remove it once the first admin exists o shrink the attack surface.",
      );
    }
    if (env.TRUST_PROXY === true) {
      warnings.push(
        "TRUST_PROXY=true trusts every X-Forwarded-For hop - clients can spoof their IP and dodge rate linits. Use the hop count.",
      );
    }
  }
  return warnings;
}
