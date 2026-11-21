import { describe, expect, it } from "vitest";
import { isSafeReturn } from "./return-to";

describe("return destinations", () => {
  it("allows same-origin paths and rejects external redirects", () => {
    expect(isSafeReturn("/app/pages/page_welcome")).toBe(true);
    expect(isSafeReturn("/invite/token")).toBe(true);
    expect(isSafeReturn("//evil.example")).toBe(false);
    expect(isSafeReturn("https://evil.example/app")).toBe(false);
  });
});
