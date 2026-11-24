import { Extension, Node, mergeAttributes, type Attributes } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import { TableCell, TableHeader } from "@tiptap/extension-table";
import { pictureUrl } from "./pictures";
import { audioUrl, formatRecordingTime } from "./audio";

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

export const DocumentAudio = Node.create({
  name: "audio",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      assetId: {
        default: null,
        rendered: false,
        parseHTML: (element) => element.getAttribute("data-asset-id"),
      },
      title: {
        default: "Audio recording",
        rendered: false,
        parseHTML: (element) => element.getAttribute("data-title") || "Audio recording",
      },
      duration: {
        default: 0,
        rendered: false,
        parseHTML: (element) => Number(element.getAttribute("data-duration")) || 0,
      },
    };
  },
  parseHTML() {
    return [{ tag: "figure[data-audio][data-asset-id]" }];
  },
  renderHTML({ node }) {
    return [
      "figure",
      {
        "data-audio": "",
        "data-asset-id": node.attrs.assetId,
        "data-title": node.attrs.title,
        "data-duration": node.attrs.duration,
        class: "docx-audio",
        contenteditable: "false",
      },
      [
        "figcaption",
        {},
        `${node.attrs.title} · ${formatRecordingTime(Number(node.attrs.duration))}`,
      ],
      [
        "audio",
        {
          controls: "",
          preload: "metadata",
          src: audioUrl(String(node.attrs.assetId)),
          "aria-label": node.attrs.title,
        },
      ],
    ];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("figure");
      dom.className = "docx-audio";
      dom.contentEditable = "false";
      const caption = document.createElement("figcaption");
      caption.textContent = `${node.attrs.title} · ${formatRecordingTime(Number(node.attrs.duration))}`;
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = audioUrl(String(node.attrs.assetId));
      audio.setAttribute("aria-label", String(node.attrs.title));
      const error = document.createElement("p");
      error.hidden = true;
      error.className = "text-sm text-danger";
      error.setAttribute("role", "alert");
      error.textContent =
        "This recording could not be played. Try reloading the note or checking your connection.";
      audio.addEventListener("error", () => {
        error.hidden = false;
      });
      audio.addEventListener("loadedmetadata", () => {
        error.hidden = true;
      });
      dom.append(caption, audio, error);
      return {
        dom,
        stopEvent: (event) => event.target === audio,
        ignoreMutation: () => true,
        destroy: () => {
          if (!audio.paused) audio.pause();
          audio.removeAttribute("src");
        },
      };
    };
  },
});
