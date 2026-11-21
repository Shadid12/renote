import type { PageDetail, PageSummary, TrashItem } from "@renote/contracts";
import { createState } from "./fixtures";
import type { MockState, Scenario } from "./types";

let state = createState("populated");

export function getMockState(): MockState {
  return state;
}

export function resetMock(scenario: Scenario = "populated") {
  state = createState(scenario);
}

export function toSummary(page: PageDetail): PageSummary {
  const { breadcrumbs: _breadcrumbs, fullWidth: _fullWidth, schemaVersion: _schema, documentGeneration: _gen, createdAt: _created, creatorId: _creator, duplicateStatus: _dup, ...summary } = page;
  return summary;
}

export function listChildren(parentId: string | null): PageSummary[] {
  const ids = state.children.get(parentId) ?? [];
  return ids
    .map((id) => state.pages.get(id))
    .filter((page): page is PageDetail => Boolean(page && page.lifecycle === "active"))
    .map(toSummary);
}

export function touchRecent(pageId: string) {
  state.recentIds = [pageId, ...state.recentIds.filter((id) => id !== pageId)].slice(0, 20);
}

export function trashPage(page: PageDetail): TrashItem {
  const ids = collect(page.id);
  const deletedAt = new Date().toISOString();
  const purgeAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  for (const id of ids) {
    const current = state.pages.get(id);
    if (!current) continue;
    current.lifecycle = "trashed";
    if (id === page.id) {
      state.trash.unshift({
        ...toSummary(current),
        deletedAt,
        purgeAt,
        originalParentId: page.parentId,
        originalParentLive: page.parentId ? state.pages.get(page.parentId)?.lifecycle === "active" : true,
        sharingResumes: page.id === "page_research",
      });
    }
  }
  const siblings = (state.children.get(page.parentId) ?? []).filter((id) => id !== page.id);
  state.children.set(page.parentId, siblings);
  return state.trash[0]!;
}

function collect(id: string): string[] {
  const nested = state.children.get(id) ?? [];
  return [id, ...nested.flatMap(collect)];
}

export function reorder(parentId: string | null, pageId: string, beforePageId: string | null) {
  const siblings = [...(state.children.get(parentId) ?? [])].filter((id) => id !== pageId);
  const index = beforePageId ? siblings.indexOf(beforePageId) : siblings.length;
  siblings.splice(index < 0 ? siblings.length : index, 0, pageId);
  state.children.set(parentId, siblings);
  siblings.forEach((id, position) => {
    const page = state.pages.get(id);
    if (page) page.position = `a${position}`;
  });
}
