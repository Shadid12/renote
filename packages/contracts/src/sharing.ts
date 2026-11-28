import { z } from "zod";
import { documentContentSchema } from "./documents";
import { roleSchema } from "./pages";

export const shareRoleSchema = z.enum(["viewer", "editor"]);
export type ShareRole = z.infer<typeof shareRoleSchema>;

export const invitationStateSchema = z.enum(["pending", "accepted", "expired", "revoked"]);
export type InvitationState = z.infer<typeof invitationStateSchema>;

export const grantSourceSchema = z.enum(["direct", "inherited"]);
export type GrantSource = z.infer<typeof grantSourceSchema>;

export const grantSchema = z.object({
  sourcePageId: z.string().min(1),
  sourceTitle: z.string().optional(),
  userId: z.string().min(1),
  role: shareRoleSchema,
  displayName: z.string(),
  source: grantSourceSchema.optional(),
}).passthrough();

export type Grant = z.infer<typeof grantSchema>;

export const invitationSchema = z
  .object({
    id: z.string().min(1),
    page_id: z.string().optional(),
    pageId: z.string().min(1).optional(),
    email: z.string().email(),
    role: shareRoleSchema,
    state: invitationStateSchema,
    expiresAt: z.string(),
  })
  .passthrough();

export type Invitation = z.infer<typeof invitationSchema>;

export const accessSchema = z.object({
  capabilities: z.object({
    role: roleSchema,
    canRead: z.boolean(),
    canEditContent: z.boolean(),
    canCreateChild: z.boolean(),
    canMove: z.boolean(),
    canTrash: z.boolean(),
    canRestore: z.boolean(),
    canPurge: z.boolean(),
    canShare: z.boolean(),
    canDuplicate: z.boolean(),
    canExport: z.boolean(),
    canFavorite: z.boolean(),
  }),
  grants: z.array(grantSchema),
});

export type AccessSummary = z.infer<typeof accessSchema>;

export const inviteRequestSchema = z.object({
  email: z.string().trim().email(),
  role: shareRoleSchema,
});

export type InviteRequest = z.infer<typeof inviteRequestSchema>;

export const inviteResponseSchema = z.object({
  id: z.string(),
  state: z.literal("pending"),
  expiresAt: z.string(),
});

export const okSchema = z.object({ ok: z.boolean() });

export const invitationLookupSchema = z.object({
  id: z.string(),
  title: z.string(),
  role: shareRoleSchema,
  expiresAt: z.string(),
  matchesEmail: z.boolean().optional(),
});

export type InvitationLookup = z.infer<typeof invitationLookupSchema>;

export const invitationAcceptSchema = z.object({
  pageId: z.string(),
  state: z.literal("accepted"),
});

export const publicLinkSchema = z.object({
  enabled: z.boolean(),
  url: z.string().nullable(),
});

export type PublicLink = z.infer<typeof publicLinkSchema>;

export const publicPageSchema = z.object({
  title: z.string(),
  icon: z.string().nullable(),
  updatedAt: z.string(),
  document: documentContentSchema,
});

export type PublicPage = z.infer<typeof publicPageSchema>;
