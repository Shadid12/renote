import { z } from "zod";

export const agentActionSchema = z.enum(["summarize", "proofread", "rewrite", "shorten", "paragraph", "feedback", "explain", "write"]);

export const agentRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(1000),
  action: agentActionSchema.default("write"),
  selection: z.string().max(8000).default(""),
  /** Plain text only, never HTML or asset references. */
  document: z.string().max(12000).default(""),
}).strict();

export const agentBudgetSchema = z.object({
  limit: z.number().int().nonnegative(),
  used: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
  resetsAt: z.string().datetime(),
});

/**
 * `content` is text with allowlisted basic formatting only. `mode` says whether it replaces the target
 * (the selection, or the whole document without one) or is inserted as new material.
 */
export const agentResponseSchema = z.object({
  reply: z.string().max(8000),
  mode: z.enum(["replace", "insert", "none"]),
  content: z.string().max(16000).nullable(),
});

export const agentResultSchema = agentResponseSchema.extend({ budget: agentBudgetSchema });
export type AgentBudget = z.infer<typeof agentBudgetSchema>;

export type AgentRequest = z.input<typeof agentRequestSchema>;
export type AgentResponse = z.infer<typeof agentResponseSchema>;
