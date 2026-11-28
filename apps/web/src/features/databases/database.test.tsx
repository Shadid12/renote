import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@renote/ui";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import { DatabaseCell } from "./database-cell";
import { DatabaseProvider, useSavedViewConfig } from "./use-database";
import { updateCell, updateView } from "./api";
import { database, property, row } from "./fixtures.test-helpers";

vi.mock("./api", () => ({ updateCell: vi.fn(), updateView: vi.fn(), createOption: vi.fn() }));
vi.mock("../workspace/api", () => ({ updatePage: vi.fn() }));

function setup(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const schema = database();
  client.setQueryData(queryKeys.database(schema.page.id), schema);
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <ToastProvider>
          <DatabaseProvider schema={schema} canEdit={canEdit}>
            {children}
          </DatabaseProvider>
        </ToastProvider>
      </QueryClientProvider>
    );
  }
  return { client, schema, wrapper };
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("typed cells", () => {
  it("saves a number with the revision captured when editing starts", async () => {
    vi.mocked(updateCell).mockResolvedValue({ value: 42, revision: 2 });
    const { wrapper } = setup();
    const ui = render(<DatabaseCell row={row} property={property} />, { wrapper });
    fireEvent.click(screen.getByRole("button", { name: "Pages: 10" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Pages" }), { target: { value: "42" } });
    ui.rerender(
      <DatabaseCell
        row={{ ...row, cells: { prop_number: { value: 99, revision: 8 } } }}
        property={property}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Pages" })).toHaveValue("42");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Pages" }), { key: "Enter" });
    await waitFor(() =>
      expect(updateCell).toHaveBeenCalledWith("page_tracker", row.id, property.id, 42, 1),
    );
  });
  it("retains invalid drafts without making a request and supports Escape", () => {
    const { wrapper } = setup();
    render(<DatabaseCell row={row} property={property} />, { wrapper });
    fireEvent.click(screen.getByRole("button", { name: "Pages: 10" }));
    const input = screen.getByRole("textbox", { name: "Pages" });
    fireEvent.change(input, { target: { value: "not a number" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a number");
    expect(updateCell).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
  it("preserves a draft after a network failure", async () => {
    vi.mocked(updateCell).mockRejectedValue(new Error("offline"));
    const { wrapper } = setup();
    render(<DatabaseCell row={row} property={property} />, { wrapper });
    fireEvent.click(screen.getByRole("button", { name: "Pages: 10" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "42" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() =>
      expect(screen.getByRole("textbox")).toHaveAttribute("aria-invalid", "true"),
    );
    expect(screen.getByRole("textbox")).toHaveValue("42");
  });
  it("never offers editing to a viewer", () => {
    const { wrapper } = setup(false);
    render(<DatabaseCell row={row} property={property} />, { wrapper });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
  });
  it("shows both values on a same-cell conflict and retries only on explicit Keep mine", async () => {
    vi.mocked(updateCell)
      .mockRejectedValueOnce(
        new ApiError({
          code: "CONFLICT",
          message: "Changed",
          status: 409,
          requestId: "test",
          details: { error: { details: { latest: { value: 99, revision: 8 } } } },
        }),
      )
      .mockResolvedValueOnce({ value: 42, revision: 9 });
    const { wrapper } = setup();
    render(<DatabaseCell row={row} property={property} />, { wrapper });
    fireEvent.click(screen.getByRole("button", { name: "Pages: 10" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "42" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await screen.findByRole("dialog", { name: "This value changed elsewhere" });
    expect(updateCell).toHaveBeenCalledTimes(1);
    expect(screen.getByText("99")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    await waitFor(() =>
      expect(updateCell).toHaveBeenLastCalledWith("page_tracker", row.id, property.id, 42, 8),
    );
  });
});

describe("saved views", () => {
  it("keeps the base revision through polling and pauses until an explicit conflict choice", async () => {
    vi.useFakeTimers();
    const { wrapper, schema, client } = setup();
    vi.mocked(updateView)
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          code: "CONFLICT",
          message: "View changed",
          requestId: "test",
          details: { error: { details: { latest: { ...schema.views[0]!, revision: 4 } } } },
        }),
      )
      .mockResolvedValueOnce({ ...schema.views[0]!, revision: 5 });
    const hook = renderHook(() => useSavedViewConfig(schema.page.id, schema.views[0], true), {
      wrapper,
    });
    act(() =>
      hook.result.current.setConfig({ filters: [{ propertyId: property.id, operator: "empty" }] }),
    );
    // A background refresh must not upgrade the revision under a dirty local draft.
    act(() =>
      client.setQueryData(queryKeys.database(schema.page.id), {
        ...schema,
        views: [{ ...schema.views[0]!, revision: 4 }],
      }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(updateView).toHaveBeenLastCalledWith(schema.page.id, "view_1", {
      expectedRevision: 1,
      config: { filters: [{ propertyId: property.id, operator: "empty" }] },
    });
    expect(hook.result.current.conflict).toBe(true);
    act(() =>
      hook.result.current.setConfig({
        filters: [{ propertyId: property.id, operator: "not_empty" }],
      }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(updateView).toHaveBeenCalledTimes(1);
    await act(async () => hook.result.current.keepMine());
    expect(updateView).toHaveBeenLastCalledWith(schema.page.id, "view_1", {
      expectedRevision: 4,
      config: { filters: [{ propertyId: property.id, operator: "not_empty" }] },
    });
    expect(hook.result.current.dirty).toBe(false);
  });
  it("debounces edits and serializes a newer draft behind an in-flight save", async () => {
    vi.useFakeTimers();
    const { wrapper, schema } = setup();
    let finish!: (value: (typeof schema.views)[number]) => void;
    vi.mocked(updateView)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ...schema.views[0]!,
        revision: 3,
        config: { sorts: [{ propertyId: property.id, direction: "desc" }] },
      });
    const hook = renderHook(() => useSavedViewConfig(schema.page.id, schema.views[0], true), {
      wrapper,
    });
    act(() =>
      hook.result.current.setConfig({ sorts: [{ propertyId: property.id, direction: "asc" }] }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(updateView).toHaveBeenCalledTimes(1);
    act(() =>
      hook.result.current.setConfig({ sorts: [{ propertyId: property.id, direction: "desc" }] }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(updateView).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish({ ...schema.views[0]!, revision: 2 });
    });
    expect(updateView).toHaveBeenLastCalledWith(schema.page.id, "view_1", {
      expectedRevision: 2,
      config: { sorts: [{ propertyId: property.id, direction: "desc" }] },
    });
    expect(hook.result.current.dirty).toBe(false);
  });
  it("keeps a viewer's changes local", async () => {
    vi.useFakeTimers();
    const { wrapper, schema } = setup(false);
    const hook = renderHook(() => useSavedViewConfig(schema.page.id, schema.views[0], false), {
      wrapper,
    });
    act(() =>
      hook.result.current.setConfig({ filters: [{ propertyId: property.id, operator: "empty" }] }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(hook.result.current.config.filters).toHaveLength(1);
    expect(updateView).not.toHaveBeenCalled();
  });
});
