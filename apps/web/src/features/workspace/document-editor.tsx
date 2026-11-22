import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import { TextStyle } from "@tiptap/extension-text-style";
import Underline from "@tiptap/extension-underline";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Pilcrow,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

const STORAGE_PREFIX = "renote:document:";

function storageKey(pageId: string) {
  return `${STORAGE_PREFIX}${pageId}`;
}

function loadDocument(pageId: string): Record<string, unknown> | undefined {
  try {
    const raw = localStorage.getItem(storageKey(pageId));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && (parsed as { type?: string }).type === "doc") {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // A corrupt local copy just falls back to a blank page.
  }
  return undefined;
}

interface DocumentEditorProps {
  pageId: string;
  title: string;
  editable: boolean;
}

/**
 * Word-style document surface, modeled on the paginated DOCX editor shown on
 * tiptap.dev: a formatting ribbon, a paper page, and a header/footer with a
 * live page count. Built on the open-source Tiptap editor.
 */
export function DocumentEditor({ pageId, title, editable }: DocumentEditorProps) {
  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
        Underline,
        TextStyle,
        Color,
        Highlight.configure({ multicolor: false }),
        Link.configure({ openOnClick: false, autolink: true }),
        TextAlign.configure({ types: ["heading", "paragraph"] }),
        Placeholder.configure({ placeholder: "Start writing…" }),
      ],
      content: loadDocument(pageId) ?? { type: "doc", content: [{ type: "paragraph" }] },
      editable,
      editorProps: { attributes: { class: "docx-prose", spellcheck: "true" } },
    },
    [pageId],
  );

  useEffect(() => {
    if (!editor) return;
    const persist = () => localStorage.setItem(storageKey(pageId), JSON.stringify(editor.getJSON()));
    editor.on("update", persist);
    return () => {
      editor.off("update", persist);
    };
  }, [editor, pageId]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  const pages = usePageCount(editor);

  return (
    <div className="docx-editor">
      <Toolbar editor={editor} editable={editable} />
      <div className="docx-stage">
        <article className="docx-page">
          <header className="docx-header">
            <span>{title || "Untitled"}</span>
            <span>Renote</span>
          </header>
          <EditorContent editor={editor} className="docx-body" />
          <footer className="docx-footer">
            <span>Confidential</span>
            <span>
              Page 1 of {pages}
            </span>
          </footer>
        </article>
      </div>
    </div>
  );
}

function usePageCount(editor: Editor | null) {
  const [pages, setPages] = useState(1);
  useEffect(() => {
    if (!editor) return;
    const measure = () => {
      const element = editor.view.dom;
      const styles = getComputedStyle(element);
      const lineHeight = Number.parseFloat(styles.lineHeight) || 24;
      const contentHeight = element.scrollHeight;
      setPages(Math.max(1, Math.ceil(contentHeight / (lineHeight * 32))));
    };
    measure();
    editor.on("update", measure);
    return () => {
      editor.off("update", measure);
    };
  }, [editor]);
  return pages;
}

function Toolbar({ editor, editable }: { editor: Editor | null; editable: boolean }) {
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
    <div className="docx-toolbar" role="toolbar" aria-label="Formatting">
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
        <option value={0}>Normal</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      <span className="docx-toolbar-divider" />
      <ToolbarButton label="Paragraph" disabled={!editable} onClick={() => run((current) => current.chain().focus().setParagraph().run())}>
        <Pilcrow size={15} />
      </ToolbarButton>
      <ToolbarButton label="Heading 1" pressed={state?.heading === 1} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleHeading({ level: 1 }).run())}>
        <Heading1 size={15} />
      </ToolbarButton>
      <ToolbarButton label="Heading 2" pressed={state?.heading === 2} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleHeading({ level: 2 }).run())}>
        <Heading2 size={15} />
      </ToolbarButton>
      <ToolbarButton label="Heading 3" pressed={state?.heading === 3} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleHeading({ level: 3 }).run())}>
        <Heading3 size={15} />
      </ToolbarButton>
      <span className="docx-toolbar-divider" />
      <ToolbarButton label="Bold" pressed={state?.bold} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleBold().run())}>
        <Bold size={15} />
      </ToolbarButton>
      <ToolbarButton label="Italic" pressed={state?.italic} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleItalic().run())}>
        <Italic size={15} />
      </ToolbarButton>
      <ToolbarButton label="Underline" pressed={state?.underline} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleUnderline().run())}>
        <UnderlineIcon size={15} />
      </ToolbarButton>
      <ToolbarButton label="Strikethrough" pressed={state?.strike} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleStrike().run())}>
        <Strikethrough size={15} />
      </ToolbarButton>
      <ToolbarButton label="Highlight" pressed={state?.highlight} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleHighlight().run())}>
        <Highlighter size={15} />
      </ToolbarButton>
      <span className="docx-toolbar-divider" />
      <ToolbarButton label="Align left" pressed={!state?.align} disabled={!editable} onClick={() => run((current) => current.chain().focus().setTextAlign("left").run())}>
        <AlignLeft size={15} />
      </ToolbarButton>
      <ToolbarButton label="Align center" pressed={state?.align === "center"} disabled={!editable} onClick={() => run((current) => current.chain().focus().setTextAlign("center").run())}>
        <AlignCenter size={15} />
      </ToolbarButton>
      <ToolbarButton label="Align right" pressed={state?.align === "right"} disabled={!editable} onClick={() => run((current) => current.chain().focus().setTextAlign("right").run())}>
        <AlignRight size={15} />
      </ToolbarButton>
      <ToolbarButton label="Justify" pressed={state?.align === "justify"} disabled={!editable} onClick={() => run((current) => current.chain().focus().setTextAlign("justify").run())}>
        <AlignJustify size={15} />
      </ToolbarButton>
      <span className="docx-toolbar-divider" />
      <ToolbarButton label="Bulleted list" pressed={state?.bulletList} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleBulletList().run())}>
        <List size={15} />
      </ToolbarButton>
      <ToolbarButton label="Numbered list" pressed={state?.orderedList} disabled={!editable} onClick={() => run((current) => current.chain().focus().toggleOrderedList().run())}>
        <ListOrdered size={15} />
      </ToolbarButton>
      <ToolbarButton label="Link" pressed={state?.link} disabled={!editable} onClick={setLink}>
        <LinkIcon size={15} />
      </ToolbarButton>
    </div>
  );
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
