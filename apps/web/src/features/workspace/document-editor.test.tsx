import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { ApiError } from "../../lib/api/errors";
import { askAgent, fetchAgentBudget, fetchDocument, saveDocument } from "./api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentEditor } from "./document-editor";
import { uploadPicture } from "./pictures";
import { uploadRecording } from "./audio";
import { downloadDocumentZip } from "./document-export";
import { validateDocument } from "../../../../../packages/editor-schema";
vi.mock("./api", () => ({ fetchDocument: vi.fn(), saveDocument: vi.fn(), fetchAgentBudget: vi.fn(), askAgent: vi.fn() }));
vi.mock("./document-export", () => ({ downloadDocumentZip: vi.fn() }));
vi.mock("./pictures", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./pictures")>()),
  uploadPicture: vi.fn(),
}));
vi.mock("./audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./audio")>()),
  uploadRecording: vi.fn(),
}));

class FakeMediaRecorder {
  static isTypeSupported = () => true;
  static latest: FakeMediaRecorder;
  state = "inactive";
  mimeType = "audio/webm;codecs=opus";
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: () => void;
  constructor() {
    FakeMediaRecorder.latest = this;
  }
  start() {
    this.state = "recording";
  }
  pause() {
    this.state = "paused";
  }
  resume() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["recorded audio"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function renderEditor(overrides: Partial<Parameters<typeof DocumentEditor>[0]> = {}) {
  const props = {
    pageId: "test-page",
    title: "My document",
    editable: true,
    onTitleChange: vi.fn(),
    onTitleBlur: vi.fn(),
    titleStatus: "Title saved",
    actions: <button>Page actions</button>,
    ...overrides,
  };
  return {
    ...render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DocumentEditor {...props} />
      </QueryClientProvider>,
    ),
    props,
  };
}

describe("DocumentEditor", () => {
  beforeEach(() => {
    vi.mocked(fetchAgentBudget).mockReset().mockResolvedValue({ limit: 100000, used: 10000, remaining: 90000, resetsAt: "2026-11-26T00:00:00.000Z" });
    vi.mocked(askAgent).mockReset();
    vi.mocked(downloadDocumentZip).mockReset().mockResolvedValue(undefined);
    vi.mocked(uploadPicture).mockReset().mockResolvedValue("picture-asset");
    vi.mocked(uploadRecording).mockReset().mockResolvedValue("audio-asset");
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      clear: () => items.clear(),
      removeItem: (key: string) => items.delete(key),
    });
    vi.mocked(fetchDocument)
      .mockReset()
      .mockResolvedValue({
        document: { type: "doc", content: [{ type: "paragraph" }] },
        generation: 1,
        sequence: 0,
      });
    vi.mocked(saveDocument)
      .mockReset()
      .mockImplementation(async (_id, input) => ({
        document: input.document,
        generation: input.generation,
        sequence: input.expectedSequence + 1,
      }));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads existing local documents into a single document surface", async () => {
    localStorage.setItem(
      "renote:document:test-page",
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Existing notes" }] }],
      }),
    );
    const { container } = renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    expect(screen.getByRole("textbox", { name: "Document content" })).toHaveTextContent(
      "Existing notes",
    );
    expect(screen.getByRole("textbox", { name: "Page title" })).toHaveValue("My document");
    expect(container.querySelectorAll(".docx-page")).toHaveLength(1);
    expect(screen.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
    expect(screen.queryByText("Confidential")).not.toBeInTheDocument();
  });

  it("shows the daily AI budget and only text-writing actions, then updates usage after summarizing", async () => {
    vi.mocked(askAgent).mockResolvedValue({
      reply: "Summary ready.", mode: "insert", content: "<p>A short summary.</p>",
      budget: { limit: 100000, used: 11000, remaining: 89000, resetsAt: "2026-11-26T00:00:00.000Z" },
    });
    renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    fireEvent.click(screen.getByRole("button", { name: "Ask questions or make changes…" }));
    expect(await screen.findByText(/90% of today's AI budget left/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Add comparison table/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Insert custom component/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Summarize/ }));
    expect(screen.getByRole("textbox", { name: "Ask questions or request an edit" })).toHaveAttribute("maxlength", "1000");
    fireEvent.click(screen.getByRole("button", { name: "Send agent request" }));
    expect(await screen.findByText("Summary ready.")).toBeVisible();
    expect(askAgent).toHaveBeenCalledWith("test-page", expect.objectContaining({ action: "summarize" }), expect.any(AbortSignal));
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    expect(screen.getByRole("textbox", { name: "Document content" })).toHaveTextContent("A short summary.");
  });

  it("disables AI submission when the daily budget is exhausted", async () => {
    vi.mocked(fetchAgentBudget).mockResolvedValue({ limit: 100000, used: 100000, remaining: 0, resetsAt: "2026-11-26T00:00:00.000Z" });
    renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    fireEvent.click(screen.getByRole("button", { name: "Ask questions or make changes…" }));
    expect(await screen.findByText(/Today's AI budget is used up/)).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "Ask questions or request an edit" }), { target: { value: "Summarize this." } });
    expect(screen.getByRole("button", { name: "Send agent request" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Ask questions or request an edit" }), { key: "Enter" });
    expect(askAgent).not.toHaveBeenCalled();
  });

  it("only autosaves a reviewed rewrite after Accept, never its visual redline", async () => {
    // jsdom has no layout implementation for the editor's focus/scroll behavior.
    const originalRects = Range.prototype.getClientRects;
    const originalRect = Range.prototype.getBoundingClientRect;
    Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: () => [] });
    Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => new DOMRect() });
    vi.mocked(fetchDocument).mockResolvedValue({
      document: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Original wording." }] }] },
      generation: 1, sequence: 0,
    });
    vi.mocked(askAgent).mockResolvedValue({
      reply: "Rewritten.", mode: "replace", content: "<p>Clearer wording.</p>",
      budget: { limit: 100000, used: 1000, remaining: 99000, resetsAt: "2026-11-26T00:00:00.000Z" },
    });
    renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    fireEvent.click(screen.getByRole("button", { name: "Ask questions or make changes…" }));
    fireEvent.click(screen.getByRole("button", { name: /^Proof Read/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send agent request" }));
    await screen.findByRole("button", { name: "Accept suggested rewrite" });
    expect(saveDocument).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Accept suggested rewrite" }));
    await waitFor(() => expect(saveDocument).toHaveBeenCalled(), { timeout: 2000 });
    const saved = vi.mocked(saveDocument).mock.calls[0]![1].document;
    expect(JSON.stringify(saved)).toContain("Clearer wording.");
    expect(JSON.stringify(saved)).not.toContain("Original wording.");
    expect(JSON.stringify(saved)).not.toContain("agent-review");
    validateDocument(saved);
    Object.defineProperty(Range.prototype, "getClientRects", { configurable: true, value: originalRects });
    Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: originalRect });
  });

  it("keeps page title editing connected to the parent save handler", async () => {
    const { props } = renderEditor();
    const title = await screen.findByRole("textbox", { name: "Page title" });
    fireEvent.change(title, { target: { value: "Renamed" } });
    expect(props.onTitleChange).toHaveBeenCalledWith("Renamed");
    fireEvent.blur(title);
    expect(props.onTitleBlur).toHaveBeenCalledOnce();
  });

  it("zooms the document without changing its content and can reset zoom", async () => {
    const { container } = renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(container.querySelector<HTMLElement>(".docx-page")?.style.zoom).toBe("1.1");
    fireEvent.click(screen.getByRole("button", { name: "Zoom 110%, reset to 100%" }));
    expect(container.querySelector<HTMLElement>(".docx-page")?.style.zoom).toBe("1");
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
  });

  it("disables content and title editing for read-only pages", async () => {
    renderEditor({ editable: false });
    await screen.findByRole("textbox", { name: "Document content" });
    expect(screen.getByRole("textbox", { name: "Page title" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Document content" })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    expect(screen.getByRole("button", { name: "Bold" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Insert table" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Insert picture" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Record audio" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Font family" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeEnabled();
  });

  it("does not expose a note editor for collections", () => {
    renderEditor({ collection: true });
    expect(screen.queryByRole("textbox", { name: "Document content" })).not.toBeInTheDocument();
    expect(screen.getByText("Rows and properties are coming soon.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download ZIP" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Insert table" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Insert picture" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Record audio" })).toBeDisabled();
  });

  it("allows ZIP export for read-only pages", async () => {
    renderEditor({ editable: false });
    fireEvent.click(await screen.findByRole("button", { name: "Download ZIP" }));
    await waitFor(() => expect(downloadDocumentZip).toHaveBeenCalledWith("My document", "<p></p>"));
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("exports current editor changes without waiting for autosave", async () => {
    renderEditor();
    const content = await screen.findByRole("textbox", { name: "Document content" });
    await act(async () => {
      content.querySelector("p")!.textContent = "Unsaved writing";
      fireEvent.input(content, { inputType: "insertText", data: "Unsaved writing" });
    });
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await waitFor(() =>
      expect(downloadDocumentZip).toHaveBeenCalledWith("My document", "<p>Unsaved writing</p>"),
    );
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("disables repeated exports while pending and lets the user retry a failed export", async () => {
    let reject!: (reason: Error) => void;
    vi.mocked(downloadDocumentZip).mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Download ZIP" }));
    expect(screen.getByRole("button", { name: "Exporting ZIP…" })).toBeDisabled();
    await act(async () => reject(new Error("Recording unavailable.")));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Export failed. No ZIP was downloaded. Recording unavailable.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Download ZIP" }));
    await waitFor(() => expect(downloadDocumentZip).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to a blank document when local storage is corrupt", async () => {
    localStorage.setItem("renote:document:test-page", "not json");
    renderEditor();
    await screen.findByRole("textbox", { name: "Document content" });
    expect(screen.getByRole("textbox", { name: "Document content" })).toHaveTextContent("");
  });

  it("autosaves editor changes to the database and clears the recovery draft", async () => {
    renderEditor();
    // Tiptap observes DOM edits, just as it does for native browser input.
    const content = await screen.findByRole("textbox", { name: "Document content" });
    await act(async () => {
      content.querySelector("p")!.textContent = "Saved writing";
      fireEvent.input(content, { inputType: "insertText", data: "Saved writing" });
    });
    await waitFor(() => expect(saveDocument).toHaveBeenCalled(), { timeout: 2000 });
    expect(vi.mocked(saveDocument).mock.calls[0]?.[1].document.content[0]).toMatchObject({
      content: [{ text: "Saved writing" }],
    });
    await waitFor(() => expect(localStorage.getItem("renote:document:test-page:draft")).toBeNull());
  });

  it("warns and retries the same operation when database saving fails", async () => {
    vi.mocked(saveDocument).mockRejectedValueOnce(new Error("Offline"));
    renderEditor();
    const content = await screen.findByRole("textbox", { name: "Document content" });
    await act(async () => {
      content.querySelector("p")!.textContent = "Still in the editor";
      fireEvent.input(content, { inputType: "insertText", data: "Still in the editor" });
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not be saved to the database",
    );
    expect(content).toHaveTextContent("Still in the editor");
    fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
    await waitFor(() => expect(saveDocument).toHaveBeenCalledTimes(2));
    expect(vi.mocked(saveDocument).mock.calls[0]?.[1]).toEqual(
      vi.mocked(saveDocument).mock.calls[1]?.[1],
    );
  });

  it("loads database content instead of overwriting it with an old browser copy", async () => {
    localStorage.setItem(
      "renote:document:test-page",
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Old local copy" }] }],
      }),
    );
    vi.mocked(fetchDocument).mockResolvedValue({
      document: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Database content" }] }],
      },
      generation: 1,
      sequence: 3,
    });
    renderEditor();
    expect(await screen.findByRole("textbox", { name: "Document content" })).toHaveTextContent(
      "Database content",
    );
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("preserves a draft and stops autosaving after a revision conflict", async () => {
    vi.mocked(saveDocument).mockRejectedValue(
      new ApiError({
        status: 409,
        code: "CONFLICT",
        message: "Changed elsewhere",
        requestId: "test",
      }),
    );
    renderEditor();
    const content = await screen.findByRole("textbox", { name: "Document content" });
    await act(async () => {
      content.querySelector("p")!.textContent = "My conflicting draft";
      fireEvent.input(content);
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("changed in another tab or device");
    expect(localStorage.getItem("renote:document:test-page:draft")).toContain(
      "My conflicting draft",
    );
    expect(screen.queryByRole("button", { name: "Retry save" })).not.toBeInTheDocument();
  });

  it("does not show a blank editable document when loading fails", async () => {
    vi.mocked(fetchDocument).mockRejectedValue(new Error("Unavailable"));
    renderEditor();
    expect(await screen.findByText(/document could not be loaded/)).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Document content" })).not.toBeInTheDocument();
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("inserts a sized table with a header and autosaves server-compatible content", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Insert table" }));
    const dialog = within(screen.getByRole("dialog", { name: "Insert table" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Rows" }), { target: { value: "2" } });
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Columns" }), {
      target: { value: "4" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Insert table" }));
    const table = within(await screen.findByRole("table"));
    expect(table.getAllByRole("row")).toHaveLength(2);
    expect(table.getAllByRole("columnheader")).toHaveLength(4);
    expect(table.getAllByRole("cell")).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Insert table" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Table options" })).toBeEnabled();
    await waitFor(() => expect(saveDocument).toHaveBeenCalled(), { timeout: 2000 });
    const document = vi.mocked(saveDocument).mock.calls.at(-1)![1].document;
    expect(() => validateDocument(document)).not.toThrow();
  });

  it("uploads a picture, inserts alt text, and saves an asset reference", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Insert picture" }));
    const dialog = within(screen.getByRole("dialog", { name: "Insert picture" }));
    const file = new File(["picture"], "photo.png", { type: "image/png" });
    await userEvent.upload(dialog.getByLabelText("Picture file"), file);
    fireEvent.change(dialog.getByRole("textbox", { name: "Alt text" }), {
      target: { value: "A mountain" },
    });
    // jsdom does not update native file-input validity after a simulated upload.
    fireEvent.submit(dialog.getByRole("button", { name: "Insert picture" }).closest("form")!);
    expect(await screen.findByRole("img", { name: "A mountain" })).toHaveAttribute(
      "src",
      "/api/v1/assets/picture-asset/content",
    );
    expect(uploadPicture).toHaveBeenCalledWith("test-page", file, expect.any(AbortSignal));
    expect(screen.getByRole("button", { name: "Insert picture" })).toBeEnabled();
    await waitFor(() => expect(saveDocument).toHaveBeenCalled(), { timeout: 2000 });
    const document = vi.mocked(saveDocument).mock.calls.at(-1)![1].document;
    expect(document.content).toContainEqual({
      type: "image",
      attrs: { assetId: "picture-asset", alt: "A mountain", caption: "" },
    });
    expect(() => validateDocument(document)).not.toThrow();
  });

  it("adds and deletes table rows and columns from table options", async () => {
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Insert table" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Insert table" }),
    );
    async function tableAction(name: string) {
      await userEvent.click(screen.getByRole("button", { name: "Table options" }));
      await userEvent.click(await screen.findByRole("menuitem", { name }));
    }
    await tableAction("Add row below");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(4);
    await tableAction("Add column after");
    expect(within(screen.getByRole("table")).getAllByRole("columnheader")).toHaveLength(4);
    await tableAction("Delete column");
    expect(within(screen.getByRole("table")).getAllByRole("columnheader")).toHaveLength(3);
    await tableAction("Delete row");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
    await tableAction("Delete table");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insert table" })).toBeEnabled();
  });

  it("keeps the picture form open after an upload error and allows retrying", async () => {
    vi.mocked(uploadPicture).mockRejectedValueOnce(new Error("Storage quota exceeded."));
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Insert picture" }));
    const dialog = within(screen.getByRole("dialog", { name: "Insert picture" }));
    await userEvent.upload(
      dialog.getByLabelText("Picture file"),
      new File(["image"], "photo.png", { type: "image/png" }),
    );
    fireEvent.submit(dialog.getByRole("button", { name: "Insert picture" }).closest("form")!);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Storage quota exceeded.");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    fireEvent.submit(dialog.getByRole("button", { name: "Insert picture" }).closest("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(uploadPicture).toHaveBeenCalledTimes(2);
  });

  it("does not insert a picture when its upload dialog is cancelled", async () => {
    let resolve!: (assetId: string) => void;
    vi.mocked(uploadPicture).mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Insert picture" }));
    const dialog = within(screen.getByRole("dialog", { name: "Insert picture" }));
    await userEvent.upload(
      dialog.getByLabelText("Picture file"),
      new File(["image"], "photo.png", { type: "image/png" }),
    );
    fireEvent.submit(dialog.getByRole("button", { name: "Insert picture" }).closest("form")!);
    expect(dialog.getByRole("status")).toHaveTextContent("Uploading picture");
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await act(async () => resolve("cancelled-asset"));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("renders saved pictures and tables when reopening a read-only document", async () => {
    vi.mocked(fetchDocument).mockResolvedValue({
      document: {
        type: "doc",
        content: [
          { type: "image", attrs: { assetId: "saved-asset", alt: "Saved picture", caption: "" } },
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: [
                  {
                    type: "tableCell",
                    content: [
                      { type: "paragraph", content: [{ type: "text", text: "Saved cell" }] },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      generation: 1,
      sequence: 2,
    });
    renderEditor({ editable: false });
    expect(await screen.findByRole("img", { name: "Saved picture" })).toHaveAttribute(
      "src",
      "/api/v1/assets/saved-asset/content",
    );
    expect(screen.getByRole("cell")).toHaveTextContent("Saved cell");
    expect(saveDocument).not.toHaveBeenCalled();
  });

  function mockMicrophone() {
    const stop = vi.fn();
    const input = { getTracks: () => [{ stop }] };
    const getUserMedia = vi.fn().mockResolvedValue(input);
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    vi.stubGlobal(
      "navigator",
      new Proxy(navigator, {
        get: (target, key) =>
          key === "mediaDevices" ? { getUserMedia } : Reflect.get(target, key),
      }),
    );
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = vi.fn(() => "blob:recording-preview");
        static override revokeObjectURL = vi.fn();
      },
    );
    return { stop, input, getUserMedia };
  }

  it("records, pauses, previews, and autosaves a playable audio block", async () => {
    const microphone = mockMicrophone();
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    expect(microphone.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(FakeMediaRecorder.latest.state).toBe("paused");
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(FakeMediaRecorder.latest.state).toBe("recording");
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(microphone.stop).toHaveBeenCalled();
    expect(screen.getByLabelText("Recording preview")).toHaveAttribute("controls");
    expect(uploadRecording).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add to note" }));
    expect(await screen.findByLabelText("Audio recording")).toHaveAttribute(
      "src",
      "/api/v1/assets/audio-asset/content",
    );
    await waitFor(() => expect(saveDocument).toHaveBeenCalled(), { timeout: 2000 });
    const document = vi.mocked(saveDocument).mock.calls.at(-1)![1].document;
    expect(document.content).toContainEqual({
      type: "audio",
      attrs: { assetId: "audio-asset", title: "Audio recording", duration: expect.any(Number) },
    });
    expect(() => validateDocument(document)).not.toThrow();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording-preview");
  });

  it("keeps recorded audio for retry after upload fails", async () => {
    mockMicrophone();
    vi.mocked(uploadRecording).mockRejectedValueOnce(new Error("Storage quota exceeded."));
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to note" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Storage quota exceeded.");
    expect(screen.getByLabelText("Recording preview")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to note" }));
    expect(await screen.findByLabelText("Audio recording")).toBeInTheDocument();
  });

  it("handles microphone denial without changing the note", async () => {
    const { getUserMedia } = mockMicrophone();
    getUserMedia.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Microphone access was denied");
    expect(screen.getByRole("button", { name: "Start recording" })).toBeEnabled();
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("stops a microphone granted after its dialog was closed", async () => {
    const { getUserMedia, input, stop } = mockMicrophone();
    let resolve!: (value: typeof input) => void;
    getUserMedia.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    await act(async () => resolve(input));
    expect(stop).toHaveBeenCalled();
    expect(uploadRecording).not.toHaveBeenCalled();
  });

  it("stops recording when navigating away", async () => {
    const { stop } = mockMicrophone();
    const { unmount } = renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    await screen.findByRole("button", { name: "Stop recording" });
    unmount();
    expect(stop).toHaveBeenCalled();
    expect(FakeMediaRecorder.latest.state).toBe("inactive");
    expect(uploadRecording).not.toHaveBeenCalled();
  });

  it("discards a stopped preview without uploading or changing the note", async () => {
    mockMicrophone();
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:recording-preview");
    expect(uploadRecording).not.toHaveBeenCalled();
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("does not insert a recording after its pending upload is cancelled", async () => {
    mockMicrophone();
    let resolve!: (assetId: string) => void;
    vi.mocked(uploadRecording).mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to note" }));
    const signal = vi.mocked(uploadRecording).mock.calls[0]![2]!;
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(signal.aborted).toBe(true);
    await act(async () => resolve("cancelled-audio"));
    expect(screen.queryByLabelText("Audio recording")).not.toBeInTheDocument();
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("explains when microphone recording is not supported", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    renderEditor();
    fireEvent.click(await screen.findByRole("button", { name: "Record audio" }));
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Audio recording is not supported here",
    );
    expect(saveDocument).not.toHaveBeenCalled();
  });

  it("reopens saved recordings in a read-only note", async () => {
    vi.mocked(fetchDocument).mockResolvedValue({
      document: {
        type: "doc",
        content: [
          {
            type: "audio",
            attrs: { assetId: "saved-audio", title: "Audio recording", duration: 90 },
          },
        ],
      },
      generation: 1,
      sequence: 2,
    });
    renderEditor({ editable: false });
    expect(await screen.findByLabelText("Audio recording")).toHaveAttribute(
      "src",
      "/api/v1/assets/saved-audio/content",
    );
    expect(screen.getByText("Audio recording · 1:30")).toBeVisible();
    expect(screen.getByLabelText("Audio recording")).toHaveAttribute("controls");
    expect(saveDocument).not.toHaveBeenCalled();
  });
});
