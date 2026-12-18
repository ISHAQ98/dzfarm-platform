import { z } from "zod";

/** 24-char hex MongoDB ObjectId, as it travels over the wire. */
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
export type ObjectIdString = z.infer<typeof objectIdSchema>;

/** URL-safe slug: lowercase words joined by single hyphens. */
export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

/** Optional text field: empty strings from forms become `undefined`. */
export const optionalText = (max = 5000) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().max(max).optional(),
  );

/**
 * An image hosted on ImageKit (or, for legacy data not yet migrated, any https CDN).
 * `fileId` is ImageKit's id — required to delete or replace the file later.
 */
export const imageSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  fileId: z.string().optional(),
  filePath: z.string().optional(),
  alt: z.string().max(300).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type Image = z.infer<typeof imageSchema>;

/** Boolean that also accepts "true"/"false" query-string values. */
export const booleanish = z.preprocess((value) => {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return value;
}, z.boolean());

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

/** Every successful API response. `meta` is present on paginated lists. */
export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiErrorBody;

/** Fields every persisted document carries in API responses. */
export interface Persisted {
  _id: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Catalog documents migrated from (or mirrored to) the storefront's Sanity dataset.
 * `sanityId` is the Sanity document `_id` the storefront's carts, wishlists, orders and
 * reviews reference (`null` when the record has no Sanity counterpart). Populated
 * references carry it too.
 */
export interface SanityLinked {
  sanityId?: string | null;
}

/**
 * Outcome of mirroring an admin write to Sanity (product create/update/stock/delete).
 * `ok: false` means the MongoDB write succeeded but Sanity is out of date — the
 * `sync:sanity-products` script repairs it. `skipped` when Sanity is not configured.
 */
export interface SanitySyncResult {
  ok: boolean;
  error?: string;
  skipped?: boolean;
  /** The Sanity document the product is mirrored to. */
  sanityId?: string;
  /** Delete only: Sanity kept the document because others reference it; it is flagged `isDeleted`. */
  softDeleted?: boolean;
}

/**
 * A MongoDB ObjectId, a Sanity document id or a slug — all match this
 * (letters, digits, `.`, `_`, `-`; Sanity ids are at most 128 characters).
 */
export const catalogRefSchema = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9._-]+$/, "Invalid id or slug");

/** `"a,b,c"` → `["a", "b", "c"]` (empty items dropped), each item validated, at most `max`. */
export function commaListSchema<T extends z.ZodType<unknown, string>>(item: T, max: number) {
  return z
    .string()
    .optional()
    .transform((value) =>
      value
        ? value
            .split(",")
            .map((part) => part.trim())
            .filter(Boolean)
        : undefined,
    )
    .pipe(z.array(item).max(max).optional());
}

/** Mirrors the storefront role model (Firebase custom claim `role`). */
export const userRoles = ["user", "admin", "vendor", "employee"] as const;
export const userRoleSchema = z.enum(userRoles);
export type UserRole = z.infer<typeof userRoleSchema>;

export const idParamsSchema = z.object({ id: objectIdSchema });
export const slugParamsSchema = z.object({ slug: slugSchema });

type StripDefault<S> = S extends z.ZodDefault<infer Inner> ? Inner : S;
type UpdateShape<T extends z.ZodRawShape> = { [K in keyof T]: z.ZodOptional<StripDefault<T[K]>> };

/**
 * Schema for PATCH bodies: every field optional and **no defaults**.
 * (Zod's `.partial()` keeps defaults, so a partial update would silently
 * reset omitted fields like `stock` or `categories`.)
 */
export function updateSchemaOf<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
): z.ZodObject<UpdateShape<T>> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const inner =
      field instanceof z.ZodDefault ? (field.unwrap() as z.ZodType) : (field as z.ZodType);
    shape[key] = inner.optional();
  }
  return z.object(shape) as unknown as z.ZodObject<UpdateShape<T>>;
}
