import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_PICTURE_SIZE, pictureUrl, uploadPicture } from "./pictures";

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify({ data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("uploadPicture", () => {
  it("reserves, uploads raw file bytes with credentials, then finalizes", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response({ id: "asset-1", state: "reserved", uploadUrl: "/ignored" }, 201),
      )
      .mockResolvedValueOnce(response({ id: "asset-1", state: "uploaded" }))
      .mockResolvedValueOnce(
        response({ id: "asset-1", state: "ready", mediaType: "image/png", size: 5 }),
      );
    vi.stubGlobal("fetch", fetch);
    const file = new File(["bytes"], "picture.png", { type: "image/png" });
    expect(await uploadPicture("page-1", file)).toBe("asset-1");
    expect(fetch).toHaveBeenCalledTimes(3);
    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe("/api/v1/pages/page-1/assets");
    expect(JSON.parse(init.body)).toEqual({
      filename: "picture.png",
      mediaType: "image/png",
      size: 5,
    });
    expect(fetch.mock.calls[1]![0]).toBe("/api/v1/assets/asset-1/content");
    expect(fetch.mock.calls[1]![1]).toMatchObject({
      method: "PUT",
      body: file,
      credentials: "include",
    });
    expect(fetch.mock.calls[1]![1].headers.get("Content-Type")).toBe("image/png");
    expect(fetch.mock.calls[2]![0]).toBe("/api/v1/assets/asset-1/finalize");
  });

  it("rejects unsupported types and empty or oversized files before requesting storage", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(
      uploadPicture("page", new File(["svg"], "picture.svg", { type: "image/svg+xml" })),
    ).rejects.toThrow("Choose a PNG");
    await expect(
      uploadPicture("page", new File([], "empty.png", { type: "image/png" })),
    ).rejects.toThrow("20 MB");
    const oversized = new File(["x"], "large.png", { type: "image/png" });
    Object.defineProperty(oversized, "size", { value: MAX_PICTURE_SIZE + 1 });
    await expect(uploadPicture("page", oversized)).rejects.toThrow("20 MB");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not finalize after an upload failure and attempts reservation cleanup", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ id: "asset", state: "reserved" }))
      .mockRejectedValueOnce(new Error("Disconnected"))
      .mockResolvedValueOnce(response({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(
      uploadPicture("page", new File(["png"], "p.png", { type: "image/png" })),
    ).rejects.toThrow("Disconnected");
    expect(fetch.mock.calls[2]).toEqual([
      "/api/v1/assets/asset",
      expect.objectContaining({ method: "DELETE" }),
    ]);
    expect(fetch.mock.calls.some(([path]) => path.endsWith("/finalize"))).toBe(false);
  });

  it("rejects a file whose server-detected type is not an image", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ id: "asset", state: "reserved" }))
      .mockResolvedValueOnce(response({ id: "asset", state: "uploaded" }))
      .mockResolvedValueOnce(
        response({ id: "asset", state: "ready", mediaType: "application/octet-stream" }),
      )
      .mockResolvedValueOnce(response({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(
      uploadPicture("page", new File(["not an image"], "fake.png", { type: "image/png" })),
    ).rejects.toThrow("not a supported picture");
  });

  it("encodes asset IDs in image URLs", () => {
    expect(pictureUrl("a/b?c")).toBe("/api/v1/assets/a%2Fb%3Fc/content");
  });
});
