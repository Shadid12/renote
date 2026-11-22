import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "../../lib/api/errors";
import { fetchDocument, saveDocument } from "./api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentEditor } from "./document-editor";
vi.mock("./api", () => ({ fetchDocument: vi.fn(), saveDocument: vi.fn() }));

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
    expect(screen.getByRole("combobox", { name: "Font family" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeEnabled();
  });

  it("does not expose a note editor for collections", () => {
    renderEditor({ collection: true });
    expect(screen.queryByRole("textbox", { name: "Document content" })).not.toBeInTheDocument();
    expect(screen.getByText("Rows and properties are coming soon.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download HTML" })).toBeDisabled();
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
      new ApiError({ status: 409, code: "CONFLICT", message: "Changed elsewhere", requestId: "test" }),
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
});
