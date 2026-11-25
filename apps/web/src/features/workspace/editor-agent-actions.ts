import {
  Blocks,
  FilePenLine,
  ListChecks,
  MessageSquarePlus,
  Scissors,
  SpellCheck,
  Table2,
  WandSparkles,
} from "lucide-react";

/** Presets that prefill the composer; the (possibly edited) prompt is sent to the writing agent. */
export const editorAgentActions = [
  {
    id: "proofread",
    label: "Proof Read",
    description: "Fix spelling, grammar, and punctuation",
    icon: SpellCheck,
    selection: false,
    prompt:
      "Proofread the text. Fix spelling, grammar, and punctuation while preserving its meaning and formatting.",
  },
  {
    id: "rewrite",
    label: "Rewrite Selection",
    description: "Give the selected text a fresh take",
    icon: WandSparkles,
    selection: true,
    prompt: "Rewrite the selected text to improve clarity and flow while preserving its meaning.",
  },
  {
    id: "shorten",
    label: "Make it shorter",
    description: "Keep the essentials, lose the extra words",
    icon: Scissors,
    selection: false,
    prompt: "Make the text shorter and more concise while keeping the key information.",
  },
  {
    id: "paragraph",
    label: "Write a new paragraph",
    description: "Continue writing with document context",
    icon: FilePenLine,
    selection: false,
    prompt:
      "Write a new paragraph that follows naturally from this document. Match its tone and style.",
  },
  {
    id: "table",
    label: "Add comparison table",
    description: "Organize ideas in a side-by-side comparison",
    icon: Table2,
    selection: false,
    prompt:
      "Create a comparison table based on the document, with clear column headings and concise entries.",
  },
  {
    id: "comment",
    label: "Add AI comment",
    description: "Get feedback on your writing",
    icon: MessageSquarePlus,
    selection: false,
    prompt: "Review the text and suggest a helpful comment with specific, actionable feedback.",
  },
  {
    id: "component",
    label: "Insert custom component",
    description: "Describe a structured block to add",
    icon: Blocks,
    selection: false,
    prompt: "Insert a custom component into this document. Here is the block I would like: ",
  },
  {
    id: "explain",
    label: "Improve with explanation",
    description: "Polish the text and explain the changes",
    icon: ListChecks,
    selection: false,
    prompt: "Improve the text for clarity, readability, and tone. Explain the changes you suggest.",
  },
] as const;

export type EditorAgentAction = (typeof editorAgentActions)[number];
