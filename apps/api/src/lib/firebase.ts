import { type App, cert, getApps, initializeApp } from "firebase-admin/app";
import { type Auth, type DecodedIdToken, getAuth } from "firebase-admin/auth";
import { env, firebaseConfigured } from "../config/env.js";
import { AppError } from "./errors.js";

let app: App | undefined;

function firebaseApp(): App {
  if (!firebaseConfigured) {
    throw AppError.unavailable(
      "Authentication is not configured on this server (set FIREBASE_* in apps/api/.env)",
    );
  }
  if (!app) {
    app =
      getApps()[0] ??
      initializeApp({
        credential: cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          // Keys stored in .env files carry escaped newlines.
          privateKey: env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
        }),
      });
  }
  return app;
}

export function firebaseAuth(): Auth {
  return getAuth(firebaseApp());
}

const SESSION_ISSUER_PREFIX = "https://session.firebase.google.com/";

/** read the unverifide `iss` clain to pick the right verifier. Never trusted on its own */
function unverifiedIssuer(token: string): string | undefined {
  const payload = token.split(".")[1];
  if (!payload) return undefined;
  try {
    const json = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      iss?: unknown;
    };
    return typeof json.iss === "string" ? json.iss : undefined;
  } catch {
    return undefined;
  }
}

/** Verify either credential the DzFarm apps hold:
 * - a Firebase **Id token** (mobile app, broweser ` getIdToken()`), or
 * a Firebase **session cookie** (`_session`, minted by the storefront/admin).
 * Both are checked against revocation so a singned-out user loses access at once
 */
export async function verifyFirebaseToken(token: string): Promise<DecodedIdToken> {
  const auth = firebaseAuth();
  try {
    if (unverifiedIssuer(token)?.startsWith(SESSION_ISSUER_PREFIX)) {
      return await auth.verifySessionCookie(token, true);
    }
    return await auth.verifyIdToken(token, true);
  } catch {
    throw AppError.unauthorized("Invalid or expired credentials");
  }
}
