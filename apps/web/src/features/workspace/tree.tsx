import type { PageDetail, PageSummary } from "@renote/contracts";
import { AlertDialog, useToast } from "@renote/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, FileText, Layers, Star, Trash2 } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { NavLink, useMatch, useNavigate } from "react-router-dom";
import { queryKeys } from "../../lib/api/query-client";
import { fetchTree, trashPage } from "./api";

const expandedKey = "renote.expanded";

function readExpanded(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(expandedKey) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function PageTree({ onNavigate }: { onNavigate?: () => void }) {
  const [expanded, setExpanded] = useState<string[]>(readExpanded);
  const [pageToTrash, setPageToTrash] = useState<PageSummary | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const activePage = useMatch("/app/pages/:pageId");
  const toast = useToast();
  const trash = useMutation({
    mutationFn: (page: PageSummary) => trashPage(page.id),
    onSuccess: async (_, page) => {
      const activeId = activePage?.params.pageId;
      const active = activeId
        ? queryClient.getQueryData<PageDetail>(queryKeys.page(activeId))
        : undefined;
      setPageToTrash(null);
      if (activeId === page.id || active?.breadcrumbs.some((item) => item.id === page.id)) {
        navigate("/app/trash");
        onNavigate?.();
      }
      toast.push("Page moved to trash.");
      await queryClient.invalidateQueries();
    },
    onError: () => toast.push("The page could not be moved to trash. Please try again."),
  });
  const root = useQuery({
    queryKey: queryKeys.tree(null),
    queryFn: ({ signal }) => fetchTree(null, signal),
  });

  function toggle(id: string) {
    setExpanded((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      localStorage.setItem(expandedKey, JSON.stringify(next));
      return next;
    });
  }

  if (root.isLoading) return <p className="px-2 text-sm text-ink-muted">Loading pages…</p>;
  if (root.isError) return <p className="px-2 text-sm text-danger">Pages could not be loaded.</p>;
  return (
    <>
      <ul className="space-y-0.5" aria-label="Private pages">
        {root.data?.map((page, index) => (
          <TreeNode
            key={page.id}
            index={index}
            page={page}
            expanded={expanded}
            onToggle={toggle}
            depth={0}
            onNavigate={onNavigate}
            onTrash={setPageToTrash}
          />
        ))}
      </ul>
      <AlertDialog
        open={Boolean(pageToTrash)}
        onOpenChange={(open) => {
          if (!open && !trash.isPending) setPageToTrash(null);
        }}
        title={`Move "${pageToTrash?.title || "Untitled"}" to trash?`}
        description="The page and its descendants stay recoverable for 30 days. Guests lose access immediately."
        confirmLabel="Move to trash"
        pending={trash.isPending}
        destructive
        onConfirm={() => {
          if (pageToTrash && !trash.isPending) trash.mutate(pageToTrash);
        }}
      />
    </>
  );
}

function TreeNode({
  index,
  page,
  expanded,
  onToggle,
  depth,
  onNavigate,
  onTrash,
}: {
  index: number;
  page: PageSummary;
  expanded: string[];
  onToggle: (id: string) => void;
  depth: number;
  onNavigate?: () => void;
  onTrash: (page: PageSummary) => void;
}) {
  const open = expanded.includes(page.id);
  const children = useQuery({
    queryKey: queryKeys.tree(page.id),
    queryFn: ({ signal }) => fetchTree(page.id, signal),
    enabled: open && page.hasChildren,
  });
  return (
    <li className="tree-node" style={{ "--i": index } as CSSProperties}>
      <div className="tree-row flex items-center" style={{ paddingLeft: depth * 12 }}>
        {page.hasChildren ? (
          <button
            type="button"
            className="tree-toggle rounded p-1"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${page.title}`}
            onClick={() => onToggle(page.id)}
          >
            <ChevronRight className={`tree-chevron size-3.5 ${open ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <span className="w-6" />
        )}
        <NavLink
          to={`/app/pages/${page.id}`}
          className={({ isActive }) =>
            `flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm ${isActive ? "bg-surface-muted" : "hover:bg-surface-muted"}`
          }
          onClick={onNavigate}
        >
          {page.kind === "database" ? (
            <Layers className="size-3.5 shrink-0" />
          ) : (
            <FileText className="size-3.5 shrink-0" />
          )}
          <span className="truncate">{page.title || "Untitled"}</span>
          {page.favorite ? (
            <Star className="tree-favorite ml-auto size-3" aria-label="Favorite" />
          ) : null}
        </NavLink>
        {page.capabilities.canTrash ? (
          <button
            type="button"
            className="tree-trash shrink-0 rounded-md p-1.5 text-ink-muted hover:bg-surface-muted hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            aria-label={`Delete ${page.title || "Untitled"}`}
            title="Move to trash"
            onClick={() => onTrash(page)}
          >
            <Trash2 className="size-3.5" />
          </button>
        ) : null}
      </div>
      {open && children.data ? (
        <ul className="tree-children">
          {children.data.map((child, childIndex) => (
            <TreeNode
              key={child.id}
              index={childIndex}
              page={child}
              expanded={expanded}
              onToggle={onToggle}
              depth={depth + 1}
              onNavigate={onNavigate}
              onTrash={onTrash}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
