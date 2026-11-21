import { displayNameSchema, passwordSchema } from "@renote/contracts";
import { describe, expect, it } from "vitest";

describe("account validation", () => {
  it("accepts display names up to 80 trimmed characters and passwords with spaces", () => {
    expect(displayNameSchema.parse("  Ada Lovelace  ")).toBe("Ada Lovelace");
    expect(displayNameSchema.safeParse(" ").success).toBe(false);
    expect(displayNameSchema.safeParse("a".repeat(81)).success).toBe(false);
    expect(passwordSchema.parse("correct horse")).toBe("correct horse");
    expect(passwordSchema.safeParse("short-pass").success).toBe(false);
    expect(passwordSchema.safeParse("x".repeat(129)).success).toBe(false);
  });
});
