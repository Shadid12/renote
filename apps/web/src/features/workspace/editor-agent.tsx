import { useEffect, useId, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  ArrowUp,
  ChevronDown,
  FileText,
  MousePointer2,
  Pencil,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { editorAgentActions, type EditorAgentAction } from "./editor-agent-actions";
import "./editor-agent.css";

type AgentRequest = {
  prompt: string;
  action: string;
  selection: string;
};

/** Local composer state only; submitting never changes the document or calls an API. */
export function EditorAgent({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [showActions, setShowActions] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [action, setAction] = useState<EditorAgentAction | null>(null);
  const [request, setRequest] = useState<AgentRequest | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const actionsId = useId();
  const selection = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const { from, to } = current.state.selection;
      return current.state.doc.textBetween(from, to, "\n").trim();
    },
  });

  useEffect(() => {
    if (open && !request) input.current?.focus();
  }, [open, request]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function chooseAction(next: EditorAgentAction) {
    setAction(next);
    setPrompt(next.prompt);
    setShowActions(false);
    input.current?.focus();
  }

  function submit() {
    if (!prompt.trim() || (action?.selection && !selection)) return;
    setRequest({ prompt: prompt.trim(), action: action?.label ?? "Ask questions", selection });
    setShowActions(false);
  }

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
            <Sparkles size={18} />
            <span>{request ? "View agent request" : "Ask questions or make changes…"}</span>
            <span className="editor-agent-trigger-end">
              <ArrowUp size={16} />
            </span>
          </button>
        ) : (
          <section id={panelId} className="editor-agent-panel" aria-label="Writing agent">
            <header className="editor-agent-header">
              <span>
                <Sparkles size={16} /> Writing agent <small>UI preview</small>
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
            {request ? (
              <AgentRequestPreview
                request={request}
                onEdit={() => setRequest(null)}
                onDiscard={() => {
                  setRequest(null);
                  setPrompt("");
                  setAction(null);
                  setShowActions(true);
                }}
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
                    placeholder="Ask questions or make changes…"
                    value={prompt}
                    rows={3}
                    maxLength={8000}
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
                      disabled={!prompt.trim() || Boolean(action?.selection && !selection)}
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

function AgentRequestPreview({
  request,
  onEdit,
  onDiscard,
}: {
  request: AgentRequest;
  onEdit: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="editor-agent-preview">
      <div className="editor-agent-request">
        <small>
          {request.action} · {request.selection ? "Selected text" : "Current document"}
        </small>
        {request.selection ? <blockquote>{request.selection}</blockquote> : null}
        <p>{request.prompt}</p>
      </div>
      <div className="editor-agent-notice" role="status">
        <Sparkles size={19} />
        <div>
          <strong>Ready when your AI is connected</strong>
          <p>
            This is a UI preview. Your request has not been sent and your document has not been
            changed.
          </p>
        </div>
      </div>
      <div className="editor-agent-preview-actions">
        <button type="button" onClick={onEdit}>
          <Pencil size={14} /> Edit prompt
        </button>
        <button type="button" onClick={onDiscard}>
          Discard
        </button>
      </div>
    </div>
  );
}
