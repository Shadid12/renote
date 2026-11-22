import { Button, Drawer, ErrorState, Skeleton, useToast } from "@renote/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, FileText, Layers, Menu, Plus, Settings, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { queryKeys } from "../../lib/api/query-client";
import { useSession } from "../../lib/session";
import { createPage, fetchFavorites, fetchRecent, fetchShared, fetchTree } from "./api";
import { PageTree } from "./tree";
import { Brand, Vent } from "../../components/brand";

export function WorkspaceShell() {
  const session = useSession();
  const [drawer, setDrawer] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const favorites = useQuery({
    queryKey: queryKeys.favorites(),
    queryFn: ({ signal }) => fetchFavorites(signal),
  });
  const shared = useQuery({
    queryKey: queryKeys.shared(),
    queryFn: ({ signal }) => fetchShared(signal),
  });
  const recent = useQuery({
    queryKey: queryKeys.recent(),
    queryFn: ({ signal }) => fetchRecent(signal),
  });

  if (session.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Skeleton className="h-8 w-40" />
      </div>
    );
  }

  async function create(kind: "note" | "database") {
    setCreating(true);
    try {
      const page = await createPage(
        { parentId: null, kind, title: "Untitled" },
        crypto.randomUUID(),
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.tree(null) });
      setDrawer(false);
      navigate(`/app/pages/${page.id}`);
    } catch {
      toast.push("Your page could not be created. Please try again.");
    } finally {
      setCreating(false);
    }
  }

  const sidebar = (
    <div className="workspace-sidebar-content">
      <div className="sidebar-brand">
        <Brand />
        <span className="technical-label">RN—01</span>
      </div>
      <div className="workspace-selector">
        <span className="workspace-avatar">{session.me?.user.displayName.slice(0, 1) ?? "R"}</span>
        <div className="min-w-0">
          <p className="technical-label">PERSONAL WORKSPACE</p>
          <p className="truncate text-sm font-medium">
            {session.me?.workspace?.name ?? "Personal workspace"}
          </p>
        </div>
      </div>
      <div className="sidebar-create">
        <Button
          type="button"
          variant="primary"
          disabled={creating}
          onClick={() => void create("note")}
        >
          <Plus className="size-4" /> New note
        </Button>
        <Button
          type="button"
          size="icon"
          aria-label="New database"
          title="New database"
          disabled={creating}
          onClick={() => void create("database")}
        >
          <Layers className="size-4" />
        </Button>
      </div>
      <nav className="sidebar-navigation" aria-label="Workspace">
        <div className="sidebar-shortcuts">
          <NavLink to="/app/recent" onClick={() => setDrawer(false)}>
            <Clock3 size={16} /> Recent pages
          </NavLink>
          <NavLink to="/app/shared" onClick={() => setDrawer(false)}>
            <Users size={16} /> Shared with me
          </NavLink>
        </div>
        <section>
          <h2 className="px-2 text-xs text-ink-muted">Favorites</h2>
          <PageLinks
            pages={favorites.data ?? []}
            empty="No favorites yet."
            onNavigate={() => setDrawer(false)}
          />
        </section>
        <section>
          <h2 className="px-2 text-xs text-ink-muted">My pages</h2>
          <PageTree onNavigate={() => setDrawer(false)} />
        </section>
        {Boolean(shared.data?.length) && (
          <section>
            <h2 className="px-2 text-xs text-ink-muted">Shared with me</h2>
            <PageLinks
              pages={shared.data ?? []}
              empty="Nothing shared with you."
              onNavigate={() => setDrawer(false)}
            />
            <NavLink
              className="block px-2 py-1 text-ink-muted"
              to="/app/shared"
              onClick={() => setDrawer(false)}
            >
              View all
            </NavLink>
          </section>
        )}
        {Boolean(recent.data?.length) && (
          <section>
            <h2 className="px-2 text-xs text-ink-muted">Recent</h2>
            <PageLinks
              pages={(recent.data ?? []).slice(0, 5)}
              empty="No recent pages."
              onNavigate={() => setDrawer(false)}
            />
          </section>
        )}
      </nav>
      <div className="sidebar-bottom">
        <NavLink
          className="flex items-center gap-2 rounded-md px-2 py-1.5"
          to="/app/trash"
          onClick={() => setDrawer(false)}
        >
          <Trash2 className="size-3.5" /> Trash
        </NavLink>
        <NavLink
          className="flex items-center gap-2 rounded-md px-2 py-1.5"
          to="/app/settings"
          onClick={() => setDrawer(false)}
        >
          <Settings className="size-3.5" /> Settings
        </NavLink>
        <div className="sidebar-status">
          <span className="status-led" />
          <span>ROOM FOR YOUR NEXT IDEA</span>
        </div>
        <Vent />
      </div>
    </div>
  );

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">{sidebar}</aside>
      <div className="workspace-main">
        <div className="mobile-toolbar">
          <Button
            type="button"
            size="icon"
            aria-label="Open navigation"
            onClick={() => setDrawer(true)}
          >
            <Menu className="size-4" />
          </Button>
          <Brand />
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
  if (!pages.length) return <p className="sidebar-empty">{empty}</p>;
  return (
    <ul>
      {pages.map((page) => (
        <li key={page.id}>
          <NavLink to={`/app/pages/${page.id}`} className="sidebar-page-link" onClick={onNavigate}>
            <FileText size={15} />
            <span className="truncate">{page.title || "Untitled"}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

export function HomeRedirect() {
  const session = useSession();
  const recent = useQuery({
    queryKey: queryKeys.recent(),
    queryFn: ({ signal }) => fetchRecent(signal),
  });
  const tree = useQuery({
    queryKey: queryKeys.tree(null),
    queryFn: ({ signal }) => fetchTree(null, signal),
  });
  if (session.me?.provisioning.status === "pending") {
    return (
      <main className="p-8">
        <p>Your workspace is still being prepared. This page will not create a second one.</p>
      </main>
    );
  }
  if (session.me?.provisioning.status === "failed") {
    return (
      <main className="p-8">
        <ErrorState
          title="Workspace setup did not finish"
          message={
            session.me.provisioning.message ??
            "Retry from the server when it is available. The browser will not invent a workspace."
          }
        />
      </main>
    );
  }
  const target = session.me?.preferences.lastPageId ?? recent.data?.[0]?.id ?? tree.data?.[0]?.id;
  if (recent.isLoading || tree.isLoading)
    return (
      <main className="p-8">
        <Skeleton className="h-8 w-64" />
      </main>
    );
  if (target) return <Navigate to={`/app/pages/${target}`} replace />;
  if (!target) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="font-serif text-4xl">Start with a page</h1>
        <p className="mt-2 text-ink-muted">
          Your workspace is empty. Create a note from the sidebar.
        </p>
      </main>
    );
  }
  return null;
}
