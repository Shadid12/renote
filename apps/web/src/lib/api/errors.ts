import { errorEnvelopeSchema, type ErrorCode } from "@renote/contracts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly requestId: string;
  readonly fieldErrors: { field: string; message: string }[];
  readonly retryAfterSeconds?: number;
  readonly details?: unknown;

  constructor(input: {
    status: number;
    code: ErrorCode;
    message: string;
    requestId: string;
    fieldErrors?: { field: string; message: string }[];
    retryAfterSeconds?: number;
    details?: unknown;
  }) {
    super(input.message);
    this.name = "ApiError";
    this.status = input.status;
    this.code = input.code;
    this.requestId = input.requestId;
    this.fieldErrors = input.fieldErrors ?? [];
    this.retryAfterSeconds = input.retryAfterSeconds;
    this.details = input.details;
  }
}

const statusCodes: Record<number, ErrorCode> = {
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "VALIDATION_ERROR",
  429: "RATE_LIMITED",
  503: "DEPENDENCY_UNAVAILABLE",
};

export async function parseApiError(response: Response): Promise<ApiError> {
  const requestId = response.headers.get("x-request-id") ?? "unknown";
  const retryHeader = response.headers.get("retry-after");
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const parsed = errorEnvelopeSchema.safeParse(payload);
  if (parsed.success) {
    return new ApiError({
      status: response.status,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      requestId: parsed.data.error.requestId || requestId,
      fieldErrors: parsed.data.error.fieldErrors,
      retryAfterSeconds: parsed.data.error.retryAfterSeconds ?? (retryHeader ? Number(retryHeader) : undefined),
      details: payload,
    });
  }
  return new ApiError({
    status: response.status,
    code: statusCodes[response.status] ?? "DEPENDENCY_UNAVAILABLE",
    message: "The server returned an unexpected response.",
    requestId,
    retryAfterSeconds: retryHeader ? Number(retryHeader) : undefined,
  });
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (!isApiError(error)) return failureCount < 1;
  if ([401, 403, 404, 409, 422].includes(error.status)) return false;
  if (error.status === 429) return false;
  return error.status >= 500 || error.code === "DEPENDENCY_UNAVAILABLE";
}
