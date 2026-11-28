import { NextResponse } from "next/server";

export type ErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_error"
  | "rate_limited"
  | "conflict"
  | "storage_unavailable"
  | "internal_error";

const statusByCode: Record<ErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  validation_error: 422,
  rate_limited: 429,
  conflict: 409,
  storage_unavailable: 503,
  internal_error: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = statusByCode[code];
    this.details = details;
  }
}

export function errorResponse(error: unknown, requestId: string) {
  const appError =
    error instanceof AppError
      ? error
      : new AppError(
          "internal_error",
          "Something failed on our side. Nothing was changed. Try again.",
        );

  if (!(error instanceof AppError)) {
    console.error(`[${requestId}]`, error);
  }

  return NextResponse.json(
    {
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details ? { details: appError.details } : {}),
      },
      requestId,
    },
    {
      status: appError.status,
      headers: { "x-request-id": requestId },
    },
  );
}

export function okResponse<T>(data: T, requestId: string, init?: ResponseInit) {
  return NextResponse.json(data, {
    ...init,
    headers: { "x-request-id": requestId, ...init?.headers },
  });
}
