import { afterEach, describe, expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { createDocumentZip, downloadDocumentZip } from "./document-export";

async function readArchive(blob: Blob) {
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
  return unzipSync(new Uint8Array(buffer));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("document ZIP export", () => {
  it("bundles exact picture and recording bytes and rewrites all references for offline use", async () => {
    const picture = new Uint8Array([137, 80, 78, 71]);
    const recording = new Uint8Array([26, 69, 223, 163]);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(picture, { headers: { "Content-Type": "image/png" } }))
      .mockResolvedValueOnce(
        new Response(recording, { headers: { "Content-Type": "audio/webm; codecs=opus" } }),
      );
    vi.stubGlobal("fetch", fetch);
    const blob = await createDocumentZip(
      "Notes <&>",
      `
      <p>Current writing <strong>including formatting</strong></p>
      <img data-asset-id="picture" src="/api/v1/assets/picture/content" alt="Mountains">
      <img data-asset-id="picture" src="/api/v1/assets/picture/content" alt="Again">
      <figure data-audio data-asset-id="recording"><figcaption>Meeting · 0:03</figcaption>
        <audio controls src="/api/v1/assets/recording/content"></audio>
      </figure>`,
    );
    expect(blob.type).toBe("application/zip");
    const files = await readArchive(blob);
    expect(Object.keys(files).sort()).toEqual([
      "assets/media-1.png",
      "assets/media-2.webm",
      "index.html",
    ]);
    expect(files["assets/media-1.png"]).toEqual(picture);
    expect(files["assets/media-2.webm"]).toEqual(recording);
    const html = strFromU8(files["index.html"]!);
    const document = new DOMParser().parseFromString(html, "text/html");
    expect(document.title).toBe("Notes <&>");
    expect(document.querySelector("strong")?.textContent).toBe("including formatting");
    expect([...document.querySelectorAll("img")].map((image) => image.getAttribute("src"))).toEqual(
      ["assets/media-1.png", "assets/media-1.png"],
    );
    expect(document.querySelector("img")?.alt).toBe("Mountains");
    expect(document.querySelector("audio")?.getAttribute("src")).toBe("assets/media-2.webm");
    expect(document.querySelector("audio")?.hasAttribute("controls")).toBe(true);
    expect(document.querySelector("figcaption")?.textContent).toBe("Meeting · 0:03");
    expect(html).not.toContain("/api/v1/assets/");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenCalledWith("/api/v1/assets/picture/content", {
      credentials: "include",
    });
  });

  it("exports documents without media without making requests", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const files = await readArchive(await createDocumentZip("", "<p>Text only</p>"));
    expect(Object.keys(files)).toEqual(["index.html"]);
    expect(strFromU8(files["index.html"]!)).toContain("<title>Untitled</title>");
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["image/jpeg", "image/gif", "image/webp", "audio/mp4", "audio/ogg"])(
    "preserves the appropriate file extension for %s",
    async (mediaType) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response("media", {
            headers: { "Content-Type": mediaType },
          }),
        ),
      );
      const files = await readArchive(
        await createDocumentZip("Media", '<audio src="/api/v1/assets/media/content"></audio>'),
      );
      const extension =
        { "image/jpeg": "jpg", "audio/mp4": "m4a" }[mediaType] ?? mediaType.split("/")[1];
      expect(files[`assets/media-1.${extension}`]).toBeDefined();
    },
  );

  it.each([403, 404, 500])(
    "fails rather than silently omitting a media file on HTTP %s",
    async (status) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("error", { status })));
      await expect(
        createDocumentZip("Note", '<img src="/api/v1/assets/missing/content">'),
      ).rejects.toThrow("could not be downloaded");
    },
  );

  it("rejects an HTML error response and empty media", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("Login", { headers: { "Content-Type": "text/html" } }))
        .mockResolvedValueOnce(new Response(null, { headers: { "Content-Type": "image/png" } })),
    );
    const html = '<img src="/api/v1/assets/picture/content">';
    await expect(createDocumentZip("Note", html)).rejects.toThrow("unsupported file type");
    await expect(createDocumentZip("Note", html)).rejects.toThrow("empty file");
  });

  it("does not fetch arbitrary external references", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(
      createDocumentZip("Note", '<img src="https://example.com/image.png">'),
    ).rejects.toThrow("unsupported media reference");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("downloads a ZIP with a safe filename and releases the temporary URL", async () => {
    const createObjectURL = vi.fn().mockReturnValue("blob:archive");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = createObjectURL;
        static override revokeObjectURL = revokeObjectURL;
      },
    );
    let filename = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      filename = this.download;
      expect(this.href).toBe("blob:archive");
      expect(this.isConnected).toBe(true);
    });
    await downloadDocumentZip("My / notes?", "<p>Notes</p>");
    expect(filename).toBe("My  notes.zip");
    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL).toHaveBeenCalledWith(
      expect.objectContaining({ type: "application/zip" }),
    );
    expect(document.querySelector('a[href="blob:archive"]')).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    // Only the deferred cleanup remains after archive creation.
    await vi.waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:archive"), {
      timeout: 2000,
    });
  });
});
