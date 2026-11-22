import type { PageDetail, PageSummary } from "@renote/contracts";
import {
  AlertDialog,
  Button,
  ConflictNotice,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ErrorState,
  Input,
  Skeleton,
} from "@renote/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import { useToast } from "@renote/ui";
import { ArrowUpRight, Check, FileText, Layers, LockKeyhole, MoreHorizontal } from "lucide-react";
import {
  createPage,
  duplicatePage,
  fetchPage,
  fetchRecent,
  fetchShared,
  fetchTree,
  movePage,
  movePreview,
  setFavorite,
  trashPage,
  updatePage,
} from "./api";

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
        <ErrorState
          title="Page unavailable"
          message="That page is not available to this account."
        />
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
    mutationFn: (nextTitle: string) =>
      updatePage(page.id, { expectedRevision: page.revision, title: nextTitle }),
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
      toast.push(
        result.page.duplicateStatus === "incomplete"
          ? "Copy created, but asset copying is incomplete. Retry uses the same operation."
          : "Note duplicated.",
      );
      await queryClient.invalidateQueries({ queryKey: ["tree"] });
      navigate(`/app/pages/${result.page.id}`);
    },
  });

  return (
    <main className="page-screen">
      <header className="page-toolbar">
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 text-sm text-ink-muted">
          <span className="breadcrumb-root">
            My pages <span aria-hidden>/</span>{" "}
          </span>
          {page.breadcrumbs.map((crumb) => (
            <span key={crumb.id}>
              <Link to={`/app/pages/${crumb.id}`}>{crumb.title}</Link>
              <span aria-hidden> / </span>
            </span>
          ))}
          <span className="text-ink">{page.title || "Untitled"}</span>
        </nav>
        <span className="save-status">
          <Check size={13} />
          {saveTitle.isPending
            ? "Saving title…"
            : title !== page.title
              ? "Unsaved title"
              : "Title saved"}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger className="page-menu-trigger" aria-label="Page">
            <MoreHorizontal size={19} />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {page.capabilities.canCreateChild && page.kind === "note" ? (
              <DropdownMenuItem
                onSelect={() => {
                  void createPage(
                    { parentId: page.id, kind: "note", title: "Untitled" },
                    crypto.randomUUID(),
                  ).then(async (created) => {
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
                  void movePreview(page.id, page.parentId)
                    .then((preview) =>
                      movePage(page.id, {
                        destinationParentId: page.parentId,
                        beforePageId: before.id,
                        previewToken: preview.previewToken,
                      }),
                    )
                    .then(() =>
                      queryClient.invalidateQueries({ queryKey: queryKeys.tree(page.parentId) }),
                    );
                }}
              >
                Move up
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canFavorite ? (
              <DropdownMenuItem
                onSelect={() =>
                  void setFavorite(page.id, !page.favorite).then(() =>
                    queryClient.invalidateQueries(),
                  )
                }
              >
                {page.favorite ? "Remove favorite" : "Favorite"}
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canDuplicate && page.kind === "note" ? (
              <DropdownMenuItem onSelect={() => duplicate.mutate()} disabled={duplicate.isPending}>
                Duplicate note
              </DropdownMenuItem>
            ) : null}
            {page.capabilities.canMove ? (
              <DropdownMenuItem onSelect={() => setMoveOpen(true)}>Move</DropdownMenuItem>
            ) : null}
            {page.capabilities.canTrash ? (
              <DropdownMenuItem onSelect={() => setTrashOpen(true)}>Move to trash</DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="page-canvas">
        <div className="page-overline">
          <span className="technical-label">
            {page.kind === "database" ? "COLLECTION" : "PERSONAL NOTEBOOK"} /{" "}
            {String(page.revision).padStart(3, "0")}
          </span>
          <span className="page-access">
            <LockKeyhole size={12} />
            {page.capabilities.role === "owner" ? "Your workspace" : "Shared with you"}
          </span>
        </div>
        <article className={`note-sheet ${page.fullWidth ? "note-sheet-wide" : ""}`}>
          {conflict ? (
            <ConflictNotice
              message={conflict}
              onKeep={() =>
                void queryClient
                  .invalidateQueries({ queryKey: queryKeys.page(page.id) })
                  .then(() => saveTitle.mutate(title))
              }
              onUseLatest={() => {
                setConflict(null);
                setTitle(page.title);
              }}
            />
          ) : null}
          <div className="note-sheet-heading">
            <div className="note-icon" aria-hidden>
              {page.kind === "database" ? <Layers size={27} /> : <FileText size={27} />}
            </div>
            <span className="technical-label">
              {page.kind === "database" ? "DATABASE" : "A LITTLE SPACE TO THINK"}
            </span>
          </div>
          <div className="note-title-row">
            <Input
              aria-label="Page title"
              className="note-title h-auto border-transparent bg-transparent font-serif text-4xl"
              value={title}
              autoFocus={page.title === "Untitled"}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={() => {
                if (title !== page.title) saveTitle.mutate(title);
              }}
              disabled={!page.capabilities.canEditContent}
            />
          </div>
          <div className="note-metadata">
            <span>
              {new Date(page.createdAt).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </span>
            <span>Revision {page.revision}</span>
          </div>
          <div className="editor-placeholder">
            <span className="technical-label">A WORKSPACE IN THE MAKING</span>
            <h2>
              {page.kind === "database"
                ? "A place to bring it all together."
                : "Every idea needs a starting point."}
            </h2>
            <p>
              {page.kind === "database"
                ? "Your collection is ready to name and organize. Rows and properties are coming soon."
                : "Make this page your own with a title. The writing editor is coming soon; your pages, favorites, and organization are ready to use."}
            </p>
            <div className="notebook-lines" aria-hidden>
              <span />
              <span />
              <span />
            </div>
          </div>
          {page.duplicateStatus === "incomplete" ? (
            <p className="mt-4 text-sm text-warning">
              Asset copying is incomplete. Retrying duplication will not create another copy.
            </p>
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
                      ? preview.changes
                          .map(
                            (change) =>
                              `${change.displayName}: ${change.before ?? "no access"} → ${change.after ?? "no access"}`,
                          )
                          .join(", ")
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
              <label className="block text-sm" htmlFor="destination">
                Destination parent ID, blank for workspace root
              </label>
              <Input
                id="destination"
                value={destination}
                onChange={(event) => {
                  setDestination(event.target.value);
                  setPreviewToken(null);
                }}
              />
              {previewText ? <p className="text-sm">{previewText}</p> : null}
              <Button type="submit" variant="primary">
                {previewToken ? "Confirm move" : "Preview access changes"}
              </Button>
            </form>
          ) : null}
        </article>
        <div className="page-footline">
          <span>ONE THOUGHT AT A TIME.</span>
          <span>RENOTE — YOUR PERSONAL SPACE</span>
        </div>
      </div>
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
    <main className="collection-screen mx-auto max-w-3xl p-8">
      <p className="eyebrow">YOUR WORKSPACE / {kind === "shared" ? "CONNECT" : "CONTINUE"}</p>
      <h1 className="font-serif text-4xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-muted">
        {kind === "shared"
          ? "Good ideas are even better together."
          : "Pick up where your thoughts left off."}
      </p>
      {query.isLoading ? <Skeleton className="mt-6 h-16" /> : null}
      {query.isError ? (
        <ErrorState message="This list could not be loaded." onRetry={() => void query.refetch()} />
      ) : null}
      {query.data && !query.data.length ? (
        <p className="mt-4 text-ink-muted">Nothing here yet.</p>
      ) : null}
      <ul className="mt-6 space-y-2">
        {query.data?.map((page: PageSummary) => (
          <li key={page.id}>
            <Link className="collection-item" to={`/app/pages/${page.id}`}>
              <span className="collection-icon">
                {page.kind === "database" ? <Layers size={20} /> : <FileText size={20} />}
              </span>
              <span className="min-w-0 flex-1 truncate">{page.title || "Untitled"}</span>
              <ArrowUpRight size={17} />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
