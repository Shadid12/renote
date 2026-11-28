import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Editor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorAgent } from "./editor-agent";
import { AgentReview, reviewState, updateReview } from "./editor-agent-review";
import { askAgent, fetchAgentBudget } from "./api";

vi.mock("./api", () => ({ askAgent: vi.fn(), fetchAgentBudget: vi.fn() }));
const budget = { limit: 100000, used: 3000, remaining: 97000, resetsAt: "2026-11-26T00:00:00.000Z" };
let editor: Editor;

afterEach(() => { cleanup(); editor?.destroy(); vi.resetAllMocks(); });

async function suggest() {
  vi.mocked(fetchAgentBudget).mockResolvedValue(budget);
  vi.mocked(askAgent).mockResolvedValue({ reply: "Rewritten for clarity.", mode: "replace", content: "a clearer sentence", budget });
  editor = new Editor({ extensions: [StarterKit, AgentReview], content: "<p>Before old words after.</p>" });
  editor.commands.setTextSelection({ from: 8, to: 17 });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <EditorContent editor={editor} />
    <EditorAgent editor={editor} pageId="page-1" />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Ask questions or make changes…" }));
  fireEvent.click(screen.getByRole("button", { name: /^Rewrite Selection/ }));
  fireEvent.click(screen.getByRole("button", { name: "Send agent request" }));
  await screen.findByRole("button", { name: "Accept suggested rewrite" });
}

describe("in-document AI rewrite review", () => {
  it("shows a redline preview without changing document JSON, HTML, or history", async () => {
    await suggest();
    expect(document.querySelector(".agent-review-deletion")).toHaveTextContent("old words");
    expect(screen.getByLabelText("Proposed text")).toHaveTextContent("a clearer sentence");
    expect(editor.getText()).toBe("Before old words after.");
    expect(editor.getHTML()).toBe("<p>Before old words after.</p>");
    expect(JSON.stringify(editor.getJSON())).not.toContain("agent-review");
    expect(editor.can().undo()).toBe(false);
  });

  it("accepts only the selected range in one undoable edit", async () => {
    await suggest();
    fireEvent.click(screen.getByRole("button", { name: "Accept suggested rewrite" }));
    expect(editor.getText()).toBe("Before a clearer sentence after.");
    expect(document.querySelector(".agent-review-suggestion")).toBeNull();
    act(() => { editor.commands.undo(); });
    expect(editor.getText()).toBe("Before old words after.");
    expect(document.querySelector(".agent-review-suggestion")).toBeNull();
  });

  it("rejects without changing or saving document content", async () => {
    await suggest();
    const update = vi.fn();
    editor.on("update", update);
    fireEvent.click(screen.getByRole("button", { name: "Reject suggested rewrite" }));
    expect(editor.getHTML()).toBe("<p>Before old words after.</p>");
    expect(update).not.toHaveBeenCalled();
    expect(document.querySelector(".agent-review-deletion")).toBeNull();
    expect(editor.can().undo()).toBe(false);
  });

  it("maps the target when text before it moves, without replacing the wrong words", async () => {
    await suggest();
    act(() => { editor.commands.insertContentAt(1, "New! "); });
    expect(reviewState(editor)).toMatchObject({ from: 13, to: 22, invalid: false });
    fireEvent.click(screen.getByRole("button", { name: "Accept suggested rewrite" }));
    expect(editor.getText()).toBe("New! Before a clearer sentence after.");
  });

  it("invalidates a suggestion if the selected content or formatting changes", async () => {
    await suggest();
    act(() => { editor.commands.insertContentAt(10, "changed "); });
    expect(document.querySelector(".agent-review-suggestion")).toBeNull();
    expect(await screen.findByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("target text changed");
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(editor.getText()).toContain("changed");
  });

  it("keeps previews visible when the composer is closed and clears them on edit prompt", async () => {
    await suggest();
    fireEvent.click(screen.getByRole("button", { name: "Close writing agent" }));
    expect(screen.getByRole("button", { name: "Reject suggested rewrite" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /View agent response/ }));
    fireEvent.click(screen.getByRole("button", { name: "Edit prompt" }));
    await waitFor(() => expect(document.querySelector(".agent-review-suggestion")).toBeNull());
    expect(editor.getText()).toBe("Before old words after.");
  });

  it("tracks selection changes while the model is still responding", () => {
    editor = new Editor({ extensions: [StarterKit, AgentReview], content: "<p>Before old words after.</p>" });
    updateReview(editor, { type: "start", from: 8, to: 17 });
    editor.commands.setTextSelection(1);
    editor.commands.insertContent("Hello ");
    expect(reviewState(editor)).toMatchObject({ from: 14, to: 23, invalid: false });
    editor.commands.setTextSelection({ from: 14, to: 23 });
    editor.commands.toggleBold();
    expect(reviewState(editor)?.invalid).toBe(true);
  });

  it("redlines a multi-paragraph selection without flattening the original formatting", () => {
    editor = new Editor({ extensions: [StarterKit, AgentReview], content: "<p>First <strong>paragraph</strong>.</p><p>Second paragraph.</p>" });
    const before = editor.getHTML();
    const update = vi.fn();
    editor.on("update", update);
    render(<EditorContent editor={editor} />);
    act(() => {
      updateReview(editor, { type: "start", from: 3, to: editor.state.doc.content.size - 3 });
      updateReview(editor, { type: "proposal", proposal: { text: "A shorter version.", onAccept: vi.fn(), onReject: vi.fn() } });
    });
    expect(document.querySelectorAll(".agent-review-deletion").length).toBeGreaterThan(1);
    expect(document.querySelector("strong.agent-review-deletion, .agent-review-deletion strong, strong .agent-review-deletion")).not.toBeNull();
    expect(editor.getHTML()).toBe(before);
    expect(update).not.toHaveBeenCalled();
  });

  it("renders suggested text inertly and clears old suggestions during retry", () => {
    editor = new Editor({ extensions: [StarterKit, AgentReview], content: "<p>Original.</p>" });
    render(<EditorContent editor={editor} />);
    act(() => {
      updateReview(editor, { type: "start", from: 1, to: 10 });
      updateReview(editor, { type: "proposal", proposal: { text: '<img src=x onerror="alert(1)">', onAccept: vi.fn(), onReject: vi.fn() } });
    });
    expect(document.querySelector(".agent-review-insertion img")).toBeNull();
    expect(screen.getByLabelText("Proposed text")).toHaveTextContent("<img");
    act(() => { updateReview(editor, { type: "pending" }); });
    expect(document.querySelector(".agent-review-suggestion")).toBeNull();
    expect(editor.getHTML()).toBe("<p>Original.</p>");
  });
});
