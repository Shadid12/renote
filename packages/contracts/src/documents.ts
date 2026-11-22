import { z } from "zod";

// Full ProseMirror validation is performed by the server's editor schema.
export const documentContentSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.record(z.string(), z.unknown())).min(1),
});

export const documentSnapshotSchema = z.object({
  document: documentContentSchema,
  generation: z.number().int().nonnegative(),
  sequence: z.number().int().nonnegative(),
});

export const saveDocumentSchema = documentSnapshotSchema.omit({ sequence: true }).extend({
  expectedSequence: z.number().int().nonnegative(),
  operationId: z.string().min(1).max(128),
});

export type DocumentContent = z.infer<typeof documentContentSchema>;
export type DocumentSnapshot = z.infer<typeof documentSnapshotSchema>;
export type SaveDocumentInput = z.infer<typeof saveDocumentSchema>;
