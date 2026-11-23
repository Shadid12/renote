import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableRow } from "@tiptap/extension-table";
import { afterEach, describe, expect, it } from "vitest";
import {
  DocumentPicture,
  DocumentTableCell,
  DocumentTableHeader,
  TableLimits,
} from "./editor-insert-extensions";

const editors: Editor[] = [];
function createEditor() {
  const editor = new Editor({
    extensions: [
      StarterKit,
      Table,
      TableRow,
      DocumentTableCell,
      DocumentTableHeader,
      TableLimits,
      DocumentPicture,
    ],
    content: "<p></p>",
  });
  editors.push(editor);
  return editor;
}
afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
});

describe("document insert extensions", () => {
  it("blocks oversized and nested tables", () => {
    const editor = createEditor();
    editor.commands.insertTable({ rows: 101, cols: 1 });
    expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
    editor.commands.insertTable({ rows: 1, cols: 21 });
    expect(editor.getJSON().content?.[0]?.type).toBe("paragraph");
    editor.commands.insertTable({ rows: 2, cols: 2 });
    const before = editor.getJSON();
    editor.commands.insertTable({ rows: 1, cols: 1 });
    expect(editor.getJSON()).toEqual(before);
  });

  it("ignores pasted remote images but preserves authenticated asset references", () => {
    const editor = createEditor();
    editor.commands.insertContent('<img src="https://example.com/tracker.png">');
    expect(editor.getJSON().content?.some((node) => node.type === "image")).toBe(false);
    editor.commands.clearContent();
    editor.commands.insertContent(
      '<img data-asset-id="saved-id" src="https://example.com/tracker.png" alt="Saved">',
    );
    expect(editor.getHTML()).toContain('src="/api/v1/assets/saved-id/content"');
    expect(editor.getHTML()).not.toContain("example.com");
  });
});
