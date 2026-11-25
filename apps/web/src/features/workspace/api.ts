import {
  operationSchema,
  pageDetailSchema,
  pageSummarySchema,
  trashItemSchema,
  documentSnapshotSchema,
  agentResultSchema,
  agentBudgetSchema,
  type AgentRequest,
  type SaveDocumentInput,
  type CreatePageInput,
  type PageDetail,
  type UpdatePageInput,
} from "@renote/contracts";
import { successEnvelopeSchema } from "@renote/contracts";
import { z } from "zod";
import { apiRequest } from "../../lib/api/client";

const pageList = successEnvelopeSchema(z.array(pageSummarySchema));
const pageResponse = successEnvelopeSchema(pageDetailSchema);
const trashResponse = successEnvelopeSchema(z.array(trashItemSchema));
const documentResponse = successEnvelopeSchema(documentSnapshotSchema);

export function fetchDocument(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/document`, { schema: documentResponse, signal }).then((result) => result.data);
}

export function saveDocument(pageId: string, input: SaveDocumentInput) {
  return apiRequest(`/api/v1/pages/${pageId}/document`, { method: "PUT", body: input, schema: documentResponse }).then((result) => result.data);
}

export function fetchTree(parentId: string | null, signal?: AbortSignal) {
  const query = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
  return apiRequest(`/api/v1/tree${query}`, { schema: pageList, signal }).then((result) => result.data);
}

export function fetchPage(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}`, { schema: pageResponse, signal }).then((result) => result.data);
}

export function fetchFavorites(signal?: AbortSignal) {
  return apiRequest("/api/v1/favorites", { schema: pageList, signal }).then((result) => result.data);
}

export function fetchRecent(signal?: AbortSignal) {
  return apiRequest("/api/v1/recent", { schema: pageList, signal }).then((result) => result.data);
}

export function fetchShared(signal?: AbortSignal) {
  return apiRequest("/api/v1/shared", { schema: pageList, signal }).then((result) => result.data);
}

export function fetchTrash(signal?: AbortSignal) {
  return apiRequest("/api/v1/trash", { schema: trashResponse, signal }).then((result) => result.data);
}

export function createPage(input: CreatePageInput, idempotencyKey: string) {
  return apiRequest("/api/v1/pages", {
    method: "POST",
    body: input,
    schema: pageResponse,
    idempotencyKey,
  }).then((result) => result.data);
}

export function updatePage(pageId: string, input: UpdatePageInput) {
  return apiRequest(`/api/v1/pages/${pageId}`, {
    method: "PATCH",
    body: input,
    schema: pageResponse,
  }).then((result) => result.data);
}

export function setFavorite(pageId: string, favorite: boolean) {
  return apiRequest(`/api/v1/favorites/${pageId}`, {
    method: favorite ? "PUT" : "DELETE",
    schema: successEnvelopeSchema(pageSummarySchema),
  });
}

export function movePreview(pageId: string, destinationParentId: string | null) {
  return apiRequest(`/api/v1/pages/${pageId}/move-preview`, {
    method: "POST",
    body: { destinationParentId },
    schema: successEnvelopeSchema(
      z.object({
        previewToken: z.string(),
        changes: z.array(z.object({ userId: z.string(), displayName: z.string(), before: z.string().nullable(), after: z.string().nullable() })),
        valid: z.boolean(),
        reason: z.string().optional(),
      }),
    ),
  }).then((result) => result.data);
}

export function movePage(pageId: string, input: { destinationParentId: string | null; beforePageId?: string | null; previewToken: string }) {
  return apiRequest(`/api/v1/pages/${pageId}/move`, {
    method: "POST",
    body: input,
    schema: pageResponse,
  }).then((result) => result.data);
}

export function duplicatePage(pageId: string, idempotencyKey: string) {
  return apiRequest(`/api/v1/pages/${pageId}/duplicate`, {
    method: "POST",
    schema: successEnvelopeSchema(z.object({ operation: operationSchema.partial({ errorMessage: true, createdAt: true, type: true }), page: pageDetailSchema })),
    idempotencyKey,
  }).then((result) => result.data);
}

export function trashPage(pageId: string) {
  return apiRequest(`/api/v1/pages/${pageId}/trash`, {
    method: "POST",
    schema: successEnvelopeSchema(trashItemSchema),
  });
}

export function restorePage(pageId: string, parentId?: string | null) {
  return apiRequest(`/api/v1/pages/${pageId}/restore`, {
    method: "POST",
    body: { parentId },
    schema: pageResponse,
  }).then((result) => result.data);
}

export function purgePage(pageId: string) {
  return apiRequest(`/api/v1/pages/${pageId}`, {
    method: "DELETE",
    schema: successEnvelopeSchema(z.object({ id: z.string(), status: z.string() })),
  });
}

export function askAgent(pageId: string, input: AgentRequest, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/agent`, {
    method: "POST",
    body: input,
    schema: successEnvelopeSchema(agentResultSchema),
    signal,
  }).then((result) => result.data);
}

export function fetchAgentBudget(pageId: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/pages/${pageId}/agent/usage`, {
    schema: successEnvelopeSchema(agentBudgetSchema), signal,
  }).then((result) => result.data);
}

export type { PageDetail };
