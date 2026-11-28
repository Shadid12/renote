import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Slice } from "@tiptap/pm/model";

type Review = {
  from: number;
  to: number;
  original: Slice;
  invalid: boolean;
  proposal?: { text: string; onAccept: () => void; onReject: () => void };
};

type ReviewAction =
  | { type: "start"; from: number; to: number }
  | { type: "clear" }
  | { type: "pending" }
  | { type: "proposal"; proposal: NonNullable<Review["proposal"]> };

export const agentReviewKey = new PluginKey<Review | null>("agent-review");

export function reviewState(editor: Editor) { return agentReviewKey.getState(editor.state); }

export function updateReview(editor: Editor, action: ReviewAction) {
  if (!editor.isDestroyed) {
    editor.view.dispatch(editor.state.tr.setMeta(agentReviewKey, action).setMeta("addToHistory", false));
  }
}

function hasNonText(state: EditorState, from: number, to: number) {
  let found = false;
  state.doc.nodesBetween(from, to, (node) => {
    if (["image", "audio", "file", "table", "codeBlock", "pageLink", "databaseView"].includes(node.type.name)) found = true;
  });
  return found;
}

/** Local, ephemeral suggestions. No marks/nodes or model HTML enter the saved document. */
export const AgentReview = Extension.create({
  name: "agentReview",
  addProseMirrorPlugins() {
    return [new Plugin<Review | null>({
      key: agentReviewKey,
      state: {
        init: () => null,
        apply(transaction, previous, _oldState, newState) {
          const action = transaction.getMeta(agentReviewKey) as ReviewAction | undefined;
          if (action?.type === "clear") return null;
          if (action?.type === "start") {
            const { from, to } = action;
            return { from, to, original: newState.doc.slice(from, to), invalid: hasNonText(newState, from, to) };
          }
          if (!previous) return null;
          let next = previous;
          if (transaction.docChanged && !previous.invalid) {
            const start = transaction.mapping.mapResult(previous.from, 1);
            const end = transaction.mapping.mapResult(previous.to, -1);
            const from = start.pos, to = end.pos;
            const invalid = start.deleted || end.deleted || from > to || !newState.doc.slice(from, to).eq(previous.original);
            next = { ...previous, from, to, invalid };
          }
          if (action?.type === "pending") return { ...next, proposal: undefined };
          if (action?.type === "proposal") return { ...next, proposal: action.proposal };
          return next;
        },
      },
      props: {
        decorations(state) {
          const review = agentReviewKey.getState(state);
          if (!review || review.invalid || !review.proposal) return DecorationSet.empty;
          const { from, to, proposal } = review;
          const decorations: Decoration[] = [];
          // Inline decorations preserve original rich text without adding strike marks to JSON.
          if (from < to) decorations.push(Decoration.inline(from, to, { class: "agent-review-deletion" }));
          decorations.push(Decoration.widget(to, () => {
            const wrapper = document.createElement("span");
            wrapper.className = "agent-review-suggestion";
            wrapper.contentEditable = "false";
            wrapper.setAttribute("role", "group");
            wrapper.setAttribute("aria-label", "Suggested rewrite");
            const insertion = document.createElement("span");
            insertion.className = "agent-review-insertion";
            insertion.setAttribute("aria-label", "Proposed text");
            insertion.textContent = proposal.text;
            const controls = document.createElement("span");
            controls.className = "agent-review-controls";
            for (const [label, callback] of [["Accept", proposal.onAccept], ["Reject", proposal.onReject]] as const) {
              const button = document.createElement("button");
              button.type = "button";
              button.className = `agent-review-${label.toLowerCase()}`;
              button.textContent = label;
              button.setAttribute("aria-label", `${label} suggested rewrite`);
              button.addEventListener("mousedown", (event) => event.preventDefault());
              button.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); callback(); });
              controls.append(button);
            }
            wrapper.append(insertion, controls);
            return wrapper;
          }, { side: -1, stopEvent: () => true, ignoreSelection: true }));
          return DecorationSet.create(state.doc, decorations);
        },
      },
    })];
  },
});
