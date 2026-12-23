import { z } from "zod";
import type { Persisted, UserRole } from "./common.js";

// ─── Sign-in (server-to-server) ──────────────────────────────────

/**
 * Which app the session is for. `admin` only admits staff (admin | employee);
 * `seller` only admits accounts that have a seller shop (any status — the panel shows
 * pending, rejected and suspended shops their state; the API still serves shop data
 * to approved shops only).
 */
export const sessionAudiences = ["storefront", "admin", "seller"] as const;
export const sessionAudienceSchema = z.enum(sessionAudiences);
export type SessionAudience = z.infer<typeof sessionAudienceSchema>;

/** Session lifetimes per app, in milliseconds (Firebase allows 5 minutes to 14 days). */
export const SESSION_TTL_MS: Readonly<Record<SessionAudience, number>> = {
  storefront: 14 * 24 * 60 * 60 * 1000,
  admin: 5 * 24 * 60 * 60 * 1000,
  seller: 7 * 24 * 60 * 60 * 1000,
};

/**
 * `POST /api/v1/auth/session` body. Sent by the storefront / admin **server**
 * (never a browser) together with the `X-Internal-Key` header.
 */
export const sessionCreateSchema = z.object({
  /** A fresh Firebase ID token from `user.getIdToken()` (sign-in within the last 5 minutes). */
  idToken: z.string().trim().min(20).max(8192),
  audience: sessionAudienceSchema,
});
export type SessionCreateInput = z.infer<typeof sessionCreateSchema>;

/** The signed-in user as the API stores it (MongoDB `users`). */
export interface AuthUser extends Persisted {
  firebaseUid: string;
  email: string;
  displayName?: string;
  phone?: string;
  avatar?: { url: string; fileId?: string; alt?: string };
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string;
}

/**
 * `POST /api/v1/auth/session` response `data`. The calling Next server stores
 * `sessionCookie` in an HttpOnly cookie on its own domain for `maxAge` seconds,
 * and forwards it to the API as `Authorization: Bearer <sessionCookie>`.
 */
export interface SessionCreated {
  sessionCookie: string;
  /** ISO timestamp when the session cookie expires. */
  expiresAt: string;
  /** Cookie lifetime in seconds. */
  maxAge: number;
  role: UserRole;
  user: AuthUser;
}

// ─── Audit log ───────────────────────────────────────────────────

export const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Firebase uid or (case-insensitive) email of the staff member. */
  actor: z.string().trim().min(1).max(200).optional(),
  /** First path segment under `/api/v1`, e.g. `products`. */
  resource: z
    .string()
    .trim()
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Use the resource path segment, e.g. products")
    .optional(),
  resourceId: z.string().trim().min(1).max(200).optional(),
  method: z.enum(["POST", "PUT", "PATCH", "DELETE"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export interface AuditLogEntry {
  _id: string;
  actor: { uid: string; email?: string; role: UserRole };
  method: string;
  path: string;
  resource?: string;
  resourceId?: string;
  status: number;
  ip?: string;
  userAgent?: string;
  requestId?: string;
  createdAt: string;
}
