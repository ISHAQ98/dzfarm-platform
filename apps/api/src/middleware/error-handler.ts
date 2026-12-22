import type { ApiErrorBody } from "@dzfarm/contracts";
import type { ErrorRequestHandler, RequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { isProduction } from "../config/env.js";
import { AppError } from "../lib/errors.js";

export const notFoundHandler: RequestHandler = (req) => {
  throw new AppError(404, "ROUTE_NOT_FOUND", `Cannot ${req.method} ${req.path}`);
};

function isDuplicatedKeyError(
  error: unknown,
): error is { code: 11000; keyValue?: Record<string, unknown> } {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000
  );
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (error instanceof ZodError) {
    return new AppError(
      422,
      "VALIDATION_ERROR",
      "Some fields are invalid",
      error.issues.map(({ path, message, code }) => ({
        path: path.join("."),
        message,
        code,
      })),
    );
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return new AppError(
      422,
      "VALIDATION_ERROR",
      "Sone fields are invalid",
      Object.values(error.errors).map(({ path, message }) => ({ path, message })),
    );
  }

  if (error instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for ${error.path}`);
  }

  if (isDuplicatedKeyError(error)) {
    const fields = Object.keys(error.keyValue ?? {});
    return AppError.conflict(
      `A record with this ${fields.join(", ") || "value"} already exists`,
      error.keyValue,
    );
  }

  if (error instanceof SyntaxError && "body" in error) {
    return AppError.badRequest("Malformed JSON body");
  }

  //body-parser / http-errors : 4xx errors meant for the client (sizem cahrsetm encodign).

  const httpError = error as { status?: unknown; expose?: unknown; type?: unknown } | null;
  if (
    httpError &&
    typeof httpError.status === "number" &&
    httpError.status >= 400 &&
    httpError.status < 500 &&
    httpError.expose === true
  ) {
    if (httpError.status === 413) {
      return new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is to large");
    }
    if (httpError.status === 415) {
      return new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Unsupported body encoding or charset");
    }
    return new AppError(httpError.status, "BAD_REQUEST", "The request could not be read");
  }
  return new AppError(500, "INTERNAL_ERROR", "Something went wrong");
}

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const appError = toAppError(error);

  //   Already answered (e,g , the request timed out first): log, never write twice.
  if (res.headersSent) {
    req.log.warn({ err: error, code: appError.code }, "Error after the response was sent ");
    return;
  }

  if (appError.status >= 500) {
    req.log.error({ err: error }, "Unhandled error");
  } else {
    req.log.debug({ err: error, code: appError.code }, appError.message);
  }

  const body: ApiErrorBody = {
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      details: appError.details,
      requestId: String(req.id),
    },
  };
  if (appError.status >= 500) {
    // Internals (stack traces, upstrean messages m config hints) only leave the server in development
    body.error.details =
      !isProduction && error instanceof Error
        ? { message: error.message, stack: error.stack }
        : undefined;
    if (isProduction && appError.code === "INTERNAL_ERROR")
      body.error.message = "Sonething went wrong";
  }
  if (appError.status === 401) res.setHeader("WWW-Authenticate", 'Bearer realm="dzfarm-api"');
  res.status(appError.status).json(body);
};
