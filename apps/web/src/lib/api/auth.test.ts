import { afterEach, describe, expect, it, vi } from "vitest";
import { authClient } from "./auth";

vi.mock("../config", () => ({ mocksEnabled: false }));

afterEach(() => vi.unstubAllGlobals());

describe("authentication service failures", () => {
  it("reports an unavailable worker rather than an incorrect password", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Couldn't find a local dev session", { status: 503 })),
    );
    const result = await authClient.signIn({
      email: "test@example.com",
      password: "test password",
    });
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(result.message).toContain("unavailable");
  });

  it("does not treat an HTML fallback as successful authentication", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<!doctype html><title>Renote</title>")),
    );
    expect(
      await authClient.signIn({ email: "test@example.com", password: "test password" }),
    ).toMatchObject({ ok: false, status: 502 });
  });

  it("preserves the server's verification error code", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { code: "EMAIL_NOT_VERIFIED", message: "Verify your email." } },
            { status: 403 },
          ),
        ),
    );
    expect(
      await authClient.signIn({ email: "test@example.com", password: "test password" }),
    ).toMatchObject({ ok: false, status: 403, code: "EMAIL_NOT_VERIFIED" });
  });
});
