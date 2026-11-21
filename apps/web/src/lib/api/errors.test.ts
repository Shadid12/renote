import { describe, expect, it } from "vitest";
import { ApiError, shouldRetry } from "./errors";

describe("retry policy", () => {
  it("does not retry auth, validation, or conflict failures", () => {
    const conflict = new ApiError({
      status: 409,
      code: "CONFLICT",
      message: "stale",
      requestId: "req_1",
    });
    expect(shouldRetry(0, conflict)).toBe(false);
    expect(
      shouldRetry(0, new ApiError({ status: 401, code: "UNAUTHENTICATED", message: "no", requestId: "req_2" })),
    ).toBe(false);
    expect(
      shouldRetry(0, new ApiError({ status: 422, code: "VALIDATION_ERROR", message: "bad", requestId: "req_3" })),
    ).toBe(false);
  });

  it("retries an unavailable dependency once", () => {
    const error = new ApiError({
      status: 503,
      code: "DEPENDENCY_UNAVAILABLE",
      message: "down",
      requestId: "req_4",
    });
    expect(shouldRetry(0, error)).toBe(true);
    expect(shouldRetry(2, error)).toBe(false);
  });
});
