import {
  FilePenLine,
  ListChecks,
  MessageSquarePlus,
  Scissors,
  SpellCheck,
  WandSparkles,
} from "lucide-react";

/** Presets that prefill the composer; the (possibly edited) prompt is sent to the writing agent. */
export const editorAgentActions = [
  {
    id: "summarize",
    label: "Summarize",
    description: "Capture the main points of your text",
    icon: ListChecks,
    selection: false,
    prompt: "Summarize the selected text, or the document if nothing is selected. Keep the key points and do not invent facts.",
  },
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
    id: "feedback",
    label: "Writing feedback",
    description: "Get feedback on your writing",
    icon: MessageSquarePlus,
    selection: false,
    prompt: "Review the text and suggest a helpful comment with specific, actionable feedback.",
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
