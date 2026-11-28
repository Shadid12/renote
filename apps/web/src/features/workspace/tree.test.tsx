import type { PageSummary } from "@renote/contracts";
import { ToastProvider } from "@renote/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryKeys } from "../../lib/api/query-client";
import { createPage, fetchTree, trashPage } from "./api";
import { PageTree } from "./tree";

vi.mock("./api", () => ({ createPage: vi.fn(), fetchTree: vi.fn(), trashPage: vi.fn() }));

const page: PageSummary = {
  id: "private-note",
  workspaceId: "workspace",
  parentId: null,
  kind: "note",
  title: "Private note",
  icon: null,
  position: "a",
  depth: 1,
  hasChildren: false,
  favorite: false,
  lifecycle: "active",
  updatedAt: "2026-11-22T00:00:00.000Z",
  revision: 0,
  capabilities: {
    role: "owner",
    canRead: true,
    canEditContent: true,
    canCreateChild: true,
    canMove: true,
    canTrash: true,
    canRestore: false,
    canPurge: false,
    canShare: true,
    canDuplicate: true,
    canExport: true,
    canFavorite: true,
  },
};

function renderTree(path = "/app/recent", ancestor = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (ancestor) {
    client.setQueryData(queryKeys.page("child"), { breadcrumbs: [{ id: page.id }] });
  }
  const onNavigate = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <PageTree onNavigate={onNavigate} />
          <Routes>
            <Route path="/app/trash" element={<h1>Trash destination</h1>} />
            <Route path="/app/pages/new-child" element={<h1>New child destination</h1>} />
            <Route path="*" element={<h1>Current screen</h1>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { client, onNavigate };
}

describe("private page deletion", () => {
  beforeEach(() => {
    vi.mocked(fetchTree).mockReset().mockResolvedValue([page]);
    vi.mocked(trashPage).mockReset();
    vi.mocked(createPage).mockReset();
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("confirms before deleting, removes the page, and leaves unrelated screens open", async () => {
    vi.mocked(trashPage).mockImplementation(async () => {
      vi.mocked(fetchTree).mockResolvedValue([]);
      return {} as Awaited<ReturnType<typeof trashPage>>;
    });
    renderTree();
    fireEvent.click(await screen.findByRole("button", { name: "Delete Private note" }));
    expect(trashPage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    await waitFor(() => expect(trashPage).toHaveBeenCalledWith(page.id));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Private note" })).toBeNull());
    expect(screen.getByRole("heading", { name: "Current screen" })).toBeInTheDocument();
  });

  it("places the create button before trash and opens a newly created child note", async () => {
    const child = { ...page, id: "new-child", parentId: page.id, title: "Untitled" };
    vi.mocked(fetchTree).mockImplementation(async (parentId) =>
      parentId === page.id ? [child] : [{ ...page, hasChildren: true }],
    );
    vi.mocked(createPage).mockResolvedValue(child as Awaited<ReturnType<typeof createPage>>);
    const { onNavigate } = renderTree();
    const add = await screen.findByRole("button", { name: "Create child note in Private note" });
    const trash = screen.getByRole("button", { name: "Delete Private note" });
    expect(add.compareDocumentPosition(trash) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(add);
    await waitFor(() =>
      expect(createPage).toHaveBeenCalledWith(
        { parentId: page.id, kind: "note", title: "Untitled" },
        expect.any(String),
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "New child destination" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Untitled" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("renote.expanded") ?? "[]")).toContain(page.id);
    expect(onNavigate).toHaveBeenCalled();
  });

  it.each([
    { ...page, capabilities: { ...page.capabilities, canCreateChild: false } },
    { ...page, kind: "database" as const },
  ])("does not offer child note creation for unsupported parents", async (parent) => {
    vi.mocked(fetchTree).mockResolvedValue([parent]);
    renderTree();
    await screen.findByRole("link", { name: "Private note" });
    expect(
      screen.queryByRole("button", { name: "Create child note in Private note" }),
    ).not.toBeInTheDocument();
  });

  it("reports creation failure and reuses the request key on retry", async () => {
    vi.mocked(createPage).mockRejectedValue(new Error("Offline"));
    renderTree();
    fireEvent.click(
      await screen.findByRole("button", { name: "Create child note in Private note" }),
    );
    expect(
      await screen.findByText("The child note could not be created. Please try again."),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Create child note in Private note" });
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() => expect(createPage).toHaveBeenCalledTimes(2));
    expect(vi.mocked(createPage).mock.calls[0]?.[1]).toBe(vi.mocked(createPage).mock.calls[1]?.[1]);
    expect(screen.getByRole("heading", { name: "Current screen" })).toBeInTheDocument();
  });

  it("does not delete when confirmation is cancelled", async () => {
    renderTree();
    fireEvent.click(await screen.findByRole("button", { name: "Delete Private note" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(trashPage).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Private note" })).toBeInTheDocument();
  });

  it.each([
    ["/app/pages/private-note", false],
    ["/app/pages/child", true],
  ])(
    "navigates away when deleting the active page or its ancestor (%s)",
    async (path, ancestor) => {
      vi.mocked(trashPage).mockResolvedValue({} as Awaited<ReturnType<typeof trashPage>>);
      const { onNavigate } = renderTree(path, ancestor);
      fireEvent.click(await screen.findByRole("button", { name: "Delete Private note" }));
      fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
      expect(await screen.findByRole("heading", { name: "Trash destination" })).toBeInTheDocument();
      expect(onNavigate).toHaveBeenCalled();
    },
  );

  it("only offers deletion when the user can trash the page", async () => {
    vi.mocked(fetchTree).mockResolvedValue([
      { ...page, capabilities: { ...page.capabilities, canTrash: false } },
    ]);
    renderTree();
    await screen.findByRole("link", { name: "Private note" });
    expect(screen.queryByRole("button", { name: "Delete Private note" })).toBeNull();
  });

  it("keeps the page and shows an error if deletion fails", async () => {
    vi.mocked(trashPage).mockRejectedValue(new Error("Offline"));
    renderTree();
    fireEvent.click(await screen.findByRole("button", { name: "Delete Private note" }));
    fireEvent.click(screen.getByRole("button", { name: "Move to trash" }));
    expect(
      await screen.findByText("The page could not be moved to trash. Please try again."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("link", { name: "Private note" })).toBeInTheDocument();
  });
});
