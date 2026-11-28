import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { SelectionBookmark } from "@tiptap/pm/state";
import type { EditorEvents } from "@tiptap/core";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@renote/ui";
import { ImagePlus, Layers, Table2 } from "lucide-react";
import { LinkedViewPicker } from "../databases/linked-view";
import { PICTURE_TYPES, uploadPicture } from "./pictures";

export function EditorInsertControls({
  editor,
  editable,
  pageId,
}: {
  editor: Editor | null;
  editable: boolean;
  pageId: string;
}) {
  const [dialog, setDialog] = useState<"table" | "picture" | "database" | null>(null);
  const [rows, setRows] = useState(3);
  const [columns, setColumns] = useState(3);
  const [header, setHeader] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = useRef<AbortController | null>(null);
  const selection = useRef<SelectionBookmark | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return null;
      const { $from } = current.state.selection;
      for (let depth = $from.depth; depth > 0; depth--) {
        const node = $from.node(depth);
        if (node.type.name === "table")
          return {
            inTable: true,
            rows: node.childCount,
            columns: node.firstChild?.childCount ?? 0,
          };
      }
      return { inTable: current.isActive("table"), rows: 0, columns: 0 };
    },
  });

  useEffect(() => {
    if (!editor) return;
    const mapSelection = ({ transaction }: EditorEvents["transaction"]) => {
      if (selection.current) selection.current = selection.current.map(transaction.mapping);
    };
    editor.on("transaction", mapSelection);
    return () => {
      editor.off("transaction", mapSelection);
      upload.current?.abort();
    };
  }, [editor]);

  useEffect(() => {
    if (!editable) upload.current?.abort();
  }, [editable]);

  function openDialog(next: "table" | "picture" | "database") {
    if (!editor || !editable) return;
    selection.current = editor.state.selection.getBookmark();
    setFile(null);
    setAlt("");
    setError("");
    setUploading(false);
    setDialog(next);
  }

  function closeDialog() {
    upload.current?.abort();
    upload.current = null;
    selection.current = null;
    setUploading(false);
    setDialog(null);
  }

  function restoreSelection() {
    if (!editor || editor.isDestroyed || !editor.isEditable) return false;
    if (selection.current)
      editor.view.dispatch(
        editor.state.tr.setSelection(selection.current.resolve(editor.state.doc)),
      );
    return true;
  }

  async function insertPicture() {
    if (!file || !editor || !editable || uploading) return;
    const controller = new AbortController();
    upload.current = controller;
    setUploading(true);
    setError("");
    try {
      const assetId = await uploadPicture(pageId, file, controller.signal);
      if (controller.signal.aborted || !restoreSelection()) return;
      editor.chain().focus().insertContent({ type: "image", attrs: { assetId, alt } }).run();
      closeDialog();
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof Error
            ? reason.message
            : "The picture could not be uploaded. Try again.",
        );
    } finally {
      if (!controller.signal.aborted) setUploading(false);
    }
  }

  const tableActions = [
    {
      label: "Add row above",
      disabled: (state?.rows ?? 0) >= 100,
      run: () => editor?.chain().focus().addRowBefore().run(),
    },
    {
      label: "Add row below",
      disabled: (state?.rows ?? 0) >= 100,
      run: () => editor?.chain().focus().addRowAfter().run(),
    },
    {
      label: "Add column before",
      disabled: (state?.columns ?? 0) >= 20,
      run: () => editor?.chain().focus().addColumnBefore().run(),
    },
    {
      label: "Add column after",
      disabled: (state?.columns ?? 0) >= 20,
      run: () => editor?.chain().focus().addColumnAfter().run(),
    },
    { label: "Toggle header row", run: () => editor?.chain().focus().toggleHeaderRow().run() },
    { label: "Delete row", run: () => editor?.chain().focus().deleteRow().run() },
    { label: "Delete column", run: () => editor?.chain().focus().deleteColumn().run() },
    { label: "Delete table", run: () => editor?.chain().focus().deleteTable().run() },
  ];

  return (
    <>
      <button
        type="button"
        className="docx-toolbar-button"
        aria-label="Insert linked database"
        title="Insert linked database"
        disabled={!editable || !editor || state?.inTable}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openDialog("database")}
      >
        <Layers size={17} />
      </button>
      <LinkedViewPicker
        open={dialog === "database"}
        onClose={closeDialog}
        onSelect={(databaseId, viewId) => {
          if (!editable || !restoreSelection()) return;
          editor
            ?.chain()
            .focus()
            .insertContent({ type: "databaseView", attrs: { databaseId, viewId } })
            .run();
          closeDialog();
        }}
      />
      <button
        type="button"
        className="docx-toolbar-button"
        aria-label="Insert table"
        title="Insert table"
        disabled={!editable || !editor || state?.inTable}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openDialog("table")}
      >
        <Table2 size={17} />
      </button>
      <button
        type="button"
        className="docx-toolbar-button"
        aria-label="Insert picture"
        title="Insert picture"
        disabled={!editable || !editor || uploading}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => openDialog("picture")}
      >
        <ImagePlus size={17} />
      </button>
      {state?.inTable ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="docx-zoom"
              disabled={!editable}
              onMouseDown={(event) => event.preventDefault()}
            >
              Table options
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {tableActions.map((action) => (
              <DropdownMenuItem
                key={action.label}
                disabled={!editable || action.disabled}
                onSelect={action.run}
              >
                {action.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <Dialog
        open={dialog === "table"}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
        title="Insert table"
        description="Choose a size, then edit the cells directly in your document."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!editable || !restoreSelection() || editor?.isActive("table")) return;
            editor
              ?.chain()
              .focus()
              .insertTable({ rows, cols: columns, withHeaderRow: header })
              .run();
            closeDialog();
          }}
        >
          <div className="flex gap-4">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Rows
              <input
                className="rounded-md border border-line bg-surface p-2"
                type="number"
                min={1}
                max={100}
                required
                value={Number.isNaN(rows) ? "" : rows}
                onChange={(event) => setRows(event.target.valueAsNumber)}
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              Columns
              <input
                className="rounded-md border border-line bg-surface p-2"
                type="number"
                min={1}
                max={20}
                required
                value={Number.isNaN(columns) ? "" : columns}
                onChange={(event) => setColumns(event.target.valueAsNumber)}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={header}
              onChange={(event) => setHeader(event.target.checked)}
            />
            Header row
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                !editable ||
                !Number.isInteger(rows) ||
                rows < 1 ||
                rows > 100 ||
                !Number.isInteger(columns) ||
                columns < 1 ||
                columns > 20
              }
            >
              Insert table
            </Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={dialog === "picture"}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
        title="Insert picture"
        description="Upload a PNG, JPEG, GIF, or WebP up to 20 MB. Pictures stay private to people with access to this page."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void insertPicture();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            Picture file
            <input
              type="file"
              accept={PICTURE_TYPES.join(",")}
              required
              disabled={uploading}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError("");
              }}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Alt text
            <input
              className="rounded-md border border-line bg-surface p-2"
              placeholder="Describe the picture for screen readers"
              value={alt}
              maxLength={2000}
              disabled={uploading}
              onChange={(event) => setAlt(event.target.value)}
            />
          </label>
          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          {uploading ? (
            <p className="text-sm text-ink-muted" role="status">
              Uploading picture…
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={closeDialog}>
              Cancel
            </Button>
            <Button type="submit" disabled={!editable || !file || uploading}>
              {uploading ? "Uploading…" : "Insert picture"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
