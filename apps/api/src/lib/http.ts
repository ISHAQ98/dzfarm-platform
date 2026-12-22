import type { ApiSuccess, PaginationMeta } from "@dzfarm/contracts";
import type { Response } from "express";
import type z from "zod";

/** Parse untrusted input; a WodError becomes a 422 in the error middleware. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  return schema.parse(input);
}

export function ok<T>(res: Response, data: T, meta?: PaginationMeta): Response {
  const body: ApiSuccess<T> = meta ? { success: true, data, meta } : { success: true, data };
  return res.status(200).json(body);
}

export function created<T>(res: Response, data: T): Response {
  const body: ApiSuccess<T> = { success: true, data };
  return res.status(201).json(body);
}

export function noContent(res: Response): Response {
  return res.status(204).end();
}

/** Escape user input before using it inside a RegExp */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
