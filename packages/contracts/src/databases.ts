import { z } from "zod";
import { pageDetailSchema } from "./pages";

export const editablePropertyTypeSchema = z.enum([
  "text",
  "number",
  "checkbox",
  "date",
  "select",
  "multi_select",
  "status",
  "url",
  "email",
]);
export type EditablePropertyType = z.infer<typeof editablePropertyTypeSchema>;

export const systemPropertyTypeSchema = z.enum(["title", "created_time", "updated_time"]);
export const propertyTypeSchema = z.union([editablePropertyTypeSchema, systemPropertyTypeSchema]);
export type PropertyType = z.infer<typeof propertyTypeSchema>;

export const optionColorSchema = z.enum([
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
]);
export type OptionColor = z.infer<typeof optionColorSchema>;

export const filterOperatorSchema = z.enum([
  "eq",
  "ne",
  "contains",
  "empty",
  "not_empty",
  "gt",
  "gte",
  "lt",
  "lte",
  "before",
  "after",
  "includes",
]);
export type FilterOperator = z.infer<typeof filterOperatorSchema>;

/** Operators each property type accepts. The server rejects any other combination. */
export const operatorsByType: Record<PropertyType, readonly FilterOperator[]> = {
  title: ["contains", "eq", "ne", "empty", "not_empty"],
  text: ["contains", "eq", "ne", "empty", "not_empty"],
  url: ["contains", "eq", "ne", "empty", "not_empty"],
  email: ["contains", "eq", "ne", "empty", "not_empty"],
  number: ["eq", "ne", "gt", "gte", "lt", "lte", "empty", "not_empty"],
  checkbox: ["eq", "ne"],
  date: ["eq", "before", "after", "empty", "not_empty"],
  select: ["eq", "ne", "empty", "not_empty"],
  status: ["eq", "ne", "empty", "not_empty"],
  multi_select: ["includes", "empty", "not_empty"],
  created_time: ["before", "after"],
  updated_time: ["before", "after"],
};

export const MAX_FILTERS = 10;
export const MAX_SORTS = 3;
export const MAX_PROPERTIES = 50;
export const MAX_VIEWS = 20;
export const MAX_QUERY_LIMIT = 100;

export const databaseFilterSchema = z
  .object({
    propertyId: z.string().min(1),
    operator: filterOperatorSchema,
    value: z.unknown().optional(),
  })
  .strict();
export type DatabaseFilter = z.infer<typeof databaseFilterSchema>;

export const databaseSortSchema = z
  .object({ propertyId: z.string().min(1), direction: z.enum(["asc", "desc"]) })
  .strict();
export type DatabaseSort = z.infer<typeof databaseSortSchema>;

export const viewColumnSchema = z
  .object({
    propertyId: z.string().min(1),
    width: z.number().min(50).max(2000).optional(),
    hidden: z.boolean().optional(),
  })
  .strict();
export type ViewColumn = z.infer<typeof viewColumnSchema>;

export const viewConfigSchema = z
  .object({
    filters: z.array(databaseFilterSchema).max(MAX_FILTERS).optional(),
    sorts: z.array(databaseSortSchema).max(MAX_SORTS).optional(),
    columns: z.array(viewColumnSchema).max(MAX_PROPERTIES).optional(),
  })
  .strict();
export type ViewConfig = z.infer<typeof viewConfigSchema>;

export const databaseQuerySchema = z.object({
  filters: z.array(databaseFilterSchema).max(MAX_FILTERS).default([]),
  sorts: z.array(databaseSortSchema).max(MAX_SORTS).default([]),
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(MAX_QUERY_LIMIT).default(50),
});
export type DatabaseQueryInput = z.input<typeof databaseQuerySchema>;

export const databasePropertySchema = z.object({
  id: z.string(),
  databaseId: z.string(),
  name: z.string(),
  type: propertyTypeSchema,
  position: z.number(),
  revision: z.number().int().nonnegative(),
  deletedAt: z.string().nullable(),
  /** Live rows holding a value; nonempty properties cannot change type. */
  valueCount: z.number().int().nonnegative(),
});
export type DatabaseProperty = z.infer<typeof databasePropertySchema>;

export const databaseOptionSchema = z.object({
  id: z.string(),
  propertyId: z.string(),
  label: z.string(),
  color: z.string(),
  position: z.number(),
  deletedAt: z.string().nullable(),
});
export type DatabaseOption = z.infer<typeof databaseOptionSchema>;

export const databaseViewSchema = z.object({
  id: z.string(),
  name: z.string(),
  config: viewConfigSchema,
  revision: z.number().int().nonnegative(),
  isDefault: z.boolean(),
});
export type DatabaseView = z.infer<typeof databaseViewSchema>;

export const databaseSchema = z.object({
  page: pageDetailSchema,
  properties: z.array(databasePropertySchema),
  options: z.array(databaseOptionSchema),
  views: z.array(databaseViewSchema),
});
export type Database = z.infer<typeof databaseSchema>;

export const cellSchema = z.object({ value: z.unknown(), revision: z.number().int().nonnegative() });
export type Cell = z.infer<typeof cellSchema>;

export const databaseRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  revision: z.number().int().nonnegative(),
  position: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  cells: z.record(z.string(), cellSchema),
});
export type DatabaseRow = z.infer<typeof databaseRowSchema>;

export const cellConflictSchema = z.object({
  latest: cellSchema,
  attempted: z.unknown(),
});
export type CellConflict = z.infer<typeof cellConflictSchema>;

export const deletedRowSchema = z.object({
  id: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  deletedAt: z.string(),
  purgeAt: z.string(),
});
export type DeletedRow = z.infer<typeof deletedRowSchema>;

export const databaseSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  icon: z.string().nullable(),
  views: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type DatabaseSummary = z.infer<typeof databaseSummarySchema>;
