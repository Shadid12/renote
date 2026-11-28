import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { Table, TableRow } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  documentContentSchema,
  documentSnapshotSchema,
  type DocumentSnapshot,
} from "@renote/contracts";
import { useQuery } from "@tanstack/react-query";
import { ErrorState, Skeleton } from "@renote/ui";
import {
  Bold,
  Code2,
  Download,
  Highlighter,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { fetchDocument } from "./api";
import { useDocumentSave } from "./use-document-save";
import { EditorInsertControls } from "./editor-insert-controls";
import { DocumentDatabaseView } from "../databases/linked-view";
import { AudioRecorder } from "./audio-recorder";
import { EditorAgent } from "./editor-agent";
import { AgentReview } from "./editor-agent-review";
import { downloadDocumentZip } from "./document-export";
import {
  DocumentPicture,
  DocumentAudio,
  DocumentTableCell,
  DocumentTableHeader,
  TableLimits,
} from "./editor-insert-extensions";
import "./editor-inserts.css";

function recoverDocument(pageId: string, snapshot: DocumentSnapshot, editable: boolean) {
  if (!editable) return { document: snapshot.document, migrated: false, staleDraft: false };
  try {
    const raw = localStorage.getItem(`renote:document:${pageId}:draft`);
    if (raw) {
      const draft = documentSnapshotSchema.parse(JSON.parse(raw));
      if (draft.generation === snapshot.generation && draft.sequence === snapshot.sequence) {
        return { document: draft.document, migrated: true, staleDraft: false };
      }
      return { document: snapshot.document, migrated: false, staleDraft: true };
    }
    const legacy = localStorage.getItem(`renote:document:${pageId}`);
    if (legacy && snapshot.sequence === 0) {
      return {
        document: documentContentSchema.parse(JSON.parse(legacy)),
        migrated: true,
        staleDraft: false,
      };
    }
  } catch {
    // Never allow a corrupt recovery copy to block loading the database document.
  }
  return { document: snapshot.document, migrated: false, staleDraft: false };
}

interface DocumentEditorProps {
  pageId: string;
  title: string;
  editable: boolean;
  onTitleChange: (title: string) => void;
  onTitleBlur: () => void;
  titleStatus: string;
  actions: ReactNode;
  collection?: boolean;
  beforeContent?: ReactNode;
  /** A document already loaded for someone who is not signed in. */
  snapshot?: DocumentSnapshot;
}

/** Open-source Tiptap editor with a minimal ribbon and document surface. */
export function DocumentEditor(props: DocumentEditorProps) {
  const query = useQuery({
    queryKey: ["document", props.pageId],
    queryFn: ({ signal }) => fetchDocument(props.pageId, signal),
    enabled: !props.collection && !props.snapshot,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  if (props.snapshot)
    return <LoadedDocumentEditor key={props.pageId} {...props} initial={props.snapshot} />;
  if (!props.collection && query.isPending)
    return (
      <div className="p-6">
        <Skeleton className="h-10 w-full" />
      </div>
    );
  if (!props.collection && (query.isError || !query.data))
    return (
      <div className="p-6">
        <ErrorState
          message="The document could not be loaded. Your content has not been changed."
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  return (
    <LoadedDocumentEditor key={props.pageId} {...props} initial={query.data ?? EMPTY_SNAPSHOT} />
  );
}

const EMPTY_SNAPSHOT: DocumentSnapshot = {
  document: { type: "doc", content: [{ type: "paragraph" }] },
  generation: 0,
  sequence: 0,
};

function LoadedDocumentEditor({
  pageId,
  title,
  editable,
  onTitleChange,
  onTitleBlur,
  titleStatus,
  actions,
  collection = false,
  beforeContent,
  initial,
  snapshot,
}: DocumentEditorProps & { initial: DocumentSnapshot }) {
  const [baseSnapshot] = useState(initial);
  const [zoom, setZoom] = useState(100);
  const [recovery] = useState(() => recoverDocument(pageId, baseSnapshot, editable && !collection));
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, underline: false }),
        Underline,
        TextStyle,
        FontFamily,
        FontSize,
        Color,
        Highlight.configure({ multicolor: false }),
        Link.configure({ openOnClick: false, autolink: true, protocols: ["mailto"] }),
        TextAlign.configure({ types: ["heading", "paragraph"] }),
        Placeholder.configure({ placeholder: "Start writing…" }),
        Table.configure({ resizable: false, renderWrapper: true }),
        TableRow,
        DocumentTableCell,
        DocumentTableHeader,
        TableLimits,
        DocumentPicture,
        DocumentAudio,
        DocumentDatabaseView.configure({ readOnly: Boolean(snapshot) }),
        AgentReview,
      ],
      content: recovery.document,
      editable: editable && !collection,
      editorProps: {
        attributes: {
          class: "docx-prose",
          spellcheck: "true",
          role: "textbox",
          "aria-label": "Document content",
          "aria-multiline": "true",
        },
      },
    },
    [pageId],
  );

  const save = useDocumentSave(
    editor,
    pageId,
    baseSnapshot,
    editable && !collection,
    recovery.migrated,
  );

  useEffect(() => {
    editor?.setEditable(editable && !collection);
  }, [editor, editable, collection]);

  return (
    <div className="docx-editor">
      <Toolbar
        pageId={pageId}
        editor={editor}
        editable={editable && !collection}
        zoom={zoom}
        onZoomChange={setZoom}
        title={title}
        actions={actions}
        collection={collection}
        saveStatus={
          collection
            ? ""
            : !editable
              ? "Read only"
              : {
                  saved: "Saved",
                  unsaved: "Unsaved changes",
                  saving: "Saving…",
                  error: "Not saved",
                  conflict: "Save conflict",
                }[save.status]
        }
      />
      {save.status === "error" ? (
        <p className="docx-save-error" role="alert">
          Your changes could not be saved to the database. Keep this page open.{" "}
          <button type="button" className="underline" onClick={save.retry}>
            Retry save
          </button>
        </p>
      ) : null}
      {save.status === "conflict" ? (
        <p className="docx-save-error" role="alert">
          This document changed in another tab or device. Your draft is preserved in this browser
          when storage is available. Download your copy before reloading to review the latest
          version.
        </p>
      ) : null}
      {recovery.staleDraft ? (
        <p className="docx-save-error" role="alert">
          An older unsaved browser draft was found. The database version is shown to avoid
          overwriting newer changes.{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              const raw = localStorage.getItem(`renote:document:${pageId}:draft`);
              if (!raw) return;
              const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = "renote-recovery-draft.json";
              anchor.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download recovery draft
          </button>
        </p>
      ) : null}
      <div className="docx-stage">
        <article className="docx-page" style={{ zoom: zoom / 100 }}>
          <header className="docx-header">
            <span className="sr-only" role="status">
              {titleStatus}
            </span>
            <input
              className="docx-title"
              aria-label="Page title"
              title={titleStatus}
              value={title}
              placeholder="Untitled"
              disabled={!editable}
              onChange={(event) => onTitleChange(event.target.value)}
              onBlur={onTitleBlur}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                  if (!collection) editor?.commands.focus();
                }
              }}
            />
            <span className="docx-brand">
              renote<span>{collection ? "COLLECTION" : "DOCUMENT"}</span>
            </span>
          </header>
          {beforeContent}
          {collection ? (
            <p className="docx-collection-message">Rows and properties are coming soon.</p>
          ) : (
            <EditorContent editor={editor} className="docx-body" />
          )}
        </article>
      </div>
      {editor && editable && !collection ? <EditorAgent editor={editor} pageId={pageId} /> : null}
    </div>
  );
}

function Toolbar({
  pageId,
  editor,
  editable,
  zoom,
  onZoomChange,
  title,
  actions,
  collection,
  saveStatus,
}: {
  pageId: string;
  editor: Editor | null;
  editable: boolean;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  title: string;
  actions: ReactNode;
  collection: boolean;
  saveStatus: string;
}) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null;
      const heading = ([1, 2, 3] as const).find((level) => current.isActive("heading", { level }));
      return {
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        highlight: current.isActive("highlight"),
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        link: current.isActive("link"),
        code: current.isActive("code"),
        blockquote: current.isActive("blockquote"),
        fontFamily: (current.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
        fontSize: (current.getAttributes("textStyle").fontSize as string | undefined) ?? "16px",
        color: (current.getAttributes("textStyle").color as string | undefined) ?? "#242424",
        align: (["center", "right", "justify"] as const).find((value) =>
          current.isActive({ textAlign: value }),
        ),
        heading: heading ?? 0,
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  });

  function run(command: (current: Editor) => void) {
    if (!editor || !editable) return;
    command(editor);
  }

  function setLink() {
    if (!editor || !editable) return;
    const previous = (editor.getAttributes("link").href as string | undefined) ?? "";
    const next = window.prompt("Link address", previous);
    if (next === null) return;
    if (next.trim() === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = /^(https?:|mailto:|\/)/i.test(next) ? next : `https://${next}`;
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }

  return (
    <>
      <div className="docx-toolbar" role="toolbar" aria-label="Formatting">
        <div className="docx-toolbar-group">
          <ToolbarButton
            label="Zoom out"
            disabled={zoom <= 50}
            onClick={() => onZoomChange(Math.max(50, zoom - 10))}
          >
            <Minus size={17} />
          </ToolbarButton>
          <button
            type="button"
            className="docx-zoom"
            title="Reset zoom"
            aria-label={`Zoom ${zoom}%, reset to 100%`}
            onClick={() => onZoomChange(100)}
          >
            {zoom}%
          </button>
          <ToolbarButton
            label="Zoom in"
            disabled={zoom >= 150}
            onClick={() => onZoomChange(Math.min(150, zoom + 10))}
          >
            <Plus size={17} />
          </ToolbarButton>
        </div>
        <span className="docx-toolbar-divider" />
        <select
          className="docx-style-select"
          aria-label="Text style"
          disabled={!editable}
          value={state?.heading ?? 0}
          onChange={(event) => {
            const level = Number(event.target.value);
            run((current) => {
              const chain = current.chain().focus();
              if (level === 0) chain.setParagraph().run();
              else chain.setHeading({ level: level as 1 | 2 | 3 }).run();
            });
          }}
        >
          <option value={0}>Text</option>
          <option value={1}>Heading 1</option>
          <option value={2}>Heading 2</option>
          <option value={3}>Heading 3</option>
        </select>
        <span className="docx-toolbar-divider" />
        <select
          className="docx-font-select"
          aria-label="Font family"
          disabled={!editable}
          value={state?.fontFamily ?? ""}
          onChange={(event) =>
            run((current) =>
              event.target.value
                ? current.chain().focus().setFontFamily(event.target.value).run()
                : current.chain().focus().unsetFontFamily().run(),
            )
          }
        >
          <option value="">Default · Sans</option>
          <option value="Arial">Arial</option>
          <option value="Georgia">Georgia</option>
          <option value="monospace">Monospace</option>
        </select>
        <span className="docx-toolbar-divider" />
        <select
          className="docx-size-select"
          aria-label="Font size"
          disabled={!editable}
          value={state?.fontSize ?? "16px"}
          onChange={(event) =>
            run((current) => current.chain().focus().setFontSize(event.target.value).run())
          }
        >
          {[12, 14, 16, 18, 20, 24, 28, 32, 48].map((size) => (
            <option key={size} value={`${size}px`}>
              {size}
            </option>
          ))}
        </select>
        <span className="docx-toolbar-divider" />
        <ToolbarButton
          label="Bold"
          pressed={state?.bold}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleBold().run())}
        >
          <Bold size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          pressed={state?.italic}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleItalic().run())}
        >
          <Italic size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Underline"
          pressed={state?.underline}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleUnderline().run())}
        >
          <UnderlineIcon size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Strikethrough"
          pressed={state?.strike}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleStrike().run())}
        >
          <Strikethrough size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Inline code"
          pressed={state?.code}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleCode().run())}
        >
          <Code2 size={17} />
        </ToolbarButton>
        <label className="docx-color-picker" title="Text color">
          <span aria-hidden>A</span>
          <input
            type="color"
            aria-label="Text color"
            disabled={!editable}
            value={state?.color ?? "#242424"}
            onChange={(event) =>
              run((current) => current.chain().focus().setColor(event.target.value).run())
            }
          />
        </label>
        <ToolbarButton
          label="Highlight"
          pressed={state?.highlight}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleHighlight().run())}
        >
          <Highlighter size={17} />
        </ToolbarButton>
        <span className="docx-toolbar-divider" />
        <ToolbarButton label="Link" pressed={state?.link} disabled={!editable} onClick={setLink}>
          <LinkIcon size={17} />
        </ToolbarButton>
        <EditorInsertControls editor={editor} editable={editable} pageId={pageId} />
        <AudioRecorder editor={editor} editable={editable} pageId={pageId} />
        <ToolbarButton
          label="Block quote"
          pressed={state?.blockquote}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleBlockquote().run())}
        >
          <Quote size={17} />
        </ToolbarButton>
        <span className="docx-toolbar-divider" />
        <ToolbarButton
          label="Bulleted list"
          pressed={state?.bulletList}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleBulletList().run())}
        >
          <List size={17} />
        </ToolbarButton>
        <ToolbarButton
          label="Numbered list"
          pressed={state?.orderedList}
          disabled={!editable}
          onClick={() => run((current) => current.chain().focus().toggleOrderedList().run())}
        >
          <ListOrdered size={17} />
        </ToolbarButton>
        <select
          className="docx-alignment-select"
          aria-label="Text alignment"
          disabled={!editable}
          value={state?.align ?? "left"}
          onChange={(event) =>
            run((current) => current.chain().focus().setTextAlign(event.target.value).run())
          }
        >
          <option value="left">Align left</option>
          <option value="center">Center</option>
          <option value="right">Align right</option>
          <option value="justify">Justify</option>
        </select>
        <span className="docx-toolbar-divider" />
        <ToolbarButton
          label="Undo"
          disabled={!editable || !state?.canUndo}
          onClick={() => run((current) => current.chain().focus().undo().run())}
        >
          <Undo2 size={15} />
        </ToolbarButton>
        <ToolbarButton
          label="Redo"
          disabled={!editable || !state?.canRedo}
          onClick={() => run((current) => current.chain().focus().redo().run())}
        >
          <Redo2 size={15} />
        </ToolbarButton>
        <span className="docx-toolbar-divider" />
        <span className="docx-toolbar-spacer" />
        <span className="docx-save-status" role="status" data-state={saveState(saveStatus)}>
          <span key={saveStatus} className="docx-save-label">
            {saveStatus}
          </span>
        </span>
        <ToolbarButton
          label={exporting ? "Exporting ZIP…" : "Download ZIP"}
          disabled={!editor || collection || exporting}
          onClick={async () => {
            if (!editor) return;
            setExporting(true);
            setExportError(null);
            try {
              await downloadDocumentZip(title, editor.getHTML());
            } catch (error) {
              setExportError(error instanceof Error ? error.message : "Please try again.");
            } finally {
              setExporting(false);
            }
          }}
        >
          <Download size={17} />
        </ToolbarButton>
        {actions}
      </div>
      {exportError ? (
        <p className="docx-save-error" role="alert">
          Export failed. No ZIP was downloaded. {exportError}
        </p>
      ) : null}
    </>
  );
}

function saveState(status: string) {
  if (status === "Saving…") return "saving";
  if (status === "Saved") return "saved";
  if (status === "Unsaved changes") return "unsaved";
  if (status === "Not saved" || status === "Save conflict") return "error";
  return undefined;
}

function ToolbarButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="docx-toolbar-button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
