import type { PageSummary } from "@renote/contracts";
import { ToastProvider } from "@renote/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryKeys } from "../../lib/api/query-client";
import { fetchTree, trashPage } from "./api";
import { PageTree } from "./tree";

vi.mock("./api", () => ({ fetchTree: vi.fn(), trashPage: vi.fn() }));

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
  });
  afterEach(cleanup);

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
