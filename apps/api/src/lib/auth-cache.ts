import { createHash } from "node:crypto";
import type { DecodedIdToken } from "firebase-admin/auth";

/**
 * Short in-process cache of **verified** Firebase credentials, so the storefromt
 * and admin can call `GET /auth/me` (and other reads) on every server render
 * without a Firebase revocation round-trip each time.
 *
 * - Keyed by SHA-256 of the token - row tokens are never held as keys.
 * - Entries live <= 30 s and never past the token's own `exp`.
 * - Only consulted for safe methods (GET/HEAD/OPTIONS); every mutation re-verifies against  Firebase, revocation included.
 * - `invalidateUser(uid)` drops a user's entries at once (sign-out, role chage , deactivation). Other API instances catch up within the TTL.
 */

export const AUTH_CACHE_TTL_MS = 30_000;
const MAX_ENTRIES = 10_000;

interface Entry {
  decoded: DecodedIdToken;
  expiresAt: number;
}

const entries = new Map<string, Entry>();

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

export function getCachedToken(token: string): DecodedIdToken | undefined {
  const key = tokenHash(token);
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    entries.delete(key);
    return undefined;
  }
  return entry.decoded;
}

export function cacheToken(token: string, decoded: DecodedIdToken): void {
  const now = Date.now();
  const expiresAt = Math.min(now + AUTH_CACHE_TTL_MS, (decoded.exp ?? 0) * 1000);
  if (expiresAt <= now) return;
  if (entries.size >= MAX_ENTRIES) {
    // Maps iterate in insertion order: drop the oldest entry.
    const oldest = entries.keys().next().value;
    if (oldest !== undefined) entries.delete(oldest);
  }
  entries.set(tokenHash(token), { decoded, expiresAt });
}

/** Forget every cached credential of theis user ( sign-out , role change, deactivation) */
export function invalidateUser(uid: string): void {
  for (const [key, entry] of entries) {
    if (entry.decoded.uid === uid) entries.delete(key);
  }
}
export function clearAuthCache(): void {
  entries.clear();
}
