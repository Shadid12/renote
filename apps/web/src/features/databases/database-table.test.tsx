import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@renote/ui";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseTable } from "./database-table";
import { createRow, fetchDatabase, fetchDeletedRows, queryRows, updateCell } from "./api";
import { database, row } from "./fixtures.test-helpers";

vi.mock("./api", () => ({
  fetchDatabase: vi.fn(),
  queryRows: vi.fn(),
  createRow: vi.fn(),
  fetchDeletedRows: vi.fn(),
  updateCell: vi.fn(),
}));
vi.mock("./row-properties", () => ({ RowPanel: () => null }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 44,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({
        index,
        key: index,
        size: 44,
        start: index * 44,
      })),
  }),
}));

function renderTable(props: { viewId?: string; linked?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ToastProvider>
          <DatabaseTable databaseId="page_tracker" {...props} />
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return client;
}
beforeEach(() => {
  vi.mocked(fetchDatabase).mockResolvedValue(database());
  vi.mocked(queryRows).mockResolvedValue({ rows: [row], nextCursor: null });
  vi.mocked(fetchDeletedRows).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("database table", () => {
  it("renders server rows and creates a new row with a stable request key", async () => {
    vi.mocked(createRow).mockResolvedValue({ ...row, id: "row_new", title: "New book" });
    renderTable();
    const table = await screen.findByRole("table", { name: "Database rows" });
    expect(await within(table).findByRole("button", { name: "Name: A book" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "New row title" }), {
      target: { value: "New book" },
    });
    fireEvent.click(screen.getByRole("button", { name: "+ Add row" }));
    await waitFor(() =>
      expect(createRow).toHaveBeenCalledWith("page_tracker", "New book", expect.any(String)),
    );
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "New row title" })).toHaveValue(""),
    );
  });
  it("does not remount a cell's draft on unrelated table updates", async () => {
    renderTable();
    fireEvent.click(await screen.findByRole("button", { name: "Pages: 10" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Pages" }), { target: { value: "123" } });
    fireEvent.change(screen.getByRole("textbox", { name: "New row title" }), {
      target: { value: "another draft" },
    });
    expect(screen.getByRole("textbox", { name: "Pages" })).toHaveValue("123");
    expect(updateCell).not.toHaveBeenCalled();
  });
  it("does not silently substitute another linked view when the target was removed", async () => {
    renderTable({ linked: true, viewId: "deleted_view" });
    expect(await screen.findByText("This saved view is unavailable.")).toBeInTheDocument();
    expect(queryRows).not.toHaveBeenCalled();
  });
  it("renders an inaccessible database as unavailable without exposing cached rows", async () => {
    vi.mocked(fetchDatabase).mockRejectedValue(new Error("not authorized"));
    renderTable();
    expect(
      await screen.findByText("This database is unavailable to this account."),
    ).toBeInTheDocument();
    expect(queryRows).not.toHaveBeenCalled();
  });
  it("hides write actions from viewers", async () => {
    const schema = database();
    schema.page.capabilities.canEditContent = false;
    vi.mocked(fetchDatabase).mockResolvedValue(schema);
    renderTable();
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "+ Property" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Add row" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trash A book" })).not.toBeInTheDocument();
  });
});
