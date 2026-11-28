import type {
  Database,
  DatabaseOption,
  DatabaseProperty,
  DatabaseRow,
  DatabaseView,
  PageDetail,
  ViewConfig,
} from "@renote/contracts";
import { Button, Dialog, useToast } from "@renote/ui";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import { updatePage } from "../workspace/api";
import {
  createOption,
  fetchDatabase,
  queryRows,
  updateCell,
  updateView,
  type RowQuery,
} from "./api";
import { cellRevision, cellValue, displayValue, sameValue } from "./values";

/** Leave room for request latency within the 5-second propagation target. Hidden tabs do not poll. */
export const POLL_MS = 3000;

export interface RowPage {
  rows: DatabaseRow[];
  nextCursor: string | null;
}

export function useDatabaseSchema(databaseId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.database(databaseId),
    queryFn: ({ signal }) => fetchDatabase(databaseId, signal),
    refetchInterval: POLL_MS,
    enabled: Boolean(databaseId) && enabled,
  });
}

export function useDatabaseRows(databaseId: string, query: RowQuery, enabled = true) {
  return useInfiniteQuery({
    queryKey: queryKeys.databaseRows(databaseId, query),
    queryFn: ({ pageParam, signal }) =>
      queryRows(databaseId, { ...query, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last: RowPage) => last.nextCursor ?? undefined,
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function patchRow(
  client: QueryClient,
  databaseId: string,
  rowId: string,
  update: (row: DatabaseRow) => DatabaseRow,
) {
  client.setQueriesData<InfiniteData<RowPage>>(
    { queryKey: queryKeys.databaseRows(databaseId) },
    (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              rows: page.rows.map((row) => (row.id === rowId ? update(row) : row)),
            })),
          }
        : data,
  );
  client.setQueryData<DatabaseRow>(queryKeys.databaseRow(databaseId, rowId), (row) =>
    row ? update(row) : row,
  );
}

export function patchSchema(
  client: QueryClient,
  databaseId: string,
  update: (schema: Database) => Database,
) {
  client.setQueryData<Database>(queryKeys.database(databaseId), (schema) =>
    schema ? update(schema) : schema,
  );
}

export function upsertProperty(
  client: QueryClient,
  databaseId: string,
  property: DatabaseProperty,
) {
  patchSchema(client, databaseId, (schema) => ({
    ...schema,
    properties: schema.properties.some((item) => item.id === property.id)
      ? schema.properties.map((item) => (item.id === property.id ? property : item))
      : [...schema.properties, property],
  }));
}

export function upsertOption(client: QueryClient, databaseId: string, option: DatabaseOption) {
  patchSchema(client, databaseId, (schema) => ({
    ...schema,
    options: schema.options.some((item) => item.id === option.id)
      ? schema.options.map((item) => (item.id === option.id ? option : item))
      : [...schema.options, option],
  }));
}

export function upsertView(client: QueryClient, databaseId: string, view: DatabaseView) {
  patchSchema(client, databaseId, (schema) => ({
    ...schema,
    views: schema.views.some((item) => item.id === view.id)
      ? schema.views.map((item) => (item.id === view.id ? view : item))
      : [...schema.views, view],
  }));
}

/** The server's conflict payload, nested inside the error envelope. */
export function conflictDetails<T>(error: unknown): T | null {
  if (!isApiError(error) || error.status !== 409) return null;
  const details = (error.details as { error?: { details?: unknown } } | undefined)?.error?.details;
  return (details ?? null) as T | null;
}

interface Conflict {
  row: DatabaseRow;
  property: DatabaseProperty;
  attempted: unknown;
  latest: { value: unknown; revision: number };
}

interface DatabaseContextValue {
  databaseId: string;
  schema: Database;
  canEdit: boolean;
  isSaving: (rowId: string, propertyId: string) => boolean;
  save: (row: DatabaseRow, property: DatabaseProperty, value: unknown) => Promise<boolean>;
  addOption: (property: DatabaseProperty, label: string) => Promise<DatabaseOption | null>;
}

const DatabaseContext = createContext<DatabaseContextValue | null>(null);

export function useDatabaseContext() {
  const context = useContext(DatabaseContext);
  if (!context) throw new Error("useDatabaseContext must be used within DatabaseProvider");
  return context;
}

/** Shares cell/title saving, same-cell conflict resolution, and option creation for one database. */
export function DatabaseProvider({
  schema,
  canEdit,
  children,
}: {
  schema: Database;
  canEdit: boolean;
  children: ReactNode;
}) {
  const databaseId = schema.page.id;
  const client = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const pendingKeys = useRef(new Set<string>());

  const mark = useCallback((key: string, on: boolean) => {
    setPending((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const write = useCallback(
    async (
      row: DatabaseRow,
      property: DatabaseProperty,
      value: unknown,
      expectedRevision: number,
    ): Promise<boolean> => {
      const key = `${row.id}:${property.id}`;
      if (pendingKeys.current.has(key)) return false;
      pendingKeys.current.add(key);
      mark(key, true);
      try {
        await Promise.all([
          client.cancelQueries({ queryKey: queryKeys.databaseRows(databaseId) }),
          client.cancelQueries({ queryKey: queryKeys.databaseRow(databaseId, row.id) }),
        ]);
        if (property.type === "title") {
          const title = typeof value === "string" ? value : "";
          patchRow(client, databaseId, row.id, (current) => ({ ...current, title }));
          const updated = await updatePage(row.id, { expectedRevision, title });
          patchRow(client, databaseId, row.id, (current) => ({
            ...current,
            title: updated.title,
            revision: updated.revision,
          }));
          client.setQueryData(queryKeys.page(row.id), updated);
        } else {
          const previous = row.cells[property.id];
          patchRow(client, databaseId, row.id, (current) => ({
            ...current,
            cells: {
              ...current.cells,
              [property.id]: { value, revision: previous?.revision ?? 0 },
            },
          }));
          const saved = await updateCell(databaseId, row.id, property.id, value, expectedRevision);
          patchRow(client, databaseId, row.id, (current) => ({
            ...current,
            updatedAt: new Date().toISOString(),
            cells: {
              ...current.cells,
              [property.id]: { value: saved.value, revision: saved.revision },
            },
          }));
        }
        return true;
      } catch (error) {
        if (property.type === "title") {
          const latest = conflictDetails<{ latest: PageDetail }>(error)?.latest;
          patchRow(client, databaseId, row.id, (current) => ({
            ...current,
            title: latest?.title ?? row.title,
            revision: latest?.revision ?? row.revision,
          }));
          if (latest) {
            client.setQueryData(queryKeys.page(row.id), latest);
            setConflict({
              row,
              property,
              attempted: value,
              latest: { value: latest.title, revision: latest.revision },
            });
            return true; // The conflict dialog now owns the attempted draft.
          }
        } else {
          const details = conflictDetails<{ latest: { value: unknown; revision: number } }>(error);
          const restored = details?.latest ?? row.cells[property.id];
          patchRow(client, databaseId, row.id, (current) => {
            const cells = { ...current.cells };
            if (restored) cells[property.id] = restored;
            else delete cells[property.id];
            return { ...current, cells };
          });
          if (details) {
            setConflict({ row, property, attempted: value, latest: details.latest });
            return true; // The conflict dialog now owns the attempted draft.
          }
        }
        toast.push(
          isApiError(error) && error.status === 422
            ? error.message
            : `“${property.name}” could not be saved. Try again.`,
        );
        return false;
      } finally {
        pendingKeys.current.delete(key);
        mark(key, false);
        void client.invalidateQueries({ queryKey: queryKeys.databaseRows(databaseId) });
        void client.invalidateQueries({ queryKey: queryKeys.databaseRow(databaseId, row.id) });
      }
    },
    [client, databaseId, mark, toast],
  );

  const save = useCallback(
    (row: DatabaseRow, property: DatabaseProperty, value: unknown) => {
      if (!canEdit || sameValue(cellValue(row, property), value)) return Promise.resolve(true);
      return write(
        row,
        property,
        value,
        property.type === "title" ? row.revision : cellRevision(row, property.id),
      );
    },
    [canEdit, write],
  );

  const addOption = useCallback(
    async (property: DatabaseProperty, label: string) => {
      if (!canEdit) return null;
      try {
        const option = await createOption(databaseId, property.id, { label, color: "gray" });
        upsertOption(client, databaseId, option);
        void client.invalidateQueries({ queryKey: queryKeys.database(databaseId) });
        return option;
      } catch (error) {
        toast.push(isApiError(error) ? error.message : "The option could not be created.");
        return null;
      }
    },
    [canEdit, client, databaseId, toast],
  );

  const value = useMemo<DatabaseContextValue>(
    () => ({
      databaseId,
      schema,
      canEdit,
      isSaving: (rowId, propertyId) => pending.has(`${rowId}:${propertyId}`),
      save,
      addOption,
    }),
    [addOption, canEdit, databaseId, pending, save, schema],
  );

  return (
    <DatabaseContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(conflict)}
        onOpenChange={(open) => {
          if (!open) setConflict(null);
        }}
        title="This value changed elsewhere"
        description={
          conflict
            ? `Someone else saved “${conflict.property.name}” for “${conflict.row.title || "Untitled"}” before your edit.`
            : undefined
        }
      >
        {conflict ? (
          <div className="space-y-4">
            <dl className="db-conflict">
              <dt>Latest saved</dt>
              <dd>{displayValue(conflict.property, conflict.latest.value, schema.options)}</dd>
              <dt>Your edit</dt>
              <dd>{displayValue(conflict.property, conflict.attempted, schema.options)}</dd>
            </dl>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={() => setConflict(null)}>
                Use latest
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  const current = conflict;
                  setConflict(null);
                  void write(
                    current.row,
                    current.property,
                    current.attempted,
                    current.latest.revision,
                  );
                }}
              >
                Keep mine
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </DatabaseContext.Provider>
  );
}

/**
 * Edits to a saved view are kept as a local draft, debounced, and saved one at a time against the
 * latest revision. A revision conflict keeps the draft until the user chooses which version to keep.
 */
export function useSavedViewConfig(
  databaseId: string,
  view: DatabaseView | undefined,
  persist: boolean,
) {
  const client = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<{
    viewId: string;
    config: ViewConfig;
    revision: number;
  } | null>(null);
  const [conflict, setConflict] = useState(false);
  const conflictRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const latestDraft = useRef<{ viewId: string; config: ViewConfig; revision: number } | null>(null);

  const flush = useCallback(async () => {
    if (!persist || !latestDraft.current || inFlight.current || conflictRef.current) return;
    inFlight.current = true;
    try {
      while (latestDraft.current && !conflictRef.current) {
        const current: { viewId: string; config: ViewConfig; revision: number } =
          latestDraft.current;
        const updated = await updateView(databaseId, current.viewId, {
          expectedRevision: current.revision,
          config: current.config,
        });
        upsertView(client, databaseId, updated);
        setFailed(false);
        if (latestDraft.current === current) {
          latestDraft.current = null;
          setDraft(null);
        } else if (latestDraft.current?.viewId === current.viewId) {
          latestDraft.current = { ...latestDraft.current, revision: updated.revision };
          setDraft(latestDraft.current);
        }
      }
    } catch (error) {
      const latest = conflictDetails<{ latest: DatabaseView }>(error)?.latest;
      if (latest) {
        upsertView(client, databaseId, latest);
        conflictRef.current = true;
        setConflict(true);
      } else {
        setFailed(true);
        toast.push(
          isApiError(error)
            ? error.message
            : "The view could not be saved. Your changes are kept here.",
        );
      }
    } finally {
      inFlight.current = false;
    }
  }, [client, databaseId, persist, toast]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const activeDraft = draft && view && draft.viewId === view.id ? draft.config : null;
  const config = activeDraft ?? view?.config ?? {};

  const setConfig = useCallback(
    (next: ViewConfig) => {
      if (!view) return;
      const nextDraft = {
        viewId: view.id,
        config: next,
        revision: latestDraft.current?.revision ?? view.revision,
      };
      latestDraft.current = nextDraft;
      setDraft(nextDraft);
      if (!persist) return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 500);
    },
    [flush, persist, view],
  );

  return {
    config,
    setConfig,
    dirty: Boolean(activeDraft),
    failed,
    retry: flush,
    conflict,
    keepMine: () => {
      const latest = client
        .getQueryData<Database>(queryKeys.database(databaseId))
        ?.views.find((item) => item.id === latestDraft.current?.viewId);
      if (latestDraft.current && latest)
        latestDraft.current = { ...latestDraft.current, revision: latest.revision };
      setConflict(false);
      conflictRef.current = false;
      void flush();
    },
    useLatest: () => {
      setConflict(false);
      conflictRef.current = false;
      latestDraft.current = null;
      setDraft(null);
    },
  };
}

export function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  const serialized = JSON.stringify(value);
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized, delay]);
  return debounced;
}
