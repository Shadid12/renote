import type { Database, DatabaseProperty, DatabaseRow, DatabaseView } from "@renote/contracts";
import { MAX_PROPERTIES, MAX_VIEWS } from "@renote/contracts";
import { Button, Dialog, ErrorState, useToast } from "@renote/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import {
  createRow,
  createView,
  deleteView,
  exportCsv,
  fetchDeletedRows,
  reorderRow,
  restoreRow,
  trashRow,
  updateView,
} from "./api";
import { DatabaseCell } from "./database-cell";
import { DeletedProperties, PropertySettings } from "./property-settings";
import {
  DatabaseProvider,
  POLL_MS,
  upsertView,
  useDatabaseContext,
  useDatabaseRows,
  useDatabaseSchema,
  useDebounced,
  useSavedViewConfig,
} from "./use-database";
import { orderedProperties, ViewControls } from "./view-controls";
import { RowPanel } from "./row-properties";
import "./databases.css";

/** Also used by linked views: access is always checked independently of the host document. */
export function DatabaseTable({
  databaseId,
  viewId,
  linked = false,
  readOnly = false,
}: {
  databaseId: string;
  viewId?: string;
  linked?: boolean;
  readOnly?: boolean;
}) {
  const query = useDatabaseSchema(databaseId);
  if (query.isPending)
    return (
      <p className="db-hint" role="status">
        Loading database…
      </p>
    );
  if (query.isError || !query.data)
    return (
      <ErrorState
        message="This database is unavailable to this account."
        onRetry={() => void query.refetch()}
      />
    );
  return (
    <DatabaseProvider
      schema={query.data}
      canEdit={!readOnly && query.data.page.capabilities.canEditContent}
    >
      <LoadedTable schema={query.data} initialViewId={viewId} linked={linked} />
    </DatabaseProvider>
  );
}

function LoadedTable({
  schema,
  initialViewId,
  linked,
}: {
  schema: Database;
  initialViewId?: string;
  linked: boolean;
}) {
  const [selected, setSelected] = useState(
    initialViewId ?? schema.views.find((view) => view.isDefault)?.id ?? schema.views[0]?.id,
  );
  // A linked view never silently switches to a different view if its saved target was deleted.
  const view =
    schema.views.find((item) => item.id === (linked ? initialViewId : selected)) ??
    (!linked ? schema.views[0] : undefined);
  if (!view) return <p className="db-hint">This saved view is unavailable.</p>;
  return <TableView key={view.id} view={view} linked={linked} onSelect={setSelected} />;
}

function TableView({
  view,
  linked,
  onSelect,
}: {
  view: DatabaseView;
  linked: boolean;
  onSelect: (id: string) => void;
}) {
  const { databaseId, schema, canEdit } = useDatabaseContext();
  const client = useQueryClient();
  const toast = useToast();
  const saved = useSavedViewConfig(databaseId, view, canEdit);
  const config = saved.config;
  const rowQuery = useDebounced({ filters: config.filters ?? [], sorts: config.sorts ?? [] });
  const query = useDatabaseRows(databaseId, rowQuery);
  const rows = useMemo(() => query.data?.pages.flatMap((page) => page.rows) ?? [], [query.data]);
  const properties = orderedProperties(schema.properties, config).filter(
    (property) =>
      property.type === "title" ||
      !config.columns?.find((column) => column.propertyId === property.id)?.hidden,
  );
  const [settings, setSettings] = useState<DatabaseProperty | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const createKey = useRef<string | null>(null);
  const [panel, setPanel] = useState<string | null>(null);
  const [deletedOpen, setDeletedOpen] = useState(false);
  const [viewDialog, setViewDialog] = useState<"new" | "rename" | "delete" | null>(null);
  const [viewName, setViewName] = useState("");
  const scroll = useRef<HTMLDivElement>(null);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.push(isApiError(error) ? error.message : "That change could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function refreshRows() {
    await Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.databaseRows(databaseId) }),
      client.invalidateQueries({ queryKey: queryKeys.deletedRows(databaseId) }),
    ]);
  }
  const columns: ColumnDef<DatabaseRow>[] = properties.map((property) => ({
    id: property.id,
    size:
      config.columns?.find((column) => column.propertyId === property.id)?.width ??
      (property.type === "title" ? 260 : 180),
    header: () => (
      <button
        className="db-column-header"
        disabled={!canEdit}
        onClick={() => setSettings(property)}
        title={`${property.name} settings`}
      >
        {property.name}
      </button>
    ),
  }));
  columns.push({
    id: "actions",
    size: canEdit ? 120 : 60,
    header: "",
    cell: ({ row }) => (
      <div className="db-row-actions">
        <Link
          to={`/app/pages/${row.original.id}`}
          aria-label={`Open ${row.original.title || "Untitled"} as page`}
        >
          ↗
        </Link>
        {canEdit ? (
          <>
            <button
              type="button"
              aria-label={`Move ${row.original.title || "Untitled"} up`}
              disabled={
                busy || row.index === 0 || Boolean(rowQuery.sorts.length) || query.isPlaceholderData
              }
              onClick={() =>
                void run(async () => {
                  await reorderRow(databaseId, row.original.id, rows[row.index - 1]!.id);
                  await refreshRows();
                })
              }
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`Trash ${row.original.title || "Untitled"}`}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await trashRow(databaseId, row.original.id);
                  await refreshRows();
                })
              }
            >
              ×
            </button>
          </>
        ) : null}
      </div>
    ),
  });
  // This project does not use React Compiler; TanStack owns the table's mutable instance.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.id,
    manualFiltering: true,
    manualSorting: true,
  });
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 44,
    overscan: 10,
    getItemKey: (index) => rows[index]!.id,
  });
  const items = virtual.getVirtualItems();

  return (
    <section
      className={`db-table${linked ? " db-linked" : ""}`}
      aria-label={schema.page.title || "Database"}
    >
      <div className="db-toolbar">
        {linked ? (
          <Link className="db-linked-title" to={`/app/pages/${databaseId}`}>
            {schema.page.title || "Untitled database"} / {view.name}
          </Link>
        ) : (
          <select
            className="db-input db-view-select"
            aria-label="Saved view"
            value={view.id}
            disabled={canEdit && saved.dirty}
            onChange={(event) => onSelect(event.target.value)}
          >
            {schema.views.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
        {canEdit ? (
          <>
            <Button
              disabled={busy || saved.dirty || schema.views.length >= MAX_VIEWS}
              onClick={() => {
                setViewName(`${view.name} copy`);
                setViewDialog("new");
              }}
            >
              + View
            </Button>
            <Button
              disabled={busy || saved.dirty}
              onClick={() => {
                setViewName(view.name);
                setViewDialog("rename");
              }}
            >
              Rename view
            </Button>
            {!view.isDefault ? (
              <Button disabled={busy || saved.dirty} onClick={() => setViewDialog("delete")}>
                Delete view
              </Button>
            ) : null}
          </>
        ) : (
          <span className="db-hint">Read only · view changes are local</span>
        )}
        <Button
          disabled={busy || query.isError || query.isPlaceholderData}
          onClick={() =>
            void run(() =>
              exportCsv(
                databaseId,
                { ...rowQuery, propertyIds: properties.map((property) => property.id) },
                schema.page.title,
              ),
            )
          }
        >
          Export CSV
        </Button>
        {canEdit ? (
          <Button
            disabled={
              schema.properties.filter((property) => !property.deletedAt).length >= MAX_PROPERTIES
            }
            onClick={() => setSettings("new")}
          >
            + Property
          </Button>
        ) : null}
      </div>
      {saved.dirty && canEdit ? (
        <p className="db-hint" role="status">
          {saved.failed ? (
            <>
              View not saved. <button onClick={() => void saved.retry()}>Retry</button>
            </>
          ) : saved.conflict ? (
            "View changed elsewhere. Choose a version to continue."
          ) : (
            "Saving view…"
          )}
        </p>
      ) : null}
      <ViewControls config={config} onChange={saved.setConfig} />
      {query.isError ? (
        <ErrorState
          message="Rows could not be loaded. Your edits are preserved."
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {query.isPending ? (
        <p className="db-hint" role="status">
          Loading rows…
        </p>
      ) : null}
      <div className="db-grid-scroll" ref={scroll} aria-busy={query.isFetching}>
        <div
          role="table"
          aria-label="Database rows"
          aria-rowcount={rows.length + 1}
          aria-colcount={columns.length}
          style={{ width: table.getTotalSize(), minWidth: "100%" }}
        >
          <div role="rowgroup" className="db-grid-head">
            {table.getHeaderGroups().map((group) => (
              <div role="row" className="db-grid-row" key={group.id}>
                {group.headers.map((header) => (
                  <div
                    role="columnheader"
                    className="db-grid-cell"
                    key={header.id}
                    style={{ width: header.getSize() }}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div role="rowgroup" style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {items.map((item) => {
              const row = table.getRowModel().rows[item.index]!;
              return (
                <div
                  role="row"
                  aria-rowindex={item.index + 2}
                  key={row.id}
                  className="db-grid-row"
                  style={{
                    position: "absolute",
                    top: 0,
                    transform: `translateY(${item.start}px)`,
                    height: item.size,
                  }}
                >
                  {row.getVisibleCells().map((cell) => {
                    const property = properties.find((item) => item.id === cell.column.id);
                    return (
                      <div
                        role="cell"
                        key={cell.id}
                        className="db-grid-cell"
                        style={{ width: cell.column.getSize() }}
                      >
                        {property ? (
                          <div className="db-cell-content">
                            <DatabaseCell row={row.original} property={property} />
                            {property.type === "title" ? (
                              <button
                                type="button"
                                className="db-open-row"
                                aria-label={`Open ${row.original.title || "Untitled"}`}
                                onClick={() => setPanel(row.original.id)}
                              >
                                ↗
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          flexRender(cell.column.columnDef.cell, cell.getContext())
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {!rows.length && !query.isPending && !query.isError ? (
        <p className="db-hint">
          {rowQuery.filters.length
            ? "No rows match these filters."
            : "No rows yet. Add your first row below."}
        </p>
      ) : null}
      {query.hasNextPage ? (
        <Button disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? "Loading…" : "Load more rows"}
        </Button>
      ) : null}
      {canEdit ? (
        <form
          className="db-new-row"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              createKey.current ??= crypto.randomUUID();
              const row = await createRow(databaseId, newTitle, createKey.current);
              createKey.current = null;
              setNewTitle("");
              client.setQueryData(queryKeys.databaseRow(databaseId, row.id), row);
              await refreshRows();
              if (rowQuery.filters.length)
                toast.push("Row created. It may be hidden by the current filters.");
            });
          }}
        >
          <input
            className="db-input"
            aria-label="New row title"
            maxLength={200}
            placeholder="New row…"
            value={newTitle}
            disabled={busy}
            onChange={(event) => setNewTitle(event.target.value)}
          />
          <Button type="submit" disabled={busy}>
            + Add row
          </Button>
          <Button type="button" onClick={() => setDeletedOpen(true)}>
            Deleted rows
          </Button>
        </form>
      ) : null}
      <DeletedProperties />
      {settings ? (
        <PropertySettings
          key={settings === "new" ? "new" : settings.id}
          property={
            settings === "new"
              ? undefined
              : schema.properties.find((property) => property.id === settings.id)
          }
          open
          onClose={() => setSettings(null)}
        />
      ) : null}
      <DeletedRows open={deletedOpen} onClose={() => setDeletedOpen(false)} />
      {panel ? (
        <RowPanel databaseId={databaseId} rowId={panel} onClose={() => setPanel(null)} />
      ) : null}
      <Dialog
        open={Boolean(viewDialog)}
        onOpenChange={(open) => {
          if (!open && !busy) setViewDialog(null);
        }}
        title={
          viewDialog === "delete"
            ? "Delete saved view?"
            : viewDialog === "new"
              ? "Create saved view"
              : "Rename saved view"
        }
      >
        <form
          className="db-settings"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              if (viewDialog === "delete") {
                await deleteView(databaseId, view.id, view.revision);
              } else {
                const updated =
                  viewDialog === "new"
                    ? await createView(databaseId, { name: viewName.trim(), config })
                    : await updateView(databaseId, view.id, {
                        name: viewName.trim(),
                        expectedRevision: view.revision,
                      });
                upsertView(client, databaseId, updated);
                if (!linked) onSelect(updated.id);
              }
              setViewDialog(null);
              await client.invalidateQueries({ queryKey: queryKeys.database(databaseId) });
            });
          }}
        >
          {viewDialog === "delete" ? (
            <p>
              This removes the view, not its rows. Linked blocks using it will become unavailable.
            </p>
          ) : (
            <label>
              View name
              <input
                className="db-input"
                autoFocus
                maxLength={80}
                required
                value={viewName}
                onChange={(event) => setViewName(event.target.value)}
              />
            </label>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={busy || (viewDialog !== "delete" && !viewName.trim())}
          >
            {busy ? "Saving…" : viewDialog === "delete" ? "Delete view" : "Save view"}
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={saved.conflict}
        onOpenChange={() => {}}
        title="This view changed elsewhere"
        description="Your local filters, sorts and columns are preserved. Choose which version to keep."
      >
        <div className="db-actions">
          <Button onClick={saved.useLatest}>Use latest</Button>
          <Button variant="primary" onClick={saved.keepMine}>
            Keep mine
          </Button>
        </div>
      </Dialog>
    </section>
  );
}

function DeletedRows({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { databaseId, canEdit } = useDatabaseContext();
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: queryKeys.deletedRows(databaseId),
    queryFn: ({ signal }) => fetchDeletedRows(databaseId, signal),
    enabled: open && canEdit,
    refetchInterval: POLL_MS,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Deleted rows"
      description="Rows remain recoverable for 30 days."
    >
      {query.isPending ? <p>Loading…</p> : null}
      {query.isError ? (
        <ErrorState
          message="Deleted rows could not be loaded."
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {query.data?.length === 0 ? <p>No deleted rows.</p> : null}
      {query.data?.map((row) => (
        <div className="db-deleted-row" key={row.id}>
          <span>
            {row.title || "Untitled"}
            <small>Recoverable until {new Date(row.purgeAt).toLocaleDateString()}</small>
          </span>
          <Button
            disabled={busy || !canEdit}
            onClick={async () => {
              setBusy(true);
              try {
                await restoreRow(databaseId, row.id);
                await Promise.all([
                  client.invalidateQueries({ queryKey: queryKeys.deletedRows(databaseId) }),
                  client.invalidateQueries({ queryKey: queryKeys.databaseRows(databaseId) }),
                ]);
              } catch (error) {
                toast.push(isApiError(error) ? error.message : "The row could not be restored.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Restore
          </Button>
        </div>
      ))}
    </Dialog>
  );
}
