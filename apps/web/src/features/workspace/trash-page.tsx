import { AlertDialog, Button, ErrorState, Skeleton } from "@renote/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { queryKeys } from "../../lib/api/query-client";
import { fetchTrash, purgePage, restorePage } from "./api";

export function TrashPage() {
  const query = useQuery({
    queryKey: queryKeys.trash(),
    queryFn: ({ signal }) => fetchTrash(signal),
  });
  const queryClient = useQueryClient();
  const [purgeId, setPurgeId] = useState<string | null>(null);
  return (
    <main className="collection-screen mx-auto max-w-3xl p-8">
      <p className="eyebrow">YOUR WORKSPACE / SET ASIDE</p>
      <h1 className="font-serif text-4xl">Trash</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Deleted pages stay here for 30 days. Restoring a shared page resumes its previous grants.
      </p>
      {query.isLoading ? <Skeleton className="mt-6 h-20" /> : null}
      {query.isError ? (
        <ErrorState message="Trash could not be loaded." onRetry={() => void query.refetch()} />
      ) : null}
      {query.data && !query.data.length ? (
        <p className="mt-6 text-ink-muted">Trash is empty.</p>
      ) : null}
      <ul className="mt-6 space-y-3">
        {query.data?.map((item, index) => (
          <li
            key={item.id}
            className="trash-item stagger-item rounded-xl border border-line p-4"
            style={{ "--i": index } as CSSProperties}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-medium">
                  {item.icon} {item.title}
                </h2>
                <p className="text-sm text-ink-muted">
                  Purges {new Date(item.purgeAt).toLocaleDateString()}
                </p>
                {item.sharingResumes ? (
                  <p className="text-sm text-warning">Restoring this page resumes sharing.</p>
                ) : null}
                {!item.originalParentLive ? (
                  <p className="text-sm">
                    Its original parent is gone, so it will return to the workspace root.
                  </p>
                ) : null}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() =>
                    void restorePage(item.id, item.originalParentLive ? undefined : null).then(() =>
                      queryClient.invalidateQueries(),
                    )
                  }
                >
                  Restore
                </Button>
                <Button type="button" variant="danger" onClick={() => setPurgeId(item.id)}>
                  Delete permanently
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <AlertDialog
        open={Boolean(purgeId)}
        onOpenChange={(open) => !open && setPurgeId(null)}
        title="Delete permanently?"
        description="This removes the trashed page for everyone. This cannot be undone from the app."
        confirmLabel="Delete permanently"
        destructive
        onConfirm={() => {
          if (!purgeId) return;
          void purgePage(purgeId).then(() => {
            setPurgeId(null);
            return queryClient.invalidateQueries({ queryKey: queryKeys.trash() });
          });
        }}
      />
    </main>
  );
}
