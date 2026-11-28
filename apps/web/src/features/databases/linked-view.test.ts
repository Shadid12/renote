import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { validateDocument } from "../../../../../packages/editor-schema";
import { DocumentDatabaseView } from "./linked-view";

describe("linked database node", () => {
  it("roundtrips reference IDs without embedding private rows or titles", () => {
    const editor = new Editor({
      extensions: [StarterKit, DocumentDatabaseView],
      content: {
        type: "doc",
        content: [
          { type: "databaseView", attrs: { databaseId: "db_private", viewId: "view_private" } },
        ],
      },
    });
    try {
      const json = editor.getJSON();
      expect(json.content?.[0]).toEqual({
        type: "databaseView",
        attrs: { databaseId: "db_private", viewId: "view_private" },
      });
      expect(() => validateDocument(json)).not.toThrow();
      expect(editor.getHTML()).toContain('data-database-id="db_private"');
      expect(editor.getHTML()).not.toContain("A book");
    } finally {
      editor.destroy();
    }
  });
});
