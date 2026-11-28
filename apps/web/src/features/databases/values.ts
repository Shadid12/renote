import {
  operatorsByType,
  type DatabaseOption,
  type DatabaseProperty,
  type DatabaseRow,
  type EditablePropertyType,
  type FilterOperator,
  type PropertyType,
} from "@renote/contracts";

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  title: "Title",
  text: "Text",
  number: "Number",
  checkbox: "Checkbox",
  date: "Date",
  select: "Select",
  multi_select: "Multi-select",
  status: "Status",
  url: "URL",
  email: "Email",
  created_time: "Created time",
  updated_time: "Last edited time",
};

export const EDITABLE_TYPES: EditablePropertyType[] = [
  "text",
  "number",
  "checkbox",
  "date",
  "select",
  "multi_select",
  "status",
  "url",
  "email",
];

export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  eq: "is",
  ne: "is not",
  contains: "contains",
  empty: "is empty",
  not_empty: "is not empty",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  before: "is before",
  after: "is after",
  includes: "includes",
};

export const OPTION_COLORS = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
] as const;

export const SYSTEM_TYPES: PropertyType[] = ["title", "created_time", "updated_time"];
export const OPTION_TYPES: PropertyType[] = ["select", "multi_select", "status"];

export function isSystem(property: Pick<DatabaseProperty, "type">) {
  return SYSTEM_TYPES.includes(property.type);
}

export function operatorsFor(type: PropertyType) {
  return operatorsByType[type];
}

export function operatorNeedsValue(operator: FilterOperator) {
  return operator !== "empty" && operator !== "not_empty";
}

/** Value stored for a property, falling back to the type's unset value. */
export function cellValue(row: DatabaseRow, property: DatabaseProperty): unknown {
  if (property.type === "title") return row.title;
  if (property.type === "created_time") return row.createdAt;
  if (property.type === "updated_time") return row.updatedAt;
  const value = row.cells[property.id]?.value;
  if (property.type === "checkbox") return value === true;
  return value ?? null;
}

export function cellRevision(row: DatabaseRow, propertyId: string) {
  return row.cells[propertyId]?.revision ?? 0;
}

/** Formats a date-only value without converting it through the local timezone. */
export function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatTimestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatNumber(value: number) {
  return Number.isInteger(value)
    ? value.toLocaleString()
    : value.toLocaleString(undefined, { maximumFractionDigits: 10 });
}

/** Plain-text rendering used for accessible labels and the conflict notice. */
export function displayValue(
  property: DatabaseProperty,
  value: unknown,
  options: DatabaseOption[],
): string {
  if (value === null || value === undefined || value === "") return "Empty";
  switch (property.type) {
    case "checkbox":
      return value ? "Checked" : "Unchecked";
    case "number":
      return typeof value === "number" ? formatNumber(value) : String(value);
    case "date":
      return typeof value === "string" ? formatDate(value) : String(value);
    case "created_time":
    case "updated_time":
      return typeof value === "string" ? formatTimestamp(value) : String(value);
    case "select":
    case "status":
      return optionLabel(options, String(value));
    case "multi_select":
      return Array.isArray(value) && value.length
        ? value.map((id) => optionLabel(options, String(id))).join(", ")
        : "Empty";
    default:
      return String(value);
  }
}

export function optionLabel(options: DatabaseOption[], id: string) {
  const option = options.find((item) => item.id === id);
  if (!option) return "Unknown option";
  return option.deletedAt ? `${option.label} (deleted)` : option.label;
}

export type ParseResult = { ok: true; value: unknown } | { ok: false; message: string };

/** Converts editor text into the API value; blank means "no value", never zero. */
export function parseInput(type: PropertyType, raw: string): ParseResult {
  const text = raw.trim();
  if (type === "number") {
    if (!text) return { ok: true, value: null };
    const value = Number(text.replace(/,/g, ""));
    return Number.isFinite(value) ? { ok: true, value } : { ok: false, message: "Enter a number." };
  }
  if (type === "date") {
    if (!text) return { ok: true, value: null };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return { ok: false, message: "Use YYYY-MM-DD." };
    const parsed = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text
      ? { ok: true, value: text }
      : { ok: false, message: "That date does not exist." };
  }
  if (type === "url") {
    if (!text) return { ok: true, value: null };
    try {
      const url = new URL(/^[a-z][\w+.-]*:/i.test(text) ? text : `https://${text}`);
      return url.protocol === "http:" || url.protocol === "https:"
        ? { ok: true, value: url.href }
        : { ok: false, message: "Use an http or https link." };
    } catch {
      return { ok: false, message: "Enter a valid link." };
    }
  }
  if (type === "email") {
    if (!text) return { ok: true, value: null };
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)
      ? { ok: true, value: text }
      : { ok: false, message: "Enter a valid email." };
  }
  return { ok: true, value: raw === "" ? null : raw };
}

/** Text shown in an inline editor for the current value. */
export function editText(type: PropertyType, value: unknown) {
  if (value === null || value === undefined) return "";
  if (type === "number" && typeof value === "number") return String(value);
  return String(value);
}

export function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

export function sortedOptions(
  options: DatabaseOption[],
  propertyId: string,
  includeDeleted = false,
) {
  return options
    .filter((option) => option.propertyId === propertyId && (includeDeleted || !option.deletedAt))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
