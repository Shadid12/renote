import { z } from "zod";

export const pageKindSchema = z.enum(["note", "database", "database_row"]);
export type PageKind = z.infer<typeof pageKindSchema>;

export const roleSchema = z.enum(["owner", "editor", "viewer"]);
export type Role = z.infer<typeof roleSchema>;

export const lifecycleStateSchema = z.enum(["active", "trashed"]);
export type LifecycleState = z.infer<typeof lifecycleStateSchema>;

export const capabilitiesSchema = z.object({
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
});

export type Capabilities = z.infer<typeof capabilitiesSchema>;

export const breadcrumbSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  kind: pageKindSchema,
  icon: z.string().nullable(),
});

export type Breadcrumb = z.infer<typeof breadcrumbSchema>;

export const pageSummarySchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  parentId: z.string().nullable(),
  kind: pageKindSchema,
  title: z.string(),
  icon: z.string().nullable(),
  position: z.string(),
  depth: z.number().int().min(1).max(20),
  hasChildren: z.boolean(),
  favorite: z.boolean(),
  lifecycle: lifecycleStateSchema,
  updatedAt: z.string(),
  revision: z.number().int().nonnegative(),
  capabilities: capabilitiesSchema,
});

export type PageSummary = z.infer<typeof pageSummarySchema>;

export const pageDetailSchema = pageSummarySchema.extend({
  breadcrumbs: z.array(breadcrumbSchema),
  fullWidth: z.boolean(),
  schemaVersion: z.number().int().positive(),
  documentGeneration: z.number().int().nonnegative(),
  createdAt: z.string(),
  creatorId: z.string(),
  duplicateStatus: z.enum(["complete", "incomplete"]).optional(),
});

export type PageDetail = z.infer<typeof pageDetailSchema>;

export const createPageSchema = z.object({
  parentId: z.string().nullable(),
  kind: z.enum(["note", "database"]),
  title: z.string().max(200).optional(),
  icon: z.string().max(16).nullable().optional(),
});

export type CreatePageInput = z.infer<typeof createPageSchema>;

export const updatePageSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  title: z.string().max(200).optional(),
  icon: z.string().max(16).nullable().optional(),
  fullWidth: z.boolean().optional(),
});

export type UpdatePageInput = z.infer<typeof updatePageSchema>;

export const conflictSchema = z.object({
  latest: pageDetailSchema,
  attempted: z.object({
    title: z.string().optional(),
    icon: z.string().nullable().optional(),
    fullWidth: z.boolean().optional(),
  }),
});

export type PageConflict = z.infer<typeof conflictSchema>;

export const movePreviewRequestSchema = z.object({
  destinationParentId: z.string().nullable(),
  beforePageId: z.string().nullable().optional(),
});

export const accessChangeSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  before: roleSchema.nullable(),
  after: roleSchema.nullable(),
});

export const movePreviewSchema = z.object({
  previewToken: z.string(),
  sourceRevision: z.number().int(),
  destinationRevision: z.number().int(),
  expiresAt: z.string(),
  changes: z.array(accessChangeSchema),
  valid: z.boolean(),
  reason: z.string().optional(),
});

export type MovePreview = z.infer<typeof movePreviewSchema>;

export const moveRequestSchema = movePreviewRequestSchema.extend({
  previewToken: z.string().min(1),
});

export const trashItemSchema = pageSummarySchema.extend({
  deletedAt: z.string(),
  purgeAt: z.string(),
  originalParentId: z.string().nullable(),
  originalParentLive: z.boolean(),
  sharingResumes: z.boolean(),
});

export type TrashItem = z.infer<typeof trashItemSchema>;

export const restoreRequestSchema = z.object({
  parentId: z.string().nullable().optional(),
});

export const operationStatusSchema = z.enum(["pending", "succeeded", "failed"]);
export type OperationStatus = z.infer<typeof operationStatusSchema>;

export const operationSchema = z.object({
  id: z.string(),
  type: z.enum(["duplicate", "export", "purge"]),
  status: operationStatusSchema,
  pageId: z.string().nullable(),
  resultPageId: z.string().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  createdAt: z.string(),
});

export type Operation = z.infer<typeof operationSchema>;

export const treeQuerySchema = z.object({
  parentId: z.string().nullable().optional(),
  cursor: z.string().optional(),
});
