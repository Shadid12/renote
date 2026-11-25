import { z } from "zod";

export const agentRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(8000),
  action: z.string().max(64).optional(),
  selection: z.string().max(20000).default(""),
  /** Current document as editor HTML, possibly truncated by the client. */
  document: z.string().max(100000).default(""),
});

/**
 * `content` is HTML for the document. `mode` says whether it replaces the target
 * (the selection, or the whole document without one) or is inserted as new material.
 */
export const agentResponseSchema = z.object({
  reply: z.string(),
  mode: z.enum(["replace", "insert", "none"]),
  content: z.string().nullable(),
});

export type AgentRequest = z.input<typeof agentRequestSchema>;
export type AgentResponse = z.infer<typeof agentResponseSchema>;
