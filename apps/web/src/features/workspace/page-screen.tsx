import type { PageDetail, PageSummary } from "@renote/contracts";
import { AlertDialog, Button, ConflictNotice, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, ErrorState, Input, Skeleton } from "@renote/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import { useToast } from "@renote/ui";
import { createPage, duplicatePage, fetchPage, fetchRecent, fetchShared, fetchTree, movePage, movePreview, setFavorite, trashPage, updatePage } from "./api";

export function PageRoute({ pageId }: { pageId?: string }) {
  const params = useParams();
  const id = pageId ?? params.pageId ?? "";
  const query = useQuery({
    queryKey: queryKeys.page(id),
    queryFn: ({ signal }) => fetchPage(id, signal),
    enabled: Boolean(id),
  });
  if (!id) return null;
  if (query.isLoading) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <Skeleton className="h-10 w-2/3" />
      </main>
    );
  }
  if (isApiError(query.error) && (query.error.status === 404 || query.error.status === 403)) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <ErrorState title="Page unavailable" message="That page is not available to this account." />
      </main>
    );
  }
  if (query.isError || !query.data) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <ErrorState message="The page could not be loaded." onRetry={() => void query.refetch()} />
      </main>
    );
  }
  return <PageScreen page={query.data} />;
}

function PageScreen({ page }: { page: PageDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [title, setTitle] = useState(page.title);
  const [editedRevision, setEditedRevision] = useState(page.revision);
  const [conflict, setConflict] = useState<string | null>(null);
  if (page.revision !== editedRevision && !conflict) {
    setEditedRevision(page.revision);
    setTitle(page.title);
  }
  const [moveOpen, setMoveOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const duplicateKey = `duplicate:${page.id}`;
  const siblings = useQuery({
    queryKey: queryKeys.tree(page.parentId),
    queryFn: ({ signal }) => fetchTree(page.parentId, signal),
  });

  useEffect(() => {
    const dirty = title !== page.title;
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [page.title, title]);

  const saveTitle = useMutation({
    mutationFn: (nextTitle: string) => updatePage(page.id, { expectedRevision: page.revision, title: nextTitle }),
    onSuccess: async (updated) => {
      setConflict(null);
      queryClient.setQueryData(queryKeys.page(page.id), updated);
      await queryClient.invalidateQueries({ queryKey: ["tree"] });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 409) {
        setConflict("Someone else renamed this page. Your typing is preserved.");
        return;
      }
      toast.push("The title could not be saved.");
    },
  });

  const duplicate = useMutation({
    mutationFn: () => duplicatePage(page.id, duplicateKey),
    onSuccess: async (result) => {
      toast.push(result.page.duplicateStatus === "incomplete" ? "Copy created, but asset copying is incomplete. Retry uses the same operation." : "Note duplicated.");
      await queryClient.invalidateQueries({ queryKey: ["tree"] });
      navigate(`/app/pages/${result.page.id}`);
    },
  });

  return (
    <main className={page.fullWidth ? "min-h-dvh" : "min-h-dvh"}>
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 text-sm text-ink-muted">
          {page.breadcrumbs.map((crumb) => (
            <span key={crumb.id}>
              <Link to={`/app/pages/${crumb.id}`}>{crumb.title}</Link>
              <span aria-hidden> / </span>
            </span>
          ))}
          <span className="text-ink">{page.title || "Untitled"}</span>
        </nav>
        <span className="text-xs text-ink-muted">{saveTitle.isPending ? "Saving title…" : "Title saved"}</span>
        <DropdownMenu>
          <DropdownMenuTrigger className="h-9 rounded-md border border-line px-3 text-sm">Page</DropdownMenuTrigger>
          <DropdownMenuContent>
            {page.capabilities.canCreateChild && page.kind === "note" ? (
              <DropdownMenuItem
                onSelect={() => {
                  void createPage({ parentId: page.id, kind: "note", title: "Untitled" }, crypto.randomUUID()).then(async (created) => {
                    await queryClient.invalidateQueries({ queryKey: queryKeys.tree(page.id) });
                    navigate(`/app/pages/${created.id}`);
                  });
                }}
              >
                New child note
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canMove ? (
              <DropdownMenuItem
                onSelect={() => {
                  const ordered = siblings.data ?? [];
                  const index = ordered.findIndex((item) => item.id === page.id);
                  const before = ordered[index - 1];
                  if (!before) return;
                  void movePreview(page.id, page.parentId).then((preview) =>
                    movePage(page.id, { destinationParentId: page.parentId, beforePageId: before.id, previewToken: preview.previewToken }),
                  ).then(() => queryClient.invalidateQueries({ queryKey: queryKeys.tree(page.parentId) }));
                }}
              >
                Move up
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canFavorite ? (
              <DropdownMenuItem onSelect={() => void setFavorite(page.id, !page.favorite).then(() => queryClient.invalidateQueries())}>
                {page.favorite ? "Remove favorite" : "Favorite"}
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canDuplicate && page.kind === "note" ? (
              <DropdownMenuItem onSelect={() => duplicate.mutate()} disabled={duplicate.isPending}>
                Duplicate note
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canMove ? <DropdownMenuItem onSelect={() => setMoveOpen(true)}>Move</DropdownMenuItem> : null}
            {page.capabilities.canTrash ? <DropdownMenuItem onSelect={() => setTrashOpen(true)}>Move to trash</DropdownMenuItem> : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <article className={`px-4 py-8 ${page.fullWidth ? "max-w-none" : "mx-auto max-w-[760px]"}`}>
        {conflict ? (
          <ConflictNotice
            message={conflict}
            onKeep={() => void queryClient.invalidateQueries({ queryKey: queryKeys.page(page.id) }).then(() => saveTitle.mutate(title))}
            onUseLatest={() => {
              setConflict(null);
              setTitle(page.title);
            }}
          />
        ) : null}
        <div className="mt-4 flex items-start gap-3">
          <span className="pt-2 text-3xl" aria-hidden>{page.icon}</span>
          <Input
            aria-label="Page title"
            className="h-auto border-transparent bg-transparent font-serif text-4xl"
            value={title}
            autoFocus={page.title === "Untitled"}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={() => {
              if (title !== page.title) saveTitle.mutate(title);
            }}
            disabled={!page.capabilities.canEditContent}
          />
        </div>
        <p className="mt-8 text-ink-muted">
          {page.kind === "database"
            ? "Database rows and properties arrive with the structured database tasks."
            : "The collaborative editor arrives in the next phase. This page already tracks title, access, and lifecycle."}
        </p>
        {page.duplicateStatus === "incomplete" ? (
          <p className="mt-4 text-sm text-warning">Asset copying is incomplete. Retrying duplication will not create another copy.</p>
        ) : null}
        {moveOpen ? (
          <form
            className="mt-6 space-y-3 rounded-xl border border-line p-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const parentId = destination.trim() ? destination.trim() : null;
              if (!previewToken) {
                const preview = await movePreview(page.id, parentId);
                setPreviewToken(preview.previewToken);
                setPreviewText(
                  preview.changes.length
                    ? preview.changes.map((change) => `${change.displayName}: ${change.before ?? "no access"} → ${change.after ?? "no access"}`).join(", ")
                    : "No inherited access changes.",
                );
                if (!preview.valid) toast.push(preview.reason ?? "Refresh this preview.");
                return;
              }
              try {
                await movePage(page.id, { destinationParentId: parentId, previewToken });
                setMoveOpen(false);
                setPreviewToken(null);
                await queryClient.invalidateQueries();
              } catch (error) {
                if (isApiError(error) && error.status === 409) {
                  setPreviewToken(null);
                  setPreviewText("That preview expired. Review the move again.");
                }
              }
            }}
          >
            <label className="block text-sm" htmlFor="destination">Destination parent ID, blank for workspace root</label>
            <Input id="destination" value={destination} onChange={(event) => { setDestination(event.target.value); setPreviewToken(null); }} />
            {previewText ? <p className="text-sm">{previewText}</p> : null}
            <Button type="submit" variant="primary">{previewToken ? "Confirm move" : "Preview access changes"}</Button>
          </form>
        ) : null}
      </article>
      <AlertDialog
        open={trashOpen}
        onOpenChange={setTrashOpen}
        title="Move this page to trash?"
        description="The page and its descendants stay recoverable for 30 days. Guests lose access immediately."
        confirmLabel="Move to trash"
        destructive
        onConfirm={() => {
          void trashPage(page.id).then(async () => {
            setTrashOpen(false);
            await queryClient.invalidateQueries();
            navigate("/app/trash");
          });
        }}
      />
    </main>
  );
}

export function CollectionPage({ kind }: { kind: "shared" | "recent" }) {
  const query = useQuery({
    queryKey: kind === "shared" ? queryKeys.shared() : queryKeys.recent(),
    queryFn: ({ signal }) => (kind === "shared" ? fetchShared(signal) : fetchRecent(signal)),
  });
  const title = kind === "shared" ? "Shared with me" : "Recent";
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="font-serif text-4xl">{title}</h1>
      {query.isLoading ? <Skeleton className="mt-6 h-16" /> : null}
      {query.isError ? <ErrorState message="This list could not be loaded." onRetry={() => void query.refetch()} /> : null}
      {query.data && !query.data.length ? <p className="mt-4 text-ink-muted">Nothing here yet.</p> : null}
      <ul className="mt-6 space-y-2">
        {query.data?.map((page: PageSummary) => (
          <li key={page.id}>
            <Link className="block rounded-lg border border-line px-3 py-2" to={`/app/pages/${page.id}`}>
              {page.icon} {page.title}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
