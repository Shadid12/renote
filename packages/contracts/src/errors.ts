import { z } from "zod";

export const errorCodeSchema = z.enum([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "CONFLICT",
  "RATE_LIMITED",
  "LIMIT_EXCEEDED",
  "SCHEMA_UNSUPPORTED",
  "DEPENDENCY_UNAVAILABLE",
]);

export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const fieldErrorSchema = z.object({
  field: z.string(),
  message: z.string(),
});

export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    fieldErrors: z.array(fieldErrorSchema).optional(),
    requestId: z.string(),
    retryAfterSeconds: z.number().int().nonnegative().optional(),
  }),
});

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

export const successMetaSchema = z.object({
  nextCursor: z.string().nullable().optional(),
  requestId: z.string().optional(),
  totalCount: z.number().int().nonnegative().optional(),
});

export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z.object({
    data,
    meta: successMetaSchema.optional(),
  });
}
