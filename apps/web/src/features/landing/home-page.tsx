import { ErrorState, Skeleton } from "@renote/ui";
import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router-dom";
import { queryKeys } from "../../lib/api/query-client";
import { useSession } from "../../lib/session";
import { fetchTree } from "../workspace/api";
import { LandingPage } from "./page";

export function HomePage() {
  const session = useSession();
  const workspaceReady = session.status === "ready" && session.me?.provisioning.status === "ready";
  const pages = useQuery({
    queryKey: queryKeys.tree(null),
    queryFn: ({ signal }) => fetchTree(null, signal),
    enabled: workspaceReady,
  });

  if (session.status === "anonymous") return <LandingPage />;
  if (session.status === "unverified") return <Navigate to="/verify-email" replace />;
  if (session.status === "error") {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState
          title="Renote is unavailable"
          message={session.errorMessage ?? "The account service could not be reached."}
          onRetry={() => void session.refresh()}
        />
      </main>
    );
  }
  // The workspace route already handles pending/failed setup and empty workspaces.
  if (session.status === "ready" && !workspaceReady) return <Navigate to="/app" replace />;
  if (session.status === "loading" || pages.isPending) {
    return (
      <main className="grid min-h-dvh place-items-center" aria-busy="true" aria-live="polite">
        <Skeleton className="h-8 w-40" />
        <span className="sr-only">Opening your workspace</span>
      </main>
    );
  }
  if (pages.isError) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState
          message="Your pages could not be loaded. Please try again."
          onRetry={() => void pages.refetch()}
        />
      </main>
    );
  }
  const firstPage = pages.data[0];
  return (
    <Navigate to={firstPage ? `/app/pages/${encodeURIComponent(firstPage.id)}` : "/app"} replace />
  );
}
