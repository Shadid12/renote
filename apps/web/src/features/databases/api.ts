import {
  databaseOptionSchema,
  databasePropertySchema,
  databaseRowSchema,
  databaseSchema,
  databaseSummarySchema,
  databaseViewSchema,
  deletedRowSchema,
  successEnvelopeSchema,
  type DatabaseFilter,
  type DatabaseSort,
  type EditablePropertyType,
  type OptionColor,
  type ViewConfig,
} from "@renote/contracts";
import { z } from "zod";
import { apiRequest } from "../../lib/api/client";
import { mocksEnabled } from "../../lib/config";
import { parseApiError } from "../../lib/api/errors";

const base = (databaseId: string) => `/api/v1/databases/${encodeURIComponent(databaseId)}`;

export function fetchDatabase(databaseId: string, signal?: AbortSignal) {
  return apiRequest(base(databaseId), {
    schema: successEnvelopeSchema(databaseSchema),
    signal,
  }).then((result) => result.data);
}

export function fetchDatabases(q: string, signal?: AbortSignal) {
  return apiRequest(`/api/v1/databases?q=${encodeURIComponent(q)}`, {
    schema: successEnvelopeSchema(z.array(databaseSummarySchema)),
    signal,
  }).then((result) => result.data);
}

export interface RowQuery {
  filters: DatabaseFilter[];
  sorts: DatabaseSort[];
}

export function queryRows(
  databaseId: string,
  query: RowQuery & { cursor?: string; limit?: number },
  signal?: AbortSignal,
) {
  return apiRequest(`${base(databaseId)}/query`, {
    method: "POST",
    body: { limit: 50, ...query },
    schema: successEnvelopeSchema(z.array(databaseRowSchema)),
    signal,
  }).then((result) => ({ rows: result.data, nextCursor: result.meta?.nextCursor ?? null }));
}

export function fetchRow(databaseId: string, rowId: string, signal?: AbortSignal) {
  return apiRequest(`${base(databaseId)}/rows/${encodeURIComponent(rowId)}`, {
    schema: successEnvelopeSchema(databaseRowSchema),
    signal,
  }).then((result) => result.data);
}

export function fetchDeletedRows(databaseId: string, signal?: AbortSignal) {
  return apiRequest(`${base(databaseId)}/deleted-rows`, {
    schema: successEnvelopeSchema(z.array(deletedRowSchema)),
    signal,
  }).then((result) => result.data);
}

export function createRow(databaseId: string, title: string, idempotencyKey: string) {
  return apiRequest(`${base(databaseId)}/rows`, {
    method: "POST",
    body: { title },
    schema: successEnvelopeSchema(databaseRowSchema),
    idempotencyKey,
  }).then((result) => result.data);
}

export function updateCell(
  databaseId: string,
  rowId: string,
  propertyId: string,
  value: unknown,
  expectedRevision: number,
) {
  return apiRequest(
    `${base(databaseId)}/rows/${encodeURIComponent(rowId)}/cells/${encodeURIComponent(propertyId)}`,
    {
      method: "PATCH",
      body: { value, expectedRevision },
      schema: successEnvelopeSchema(z.object({ value: z.unknown(), revision: z.number().int() })),
    },
  ).then((result) => result.data);
}

export function trashRow(databaseId: string, rowId: string) {
  return apiRequest(`${base(databaseId)}/rows/${encodeURIComponent(rowId)}/trash`, {
    method: "POST",
    schema: successEnvelopeSchema(z.object({ id: z.string() })),
  });
}

export function restoreRow(databaseId: string, rowId: string) {
  return apiRequest(`${base(databaseId)}/rows/${encodeURIComponent(rowId)}/restore`, {
    method: "POST",
    schema: successEnvelopeSchema(databaseRowSchema),
  }).then((result) => result.data);
}

export function reorderRow(databaseId: string, rowId: string, beforeRowId: string | null) {
  return apiRequest(`${base(databaseId)}/rows/${encodeURIComponent(rowId)}/reorder`, {
    method: "POST",
    body: { beforeRowId },
    schema: successEnvelopeSchema(databaseRowSchema),
  }).then((result) => result.data);
}

const propertyResponse = successEnvelopeSchema(databasePropertySchema);

export function createProperty(
  databaseId: string,
  input: { name: string; type: EditablePropertyType },
) {
  return apiRequest(`${base(databaseId)}/properties`, {
    method: "POST",
    body: input,
    schema: propertyResponse,
  }).then((result) => result.data);
}

export function updateProperty(
  databaseId: string,
  propertyId: string,
  input: {
    expectedRevision: number;
    name?: string;
    type?: EditablePropertyType;
    position?: number;
  },
) {
  return apiRequest(`${base(databaseId)}/properties/${encodeURIComponent(propertyId)}`, {
    method: "PATCH",
    body: input,
    schema: propertyResponse,
  }).then((result) => result.data);
}

export function deleteProperty(databaseId: string, propertyId: string, expectedRevision: number) {
  return apiRequest(`${base(databaseId)}/properties/${encodeURIComponent(propertyId)}`, {
    method: "DELETE",
    body: { expectedRevision },
    schema: propertyResponse,
  }).then((result) => result.data);
}

export function restoreProperty(databaseId: string, propertyId: string) {
  return apiRequest(`${base(databaseId)}/properties/${encodeURIComponent(propertyId)}/restore`, {
    method: "POST",
    schema: propertyResponse,
  }).then((result) => result.data);
}

export function createOption(
  databaseId: string,
  propertyId: string,
  input: { label: string; color: OptionColor },
) {
  return apiRequest(`${base(databaseId)}/properties/${encodeURIComponent(propertyId)}/options`, {
    method: "POST",
    body: input,
    schema: successEnvelopeSchema(databaseOptionSchema),
  }).then((result) => result.data);
}

export function updateOption(
  databaseId: string,
  propertyId: string,
  optionId: string,
  input: { expectedRevision: number; label?: string; color?: OptionColor; position?: number },
  remove = false,
) {
  return apiRequest(
    `${base(databaseId)}/properties/${encodeURIComponent(propertyId)}/options/${encodeURIComponent(optionId)}`,
    {
      method: remove ? "DELETE" : "PATCH",
      body: input,
      schema: successEnvelopeSchema(
        z.object({ property: databasePropertySchema, option: databaseOptionSchema }),
      ),
    },
  ).then((result) => result.data);
}

const viewResponse = successEnvelopeSchema(databaseViewSchema);

export function createView(databaseId: string, input: { name: string; config: ViewConfig }) {
  return apiRequest(`${base(databaseId)}/views`, {
    method: "POST",
    body: input,
    schema: viewResponse,
  }).then((result) => result.data);
}

export function updateView(
  databaseId: string,
  viewId: string,
  input: { expectedRevision: number; name?: string; config?: ViewConfig },
) {
  return apiRequest(`${base(databaseId)}/views/${encodeURIComponent(viewId)}`, {
    method: "PATCH",
    body: input,
    schema: viewResponse,
  }).then((result) => result.data);
}

export function deleteView(databaseId: string, viewId: string, expectedRevision: number) {
  return apiRequest(`${base(databaseId)}/views/${encodeURIComponent(viewId)}`, {
    method: "DELETE",
    body: { expectedRevision },
    schema: successEnvelopeSchema(z.object({ id: z.string() })),
  });
}

/** Downloads every matching row (not just loaded rows) as CSV, computed on the server. */
export async function exportCsv(
  databaseId: string,
  input: RowQuery & { propertyIds: string[] },
  filename: string,
) {
  if (mocksEnabled) throw new Error("CSV export is unavailable in mock mode.");
  const response = await fetch(`${base(databaseId)}/export`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw await parseApiError(response);
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename.replace(/[\\/:*?"<>|]+/g, "").trim() || "database"}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}
