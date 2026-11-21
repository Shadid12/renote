import { describe, expect, it } from "vitest";
import { mockFetch } from "./handler";
import { resetMock } from "./store";

describe("mock workspace visibility", () => {
  it("shows a viewer only the shared root and its descendants", async () => {
    resetMock("viewer");
    const tree = await mockFetch("/api/v1/tree").then((response) => response.json());
    expect(tree.data.map((page: { id: string }) => page.id)).toEqual(["page_research"]);
    const hidden = await mockFetch("/api/v1/pages/page_welcome");
    expect(hidden.status).toBe(404);
    const child = await mockFetch("/api/v1/tree?parentId=page_research").then((response) => response.json());
    expect(child.data.map((page: { id: string }) => page.id)).toEqual(["page_sources"]);
  });
});