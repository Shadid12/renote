import type { DatabaseRow } from "@renote/contracts";
import { Dialog, ErrorState } from "@renote/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useState } from "react";
import "./databases.css";
import { queryKeys } from "../../lib/api/query-client";
import { fetchRow } from "./api";
import { DatabaseCell } from "./database-cell";
import { DatabaseProvider, POLL_MS, useDatabaseContext, useDatabaseSchema } from "./use-database";
import { DocumentEditor } from "../workspace/document-editor";

function PropertyList({ row }: { row: DatabaseRow }) {
  const { schema } = useDatabaseContext();
  return (
    <dl className="db-row-properties">
      {schema.properties
        .filter((property) => !property.deletedAt && property.type !== "title")
        .sort((a, b) => a.position - b.position)
        .map((property) => (
          <div key={property.id}>
            <dt>{property.name}</dt>
            <dd>
              <DatabaseCell row={row} property={property} />
            </dd>
          </div>
        ))}
    </dl>
  );
}

export function RowProperties({ databaseId, rowId }: { databaseId: string; rowId: string }) {
  const schema = useDatabaseSchema(databaseId);
  const row = useQuery({
    queryKey: queryKeys.databaseRow(databaseId, rowId),
    queryFn: ({ signal }) => fetchRow(databaseId, rowId, signal),
    refetchInterval: POLL_MS,
  });
  if (schema.isError || row.isError)
    return (
      <ErrorState
        message="Row properties are unavailable."
        onRetry={() => {
          void schema.refetch();
          void row.refetch();
        }}
      />
    );
  if (!schema.data || !row.data) return <p className="db-hint">Loading properties…</p>;
  return (
    <DatabaseProvider schema={schema.data} canEdit={schema.data.page.capabilities.canEditContent}>
      <Link className="db-hint" to={`/app/pages/${databaseId}`}>
        ← {schema.data.page.title || "Database"}
      </Link>
      <PropertyList row={row.data} />
    </DatabaseProvider>
  );
}

export function RowPanel({
  databaseId,
  rowId,
  onClose,
}: {
  databaseId: string;
  rowId: string;
  onClose: () => void;
}) {
  const { schema, canEdit, save } = useDatabaseContext();
  const row = useQuery({
    queryKey: queryKeys.databaseRow(databaseId, rowId),
    queryFn: ({ signal }) => fetchRow(databaseId, rowId, signal),
    refetchInterval: POLL_MS,
  });
  const titleProperty = schema.properties.find((property) => property.type === "title");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={row.data?.title || "Row"}
    >
      <div className="db-row-panel">
        <Link to={`/app/pages/${rowId}`}>Open as full page ↗</Link>
        {row.isError ? (
          <ErrorState message="This row is unavailable." onRetry={() => void row.refetch()} />
        ) : null}
        {row.data ? (
          <>
            <PropertyList row={row.data} />
            <PanelDocument
              key={rowId}
              row={row.data}
              canEdit={canEdit}
              onSaveTitle={(title) => {
                if (titleProperty && row.data) void save(row.data, titleProperty, title);
              }}
            />
          </>
        ) : !row.isError ? (
          <p>Loading row…</p>
        ) : null}
      </div>
    </Dialog>
  );
}

function PanelDocument({
  row,
  canEdit,
  onSaveTitle,
}: {
  row: DatabaseRow;
  canEdit: boolean;
  onSaveTitle: (title: string) => void;
}) {
  const [title, setTitle] = useState(row.title);
  return (
    <DocumentEditor
      pageId={row.id}
      title={title}
      editable={canEdit}
      onTitleChange={setTitle}
      onTitleBlur={() => {
        if (title !== row.title) onSaveTitle(title);
      }}
      titleStatus="Row title"
      actions={null}
    />
  );
}
