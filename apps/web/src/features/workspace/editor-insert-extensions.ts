import { Extension, Node, mergeAttributes, type Attributes } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { TableCell, TableHeader } from "@tiptap/extension-table";
import { pictureUrl } from "./pictures";

// The server schema supports spans/widths, but not Tiptap's cell-level alignment.
export const DocumentTableCell = TableCell.extend({
  addAttributes() {
    const attributes: Attributes = { ...this.parent?.() };
    delete attributes.align;
    return attributes;
  },
});
export const DocumentTableHeader = TableHeader.extend({
  addAttributes() {
    const attributes: Attributes = { ...this.parent?.() };
    delete attributes.align;
    return attributes;
  },
});

export const TableLimits = Extension.create({
  name: "tableLimits",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        filterTransaction(transaction) {
          if (!transaction.docChanged) return true;
          let valid = true;
          transaction.doc.descendants((node) => {
            if (node.type.name === "table" && node.childCount > 100) valid = false;
            if (node.type.name === "table")
              node.descendants((child) => {
                if (child.type.name === "table") valid = false;
              });
            if (node.type.name === "tableRow" && node.childCount > 20) valid = false;
            if (
              ["tableCell", "tableHeader"].includes(node.type.name) &&
              (node.attrs.colspan !== 1 || node.attrs.rowspan !== 1)
            )
              valid = false;
          });
          return valid;
        },
      }),
    ];
  },
});

// Store only an authenticated asset reference, never an arbitrary remote or data URL.
export const DocumentPicture = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      assetId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-asset-id"),
        rendered: false,
      },
      alt: { default: "" },
      caption: { default: "", rendered: false },
    };
  },
  parseHTML() {
    return [
      {
        tag: "img[data-asset-id]",
        getAttrs: (element) => (element.getAttribute("data-asset-id") ? {} : false),
      },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "img",
      mergeAttributes(HTMLAttributes, {
        "data-asset-id": node.attrs.assetId,
        src: pictureUrl(String(node.attrs.assetId)),
        loading: "lazy",
      }),
    ];
  },
});
