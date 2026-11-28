import type { Database, DatabaseProperty, DatabaseRow } from "@renote/contracts";
import { createState } from "../../lib/mocks/fixtures";

export const property: DatabaseProperty = {
  id: "prop_number",
  databaseId: "page_tracker",
  name: "Pages",
  type: "number",
  position: 1,
  revision: 0,
  deletedAt: null,
  valueCount: 0,
};
export const row: DatabaseRow = {
  id: "row_1",
  title: "A book",
  icon: null,
  revision: 2,
  position: 0,
  createdAt: "2026-11-20T12:00:00.000Z",
  updatedAt: "2026-11-20T12:00:00.000Z",
  cells: { prop_number: { value: 10, revision: 1 } },
};
export function database(): Database {
  return {
    page: createState().pages.get("page_tracker")!,
    properties: [
      { ...property, id: "prop_title", name: "Name", type: "title", position: 0 },
      property,
    ],
    options: [],
    views: [{ id: "view_1", name: "All books", revision: 1, config: {}, isDefault: true }],
  };
}
