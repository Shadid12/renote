import { describe, expect, it } from "vitest";
import { cellRevision, cellValue, displayValue, parseInput, sortedOptions } from "./values";
import { property, row } from "./fixtures.test-helpers";
import { orderedProperties } from "./view-controls";

describe("database values", () => {
  it("distinguishes blank, zero, false and an unset cell", () => {
    expect(parseInput("number", "")).toEqual({ ok: true, value: null });
    expect(parseInput("number", "0")).toEqual({ ok: true, value: 0 });
    expect(cellValue(row, { ...property, id: "unset", type: "checkbox" })).toBe(false);
    expect(cellRevision(row, "unset")).toBe(0);
    expect(cellValue(row, { ...property, type: "title" })).toBe("A book");
  });
  it.each(["Infinity", "NaN", "1e999", "twelve"])("rejects invalid number %s", (value) => {
    expect(parseInput("number", value).ok).toBe(false);
  });
  it("validates real calendar dates", () => {
    expect(parseInput("date", "2026-02-30").ok).toBe(false);
    expect(parseInput("date", "2024-02-29")).toEqual({ ok: true, value: "2024-02-29" });
  });
  it("normalizes safe links and rejects unsafe protocols and invalid email", () => {
    expect(parseInput("url", "example.com")).toEqual({ ok: true, value: "https://example.com/" });
    expect(parseInput("url", "javascript:alert(1)").ok).toBe(false);
    expect(parseInput("email", "not an email").ok).toBe(false);
  });
  it("keeps deleted option labels but excludes them from new selections", () => {
    const options = [
      {
        id: "old",
        propertyId: property.id,
        label: "Archived",
        color: "gray",
        position: 0,
        deletedAt: "2026-11-20",
      },
    ];
    expect(displayValue({ ...property, type: "select" }, "old", options)).toBe(
      "Archived (deleted)",
    );
    expect(sortedOptions(options, property.id)).toEqual([]);
    expect(sortedOptions(options, property.id, true)).toHaveLength(1);
  });
  it("preserves saved column order and appends newly created live properties", () => {
    const properties = [
      property,
      { ...property, id: "new", position: 2 },
      { ...property, id: "deleted", deletedAt: "yesterday" },
    ];
    expect(
      orderedProperties(properties, { columns: [{ propertyId: "new" }] }).map((item) => item.id),
    ).toEqual(["new", property.id]);
  });
});
