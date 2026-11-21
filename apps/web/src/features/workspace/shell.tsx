import { Button, Drawer, ErrorState, Skeleton } from "@renote/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Menu, Plus, Search, Settings, Trash2 } from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { queryKeys } from "../../lib/api/query-client";
import { useSession } from "../../lib/session";
import { createPage, fetchFavorites, fetchRecent, fetchShared, fetchTree } from "./api";
import { PageTree } from "./tree";

export function WorkspaceShell() {
  const session = useSession();
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const favorites = useQuery({ queryKey: queryKeys.favorites(), queryFn: ({ signal }) => fetchFavorites(signal) });
  const shared = useQuery({ queryKey: queryKeys.shared(), queryFn: ({ signal }) => fetchShared(signal) });
  const recent = useQuery({ queryKey: queryKeys.recent(), queryFn: ({ signal }) => fetchRecent(signal) });

  if (session.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Skeleton className="h-8 w-40" />
      </div>
    );
  }

  async function create(kind: "note" | "database") {
    const page = await createPage({ parentId: null, kind, title: "Untitled" }, crypto.randomUUID());
    await queryClient.invalidateQueries({ queryKey: queryKeys.tree(null) });
    navigate(`/app/pages/${page.id}`);
  }

  const sidebar = (
    <div className="flex h-full flex-col gap-4">
      <div>
        <p className="px-2 text-xs tracking-wide text-ink-muted uppercase">Workspace</p>
        <p className="truncate px-2 font-medium">{session.me?.workspace?.name ?? "Personal workspace"}</p>
      </div>
      <div className="flex gap-2 px-2">
        <Button type="button" size="sm" variant="primary" onClick={() => void create("note")}>
          <Plus className="size-3.5" /> Note
        </Button>
        <Button type="button" size="sm" onClick={() => void create("database")}>
          Database
        </Button>
      </div>
      <button type="button" className="mx-2 flex h-9 items-center gap-2 rounded-md border border-line px-2 text-left text-sm text-ink-muted" onClick={() => navigate("/app") }>
        <Search className="size-3.5" /> Search arrives in a later release
      </button>
      <nav className="space-y-3 overflow-auto px-1 text-sm" aria-label="Workspace">
        <section>
          <h2 className="px-2 text-xs text-ink-muted">Favorites</h2>
          <PageLinks pages={favorites.data ?? []} empty="No favorites yet." onNavigate={() => setDrawer(false)} />
        </section>
        <section>
          <h2 className="px-2 text-xs text-ink-muted">Private</h2>
          <PageTree onNavigate={() => setDrawer(false)} />
        </section>
        <section>
          <h2 className="px-2 text-xs text-ink-muted">Shared with me</h2>
          <PageLinks pages={shared.data ?? []} empty="Nothing shared with you." onNavigate={() => setDrawer(false)} />
          <NavLink className="block px-2 py-1 text-ink-muted" to="/app/shared" onClick={() => setDrawer(false)}>
            View all
          </NavLink>
        </section>
        <section>
          <h2 className="px-2 text-xs text-ink-muted">Recent</h2>
          <PageLinks pages={(recent.data ?? []).slice(0, 5)} empty="No recent pages." onNavigate={() => setDrawer(false)} />
        </section>
        <div className="space-y-1 border-t border-line pt-2">
          <NavLink className="flex items-center gap-2 rounded-md px-2 py-1.5" to="/app/trash" onClick={() => setDrawer(false)}>
            <Trash2 className="size-3.5" /> Trash
          </NavLink>
          <NavLink className="flex items-center gap-2 rounded-md px-2 py-1.5" to="/app/settings" onClick={() => setDrawer(false)}>
            <Settings className="size-3.5" /> Settings
          </NavLink>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[260px_1fr]">
      <aside className="hidden border-r border-line bg-surface md:block md:h-dvh md:overflow-auto md:p-3">{sidebar}</aside>
      <div className="min-w-0">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2 md:hidden">
          <Button type="button" size="icon" aria-label="Open navigation" onClick={() => setDrawer(true)}>
            <Menu className="size-4" />
          </Button>
          <span className="font-serif">Renote</span>
        </div>
        <Drawer open={drawer} onOpenChange={setDrawer} title="Navigation">
          {sidebar}
        </Drawer>
        <Outlet />
      </div>
    </div>
  );
}

function PageLinks({
  pages,
  empty,
  onNavigate,
}: {
  pages: { id: string; title: string; icon: string | null }[];
  empty: string;
  onNavigate: () => void;
}) {
  if (!pages.length) return <p className="px-2 py-1 text-ink-muted">{empty}</p>;
  return (
    <ul>
      {pages.map((page) => (
        <li key={page.id}>
          <NavLink to={`/app/pages/${page.id}`} className="block truncate rounded-md px-2 py-1.5 hover:bg-surface-muted" onClick={onNavigate}>
            {page.icon ?? "•"} {page.title || "Untitled"}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function HomeRedirect() {
  const session = useSession();
  const recent = useQuery({ queryKey: queryKeys.recent(), queryFn: ({ signal }) => fetchRecent(signal) });
  const tree = useQuery({ queryKey: queryKeys.tree(null), queryFn: ({ signal }) => fetchTree(null, signal) });
  if (session.me?.provisioning.status === "pending") {
    return <main className="p-8"><p>Your workspace is still being prepared. This page will not create a second one.</p></main>;
  }
  if (session.me?.provisioning.status === "failed") {
    return (
      <main className="p-8">
        <ErrorState title="Workspace setup did not finish" message={session.me.provisioning.message ?? "Retry from the server when it is available. The browser will not invent a workspace."} />
      </main>
    );
  }
  const target = session.me?.preferences.lastPageId ?? recent.data?.[0]?.id ?? tree.data?.[0]?.id;
  if (recent.isLoading || tree.isLoading) return <main className="p-8"><Skeleton className="h-8 w-64" /></main>;
  if (target) return <Navigate to={`/app/pages/${target}`} replace />;
  if (!target) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="font-serif text-4xl">Start with a page</h1>
        <p className="mt-2 text-ink-muted">Your workspace is empty. Create a note from the sidebar.</p>
      </main>
    );
  }
  return null;
}
