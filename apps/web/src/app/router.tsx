import { Button, ErrorState, Skeleton } from "@renote/ui";
import { Navigate, Outlet, createBrowserRouter, useLocation } from "react-router-dom";
import { Link } from "react-router-dom";
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage } from "../features/auth/pages";
import { SettingsPage } from "../features/settings/pages";
import { ComponentGallery } from "../features/gallery/page";
import { CollectionPage, PageRoute } from "../features/workspace/page-screen";
import { HomeRedirect, WorkspaceShell } from "../features/workspace/shell";
import { TrashPage } from "../features/workspace/trash-page";
import { rememberReturnTo } from "../lib/return-to";
import { useSession } from "../lib/session";

function ProtectedRoute() {
  const session = useSession();
  const location = useLocation();
  if (session.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center" aria-busy="true" aria-live="polite">
        <Skeleton className="h-8 w-40" />
        <span className="sr-only">Checking your session</span>
      </div>
    );
  }
  if (session.status === "anonymous") {
    rememberReturnTo(`${location.pathname}${location.search}`);
    return <Navigate to="/login" replace />;
  }
  if (session.status === "unverified") return <Navigate to="/verify-email" replace />;
  if (session.status === "error") {
    return (
      <main className="mx-auto max-w-lg p-8">
        <ErrorState title="Renote is unavailable" message={session.errorMessage ?? "The account service could not be reached."} onRetry={() => void session.refresh()} />
      </main>
    );
  }
  if (session.me?.provisioning.status === "pending" && location.pathname !== "/app") {
    return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}

export function LandingPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-6">
      <p className="text-sm tracking-wide text-ink-muted uppercase">Renote</p>
      <h1 className="mt-3 font-serif text-5xl leading-tight">Notes, tables, and sharing without the noise.</h1>
      <p className="mt-4 max-w-xl text-ink-muted">A personal workspace for writing, organizing, and inviting the people who should see a page.</p>
      <div className="mt-8 flex gap-3">
        <Button asChild variant="primary">
          <Link to="/signup">Create account</Link>
        </Button>
        <Button asChild>
          <Link to="/login">Sign in</Link>
        </Button>
      </div>
    </main>
  );
}

export function UnknownRoute() {
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="font-serif text-4xl">Page not found</h1>
      <p className="mt-2 text-ink-muted">That address is not part of Renote.</p>
      <p className="mt-6">
        <Button asChild>
          <Link to="/">Go home</Link>
        </Button>
      </p>
    </main>
  );
}

function SharedRoute() {
  return <CollectionPage kind="shared" />;
}

function RecentRoute() {
  return <CollectionPage kind="recent" />;
}

export const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/verify-email", element: <VerifyEmailPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: "/app",
        element: <WorkspaceShell />,
        children: [
          { index: true, element: <HomeRedirect /> },
          { path: "pages/:pageId", element: <PageRoute /> },
          { path: "shared", element: <SharedRoute /> },
          { path: "recent", element: <RecentRoute /> },
          { path: "trash", element: <TrashPage /> },
          { path: "settings", element: <SettingsPage /> },
        ],
      },
    ],
  },
  ...(import.meta.env.DEV ? [{ path: "/dev/gallery", element: <ComponentGallery /> }] : []),
  { path: "*", element: <UnknownRoute /> },
]);
