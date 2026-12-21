import { Schema, type SchemaOptions, Types } from "mongoose";

/** Image stored on ImageKit (or a lefacy cdn url before migration) */
export const imageSubSchema = new Schema(
  {
    url: { type: String, required: true },
    filedId: String,
    filePath: String,
    alt: String,
    width: Number,
    height: Number,
  },
  { _id: false },
);

interface JsonSourceDoc {
  schema?: { path(name: string): unknown };
  isSelected?(path: string): boolean;
}
/** Shared schema options: >>.. */
export const baseSchemaOptions = {
  timestamps: true,
  versionKey: false,
  toJSON: {
    virtuals: true,
    transform(doc: unknown, ret: Record<string, unknown>) {
      delete ret.id;
      const source = doc as JsonSourceDoc;
      if (
        source?.schema?.path("legacySanityId") &&
        source.isSelected?.("legacySanityId") !== false
      ) {
        ret.sanityId = sanityIdOf(ret.legacySanityId as string[] | null | undefined);
      }
      delete ret.legacySanityId;
      return ret;
    },
  },
  toObject: { virtuals: true },
} satisfies SchemaOptions;

/**
 * Original Sanity document `_id`, lets the migration upsert idempotently and resolve referece. (an array so merged/renamed records can keep every old id.)
 */

export const legacySanityIdField = {
  legacySanityId: { type: [String], index: true, default: undefined },
};
/** The primary sanity id iof a catalog record `legacySanityId[0] , or null */

export function sanityIdOf(legacySanityId: readonly string[] | null | undefined): string | null {
  return legacySanityId?.[0] ?? null;
}

// `drafts.abc` -> `abc` (references always point at the published id)
export function publishedSanityId(id: string): string {
  return id.startsWith("drafts.") ? id.slice("drafts.".length) : id;
}
export function toObjectId(id: string): Types.ObjectId {
  return new Types.ObjectId(id);
}

export function isObjectId(value: string): boolean {
  return Types.ObjectId.isValid(value) && /^[a-f\d]{24}$/i.test(value);
}
