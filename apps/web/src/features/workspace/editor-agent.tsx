import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { AgentResponse, AgentRequest as ApiAgentRequest } from "@renote/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Check,
  ChevronDown,
  FileText,
  Loader2,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { askAgent, fetchAgentBudget } from "./api";
import { editorAgentActions, type EditorAgentAction } from "./editor-agent-actions";
import { reviewState, updateReview } from "./editor-agent-review";
import "./editor-agent.css";

const MAX_DOCUMENT_CHARS = 12_000;

type AgentRequest = {
  prompt: string;
  action: ApiAgentRequest["action"];
  actionLabel: string;
  document: string;
  selection: string;
  from: number;
  to: number;
  doc: ProseMirrorNode;
  truncated: boolean;
};

type AgentRun =
  | { status: "pending"; request: AgentRequest }
  | { status: "done"; request: AgentRequest; response: AgentResponse; applyError?: string }
  | { status: "error"; request: AgentRequest; message: string };

export function EditorAgent({ editor, pageId }: { editor: Editor; pageId: string }) {
  const [open, setOpen] = useState(false);
  const [showActions, setShowActions] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [action, setAction] = useState<EditorAgentAction | null>(null);
  const [run, setRun] = useState<AgentRun | null>(null);
  const queryClient = useQueryClient();
  const budget = useQuery({
    queryKey: ["agent-budget", pageId],
    queryFn: ({ signal }) => fetchAgentBudget(pageId, signal),
    enabled: open,
    staleTime: 0,
  });
  const exhausted = budget.data?.remaining === 0;
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null);
  const panelId = useId();
  const actionsId = useId();
  const selection = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { from, to } = current.state.selection;
      return current.state.doc.textBetween(from, to, "\n").trim();
    },
  });
  const reviewInvalid = useEditorState({ editor, selector: ({ editor: current }) => reviewState(current)?.invalid ?? false });

  useEffect(() => {
    if (open && !run) input.current?.focus();
  }, [open, run]);

  useEffect(() => () => {
    controller.current?.abort();
    updateReview(editor, { type: "clear" });
  }, [editor]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }, []);

  function chooseAction(next: EditorAgentAction) {
    setAction(next);
    setPrompt(next.prompt);
    setShowActions(false);
    input.current?.focus();
  }

  const reset = useCallback(() => {
    controller.current?.abort();
    updateReview(editor, { type: "clear" });
    setRun(null);
    setPrompt("");
    setAction(null);
    setShowActions(true);
  }, [editor]);

  async function send(request: AgentRequest) {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    updateReview(editor, { type: "pending" });
    setRun({ status: "pending", request });
    try {
      const response = await askAgent(
        pageId,
        {
          prompt: request.prompt,
          action: request.action,
          selection: request.selection,
          document: request.document,
        },
        current.signal,
      );
      if (!current.signal.aborted) {
        queryClient.setQueryData(["agent-budget", pageId], response.budget);
        setRun({ status: "done", request, response });
      }
    } catch (error) {
      if (current.signal.aborted) return;
      setRun({
        status: "error",
        request,
        message: error instanceof Error ? error.message : "The writing agent is unavailable.",
      });
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["agent-budget", pageId] });
    }
  }

  function submit() {
    if (!prompt.trim() || exhausted || (action?.selection && !selection)) return;
    const { from, to, empty } = editor.state.selection;
    const document = editor.getText();
    const request: AgentRequest = {
      prompt: prompt.trim(),
      action: action?.id ?? "write",
      actionLabel: action?.label ?? "Write text",
      document: empty ? document : "",
      selection: empty ? "" : editor.state.doc.textBetween(from, to, "\n"),
      from,
      to,
      doc: editor.state.doc,
      truncated: document.length > MAX_DOCUMENT_CHARS,
    };
    if (empty && request.truncated) {
      setRun({ status: "error", request, message: "This document is too long for one AI request. Select a text-only section of up to 8,000 characters and ask again." });
      return;
    }
    updateReview(editor, { type: "start", from: empty ? 0 : from, to: empty ? editor.state.doc.content.size : to });
    void send(request);
    setShowActions(false);
  }

  const apply = useCallback(() => {
    if (run?.status !== "done" || !run.response.content) return;
    const error = applyResult(editor, run.request, run.response);
    if (error) {
      setRun({ ...run, applyError: error });
      return;
    }
    reset();
    close();
  }, [editor, run, reset, close]);

  useEffect(() => {
    if (run?.status === "done" && run.response.mode === "replace" && run.response.content) {
      updateReview(editor, { type: "proposal", proposal: {
        text: previewText(run.response.content),
        onAccept: apply,
        onReject: () => { reset(); close(); },
      } });
    }
  }, [editor, run, apply, reset, close]);

  return (
    <div className="editor-agent-dock">
      <div
        ref={root}
        className="editor-agent"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        {!open ? (
          <button
            ref={trigger}
            type="button"
            className="editor-agent-trigger"
            aria-expanded={false}
            aria-controls={panelId}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setOpen(true)}
          >
            {run?.status === "pending" ? (
              <Loader2 size={18} className="editor-agent-spin" />
            ) : (
              <Sparkles size={18} />
            )}
            <span>
              {run?.status === "pending"
                ? "Writing agent is working…"
                : run
                  ? "View agent response"
                  : "Ask questions or make changes…"}
            </span>
            <span className="editor-agent-trigger-end">
              <ArrowUp size={16} />
            </span>
          </button>
        ) : (
          <section id={panelId} className="editor-agent-panel" aria-label="Writing agent">
            <header className="editor-agent-header">
              <span>
                <Sparkles size={16} /> Writing agent
              </span>
              <button
                type="button"
                className="editor-agent-icon"
                aria-label="Close writing agent"
                onClick={close}
              >
                <X size={16} />
              </button>
            </header>
            <div className="editor-agent-budget" role="status">
              <p>Text writing and summaries only · Up to 2,000 output tokens per request</p>
              {budget.data ? (
                <p>
                  {Math.floor((budget.data.remaining / Math.max(1, budget.data.limit)) * 100)}% of today's AI budget left
                  {" · "}{budget.data.remaining.toLocaleString()} / {budget.data.limit.toLocaleString()} tokens
                  {" · "}Resets at midnight UTC
                </p>
              ) : <p>{budget.isError ? "Budget unavailable. Try again shortly." : "Loading AI budget…"}</p>}
              {exhausted ? <p role="alert">Today's AI budget is used up. Try again after midnight UTC.</p> : null}
            </div>
            {run ? (
              <AgentRunView
                run={run}
                onApply={apply}
                onRetry={() => { if (!exhausted) void send(run.request); }}
                exhausted={exhausted}
                reviewInvalid={reviewInvalid}
                onEdit={() => {
                  controller.current?.abort();
                  updateReview(editor, { type: "clear" });
                  setRun(null);
                }}
                onDiscard={reset}
              />
            ) : (
              <>
                <div className="editor-agent-context">
                  {selection ? <MousePointer2 size={13} /> : <FileText size={13} />}
                  <span>{selection ? "Selected text" : "Current document"}</span>
                  {selection ? (
                    <q title={selection}>{selection}</q>
                  ) : (
                    <span className="editor-agent-context-hint">
                      Select text for a focused edit
                    </span>
                  )}
                </div>
                {showActions ? (
                  <AgentActionMenu
                    id={actionsId}
                    hasSelection={Boolean(selection)}
                    onChoose={chooseAction}
                  />
                ) : null}
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                  }}
                >
                  {action ? (
                    <div className="editor-agent-chosen">
                      <action.icon size={13} /> {action.label}
                      <button
                        type="button"
                        aria-label="Clear selected action"
                        onClick={() => {
                          setAction(null);
                          setPrompt("");
                          setShowActions(true);
                          input.current?.focus();
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ) : null}
                  <textarea
                    ref={input}
                    aria-label="Ask questions or request an edit"
                    placeholder="Summarize, rewrite, or describe text to write…"
                    value={prompt}
                    rows={3}
                    maxLength={1000}
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        submit();
                      }
                    }}
                  />
                  {action?.selection && !selection ? (
                    <p className="editor-agent-selection-hint">
                      Select text in your document to use this action.
                    </p>
                  ) : null}
                  <div className="editor-agent-footer">
                    <button
                      type="button"
                      className="editor-agent-actions-toggle"
                      aria-expanded={showActions}
                      aria-controls={actionsId}
                      onClick={() => setShowActions(!showActions)}
                    >
                      <Plus size={14} /> Actions <ChevronDown size={13} />
                    </button>
                    <span>Enter to send · Shift + Enter for a new line</span>
                    <button
                      type="submit"
                      className="editor-agent-send"
                      aria-label="Send agent request"
                      disabled={!prompt.trim() || exhausted || Boolean(action?.selection && !selection)}
                    >
                      <ArrowUp size={17} />
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/** Applies the agent's HTML, refusing when the target text changed while the agent was working. */
function applyResult(editor: Editor, request: AgentRequest, response: AgentResponse): string | null {
  if (!editor.isEditable) return "This document is now read-only. The suggestion has not been applied.";
  const content = response.content!;
  const { doc } = editor.state;
  if (response.mode === "replace" && request.selection) {
    const review = reviewState(editor);
    if (!review || review.invalid) return "The selected text changed while the agent was working. Reject this suggestion and select the latest text to ask again.";
    const { from, to } = review;
    let containsNonText = false;
    doc.nodesBetween(from, to, (node) => {
      if (["image", "audio", "file", "table", "codeBlock", "pageLink", "databaseView"].includes(node.type.name)) containsNonText = true;
    });
    if (containsNonText) return "Select text only. AI rewrites cannot replace media, tables, or code blocks.";
    if (doc.textBetween(from, to, "\n") !== request.selection) {
      return "The selected text changed while the agent was working. Ask again to use the latest text.";
    }
    updateReview(editor, { type: "clear" });
    editor.chain().focus().insertContentAt({ from, to }, content).run();
    return null;
  }
  if (response.mode === "replace") {
    if (request.truncated) {
      return "This document is too long to rewrite as a whole. Select a section and ask again.";
    }
    if (!doc.eq(request.doc)) {
      return "The document changed while the agent was working. Ask again to use the latest version.";
    }
    let hasNonText = false;
    doc.descendants((node) => {
      if (["image", "audio", "file", "table", "codeBlock", "pageLink", "databaseView"].includes(node.type.name)) hasNonText = true;
    });
    if (hasNonText) return "Select a text-only section to rewrite. Whole-document AI rewrites cannot replace media, tables, or code blocks.";
    updateReview(editor, { type: "clear" });
    editor.chain().focus().setContent(content, { emitUpdate: true }).run();
    return null;
  }
  // Insert after the top-level block containing the selection end.
  const end = Math.min(request.to, doc.content.size);
  const $end = doc.resolve(end);
  const position = $end.depth > 0 ? $end.after(1) : end;
  editor.chain().focus().insertContentAt(position, content).run();
  return null;
}

/** Inert plain-text rendering of model HTML for the preview; never injects markup. */
function previewText(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  parsed.querySelectorAll("p,h1,h2,h3,li,tr,blockquote,pre,br").forEach((element) => {
    element.append("\n");
  });
  parsed.querySelectorAll("td,th").forEach((element) => element.append("\t"));
  return (parsed.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

function AgentActionMenu({
  id,
  hasSelection,
  onChoose,
}: {
  id: string;
  hasSelection: boolean;
  onChoose: (action: EditorAgentAction) => void;
}) {
  return (
    <div id={id} className="editor-agent-actions" role="group" aria-label="Agent actions">
      <p>What would you like to do?</p>
      {editorAgentActions.map((action) => (
        <button
          key={action.id}
          type="button"
          disabled={action.selection && !hasSelection}
          title={
            action.selection && !hasSelection
              ? "Select text in the document first"
              : action.description
          }
          onClick={() => onChoose(action)}
        >
          <action.icon size={16} />
          <span>
            {action.label}
            <small>{action.description}</small>
          </span>
          {action.selection && !hasSelection ? <em>Select text</em> : null}
        </button>
      ))}
    </div>
  );
}

function AgentRunView({
  run,
  onApply,
  onRetry,
  onEdit,
  onDiscard,
  exhausted,
  reviewInvalid,
}: {
  run: AgentRun;
  onApply: () => void;
  onRetry: () => void;
  onEdit: () => void;
  onDiscard: () => void;
  exhausted: boolean;
  reviewInvalid: boolean;
}) {
  const { request } = run;
  const response = run.status === "done" ? run.response : null;
  const applyLabel =
    response?.mode === "insert"
      ? "Insert"
      : "Accept";
  return (
    <div className="editor-agent-preview">
      <div className="editor-agent-request">
        <small>
          {request.actionLabel} · {request.selection ? "Selected text" : "Current document"}
        </small>
        {request.selection ? <blockquote>{request.selection}</blockquote> : null}
        <p>{request.prompt}</p>
      </div>
      {run.status === "pending" ? (
        <div className="editor-agent-notice" role="status">
          <Loader2 size={19} className="editor-agent-spin" />
          <div>
            <strong>Working on it…</strong>
            <p>Your document will not change until you apply the result.</p>
          </div>
        </div>
      ) : null}
      {run.status === "error" ? (
        <div className="editor-agent-notice editor-agent-error" role="alert">
          <Sparkles size={19} />
          <div>
            <strong>The writing agent could not finish</strong>
            <p>{run.message}</p>
          </div>
        </div>
      ) : null}
      {response ? (
        <div className="editor-agent-response" role="status">
          {response.reply ? <p className="editor-agent-reply">{response.reply}</p> : null}
          {response.content ? (
            response.mode === "replace" && !reviewInvalid ? (
              <p className="editor-agent-review-hint">Review the struck-through original and highlighted rewrite in your document. Accept to keep the rewrite, or Reject to leave the original unchanged.</p>
            ) : <div className="editor-agent-result" aria-label="Proposed content">{previewText(response.content)}</div>
          ) : null}
          {response.mode === "replace" && reviewInvalid ? <p className="editor-agent-apply-error" role="alert">The target text changed or contains a non-text block. Reject this suggestion and select a text-only section to ask again.</p> : null}
          {run.status === "done" && run.applyError ? (
            <p className="editor-agent-apply-error" role="alert">
              {run.applyError}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="editor-agent-preview-actions">
        {response?.content ? (
          <button type="button" className="editor-agent-apply" onClick={onApply} disabled={response.mode === "replace" && reviewInvalid}>
            <Check size={14} /> {applyLabel}
          </button>
        ) : null}
        {run.status !== "pending" ? (
          <button type="button" onClick={onRetry} disabled={exhausted}>
            <RotateCcw size={14} /> Try again
          </button>
        ) : null}
        <button type="button" onClick={onEdit}>
          <Pencil size={14} /> Edit prompt
        </button>
        <button type="button" onClick={onDiscard}>
          {run.status === "pending" ? "Cancel" : response?.mode === "replace" && response.content ? "Reject" : "Discard"}
        </button>
      </div>
    </div>
  );
}
