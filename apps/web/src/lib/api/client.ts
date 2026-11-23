import type { z } from "zod";
import { mocksEnabled } from "../config";
import { mockFetch } from "../mocks/handler";
import { ApiError, parseApiError } from "./errors";

export interface RequestOptions<T> {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  idempotencyKey?: string;
}

let requestSequence = 0;

export async function apiRequest<T>(path: string, options: RequestOptions<T>): Promise<T> {
  const requestId = `web_${Date.now().toString(36)}_${(requestSequence += 1)}`;
  const headers = new Headers({
    Accept: "application/json",
    "X-Request-Id": requestId,
  });
  const binaryBody = options.body instanceof Blob ? options.body : undefined;
  if (options.body !== undefined && !binaryBody) headers.set("Content-Type", "application/json");
  if (binaryBody?.type) headers.set("Content-Type", binaryBody.type);
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);

  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "include",
    headers,
    signal: options.signal,
    body: binaryBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  };

  const response = mocksEnabled ? await mockFetch(path, init) : await fetch(path, init);

  if (!response.ok) throw await parseApiError(response);
  const payload: unknown = await response.json();
  const parsed = options.schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiError({
      status: 502,
      code: "SCHEMA_UNSUPPORTED",
      message: "The server response did not match the shared contract.",
      requestId,
      details: parsed.error.flatten(),
    });
  }
  return parsed.data;
}
