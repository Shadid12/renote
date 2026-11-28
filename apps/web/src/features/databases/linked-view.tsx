import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { Button, Dialog, ErrorState } from "@renote/ui";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { queryKeys } from "../../lib/api/query-client";
import { fetchDatabases } from "./api";
import { useDebounced } from "./use-database";

const LinkedTable = lazy(() =>
  import("./database-table").then((module) => ({ default: module.DatabaseTable })),
);

function LinkedViewNode({ node, extension }: NodeViewProps) {
  return (
    <NodeViewWrapper className="db-linked-block" contentEditable={false}>
      <Suspense fallback={<p className="db-hint">Loading linked view…</p>}>
        <LinkedTable
          databaseId={String(node.attrs.databaseId ?? "")}
          viewId={String(node.attrs.viewId ?? "")}
          linked
          readOnly={Boolean(extension.options.readOnly)}
        />
      </Suspense>
    </NodeViewWrapper>
  );
}

export const DocumentDatabaseView = Node.create<{ readOnly: boolean }>({
  name: "databaseView",
  group: "block",
  atom: true,
  draggable: true,
  addOptions() {
    return { readOnly: false };
  },
  addAttributes() {
    return {
      databaseId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-database-id"),
        rendered: false,
      },
      viewId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-view-id"),
        rendered: false,
      },
    };
  },
  parseHTML() {
    return [{ tag: "div[data-database-id][data-view-id]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-database-id": node.attrs.databaseId,
        "data-view-id": node.attrs.viewId,
      }),
      "Linked database view",
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(LinkedViewNode);
  },
});

export function LinkedViewPicker({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (databaseId: string, viewId: string) => void;
}) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const query = useQuery({
    queryKey: queryKeys.databases(q),
    queryFn: ({ signal }) => fetchDatabases(q, signal),
    enabled: open,
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Link a database view"
      description="The linked view uses the original rows. People need access to that database separately."
    >
      <div className="db-settings">
        <input
          className="db-input"
          aria-label="Find database"
          autoFocus
          placeholder="Find a database…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {query.isPending ? <p>Loading databases…</p> : null}
        {query.isError ? (
          <ErrorState
            message="Databases could not be loaded."
            onRetry={() => void query.refetch()}
          />
        ) : null}
        {query.data?.length === 0 ? <p>No available databases.</p> : null}
        <div className="db-picker-results">
          {query.data?.map((database) => (
            <section key={database.id}>
              <h3>{database.title || "Untitled database"}</h3>
              {database.views.map((view) => (
                <Button key={view.id} onClick={() => onSelect(database.id, view.id)}>
                  {view.name}
                </Button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
