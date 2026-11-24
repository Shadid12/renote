import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../lib/api/client";
import { audioUrl, formatRecordingTime, MAX_AUDIO_SIZE, uploadRecording } from "./audio";
import { audioRange, recordingMediaType } from "../../../../api/src/audio";
import { markdown, plainText, validateDocument } from "../../../../../packages/editor-schema";

vi.mock("../../lib/api/client", () => ({ apiRequest: vi.fn() }));
describe("audio recordings", () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());
  afterEach(() => vi.restoreAllMocks());

  it("uploads a recorded blob through reservation, upload, and finalization", async () => {
    vi.mocked(apiRequest)
      .mockResolvedValueOnce({ data: { id: "audio/id", state: "reserved" } })
      .mockResolvedValueOnce({ data: { id: "audio/id", state: "uploaded" } })
      .mockResolvedValueOnce({ data: { id: "audio/id", state: "ready", mediaType: "audio/webm" } });
    const blob = new Blob(["audio"], { type: "audio/webm;codecs=opus" });
    const signal = new AbortController().signal;
    expect(await uploadRecording("page/id", blob, signal)).toBe("audio/id");
    expect(apiRequest).toHaveBeenNthCalledWith(
      1,
      "/api/v1/pages/page%2Fid/assets",
      expect.objectContaining({
        body: { filename: expect.stringMatching(/\.webm$/), mediaType: "audio/webm", size: 5 },
        signal,
      }),
    );
    expect(apiRequest).toHaveBeenNthCalledWith(
      2,
      audioUrl("audio/id"),
      expect.objectContaining({ method: "PUT", body: blob, signal }),
    );
  });

  it("rejects invalid and oversized recordings before reserving storage", async () => {
    await expect(uploadRecording("page", new Blob([], { type: "audio/webm" }))).rejects.toThrow(
      "20 MB",
    );
    await expect(
      uploadRecording(
        "page",
        new Blob([new Uint8Array(MAX_AUDIO_SIZE + 1)], { type: "audio/webm" }),
      ),
    ).rejects.toThrow("20 MB");
    await expect(
      uploadRecording("page", new Blob(["html"], { type: "text/html" })),
    ).rejects.toThrow("not supported");
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("cleans up an unfinished upload after failure", async () => {
    vi.mocked(apiRequest)
      .mockResolvedValueOnce({ data: { id: "asset" } })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ data: { ok: true } });
    await expect(
      uploadRecording("page", new Blob(["audio"], { type: "audio/mp4" })),
    ).rejects.toThrow("Offline");
    expect(apiRequest).toHaveBeenLastCalledWith(
      "/api/v1/assets/asset",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("recognizes browser recording containers but rejects spoofed audio", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...bytes("webm")]);
    expect(recordingMediaType(webm, "audio/webm")).toBe("audio/webm");
    expect(recordingMediaType(bytes("OggS....OpusHead"), "audio/ogg")).toBe("audio/ogg");
    expect(recordingMediaType(bytes("....ftypisom"), "audio/mp4")).toBe("audio/mp4");
    expect(recordingMediaType(bytes("<html>not audio</html>"), "audio/webm")).toBeNull();
    expect(recordingMediaType(webm, "text/html")).toBeNull();
  });

  it("supports bounded, open-ended, and suffix byte ranges", () => {
    expect(audioRange("bytes=2-5", 10)).toEqual({ offset: 2, length: 4 });
    expect(audioRange("bytes=2-", 10)).toEqual({ offset: 2, length: 8 });
    expect(audioRange("bytes=-3", 10)).toEqual({ offset: 7, length: 3 });
    expect(audioRange("bytes=2-999", 10)).toEqual({ offset: 2, length: 8 });
    for (const range of [
      "bytes=99-",
      "bytes=5-2",
      "bytes=-0",
      "bytes=-",
      "bytes=1-2,4-5",
      "invalid",
    ])
      expect(audioRange(range, 10)).toBeNull();
  });

  it("validates and exports audio without treating it as transcript text", () => {
    const audio = {
      type: "audio",
      attrs: { assetId: "recording", title: "Audio recording", duration: 90 },
    };
    expect(() => validateDocument({ type: "doc", content: [audio] })).not.toThrow();
    expect(plainText(audio)).toBe("");
    expect(markdown(audio)).toContain("audio: recording");
    for (const attrs of [
      { assetId: "" },
      { assetId: "recording", src: "https://evil.test" },
      { assetId: "recording", duration: -1 },
      { assetId: "recording", title: 5 },
    ])
      expect(() =>
        validateDocument({ type: "doc", content: [{ type: "audio", attrs }] }),
      ).toThrow();
    expect(formatRecordingTime(90)).toBe("1:30");
  });
});
