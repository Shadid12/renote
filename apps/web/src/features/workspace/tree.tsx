import type { PageSummary } from "@renote/contracts";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileText, Layers, Star } from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import { queryKeys } from "../../lib/api/query-client";
import { fetchTree } from "./api";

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
    <ul className="space-y-0.5" aria-label="Private pages">
      {root.data?.map((page) => (
        <TreeNode
          key={page.id}
          page={page}
          expanded={expanded}
          onToggle={toggle}
          depth={0}
          onNavigate={onNavigate}
        />
      ))}
    </ul>
  );
}

function TreeNode({
  page,
  expanded,
  onToggle,
  depth,
  onNavigate,
}: {
  page: PageSummary;
  expanded: string[];
  onToggle: (id: string) => void;
  depth: number;
  onNavigate?: () => void;
}) {
  const open = expanded.includes(page.id);
  const children = useQuery({
    queryKey: queryKeys.tree(page.id),
    queryFn: ({ signal }) => fetchTree(page.id, signal),
    enabled: open && page.hasChildren,
  });
  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: depth * 12 }}>
        {page.hasChildren ? (
          <button
            type="button"
            className="rounded p-1"
            aria-expanded={open}
            aria-label={`${open ? "Collapse" : "Expand"} ${page.title}`}
            onClick={() => onToggle(page.id)}
          >
            <ChevronRight className={`size-3.5 ${open ? "rotate-90" : ""}`} />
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
          {page.favorite ? <Star className="ml-auto size-3" aria-label="Favorite" /> : null}
        </NavLink>
      </div>
      {open && children.data ? (
        <ul>
          {children.data.map((child) => (
            <TreeNode
              key={child.id}
              page={child}
              expanded={expanded}
              onToggle={onToggle}
              depth={depth + 1}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
