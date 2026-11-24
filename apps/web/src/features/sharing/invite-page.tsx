import { Button, ErrorState, Skeleton } from "@renote/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AuthLayout } from "../../components/auth-layout";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import { useSession } from "../../lib/session";
import { acceptInvitation, lookupInvitation } from "./api";

export function InvitePage() {
  const { token = "" } = useParams();
  const session = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const lookup = useQuery({
    queryKey: ["invitation-lookup", token],
    queryFn: ({ signal }) => lookupInvitation(token, signal),
    enabled: Boolean(token),
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () => acceptInvitation(token),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.shared() });
      navigate(`/app/pages/${result.pageId}`);
    },
  });
  const next = `/invite/${encodeURIComponent(token)}`;

  let body;
  if (!token || (lookup.isError && isApiError(lookup.error) && lookup.error.status === 404)) {
    body = (
      <ErrorState
        title="Invitation unavailable"
        message="This invitation is invalid, expired, or has been revoked. Ask the owner to send a new one."
      />
    );
  } else if (lookup.isLoading || session.status === "loading") {
    body = <Skeleton className="h-24" />;
  } else if (lookup.isError || !lookup.data) {
    body = (
      <ErrorState
        title="Invitation could not be loaded"
        message="The invitation service did not respond. Try opening the link again."
        onRetry={() => void lookup.refetch()}
      />
    );
  } else if (session.status === "anonymous" || session.status === "unverified") {
    body = (
      <>
        <InvitationSummary title={lookup.data.title} role={lookup.data.role} />
        <p className="text-sm text-ink-muted">
          Sign in with the email address that received this invitation. Opening this page does not
          accept it.
        </p>
        <div className="mt-4 flex gap-2">
          <Button asChild variant="primary">
            <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </Button>
          <Button asChild>
            <Link to={`/signup?next=${encodeURIComponent(next)}`}>Create account</Link>
          </Button>
        </div>
      </>
    );
  } else if (session.status !== "ready") {
    body = (
      <ErrorState
        title="Account unavailable"
        message={session.errorMessage ?? "Sign in again, then reopen this invitation."}
      />
    );
  } else if (lookup.data.matchesEmail === false) {
    body = (
      <>
        <InvitationSummary title={lookup.data.title} role={lookup.data.role} />
        <p className="text-sm text-ink-muted">
          You are signed in as {session.me?.user.email}. This invitation belongs to a different
          email address, so this account cannot accept it.
        </p>
        <Button
          className="mt-4"
          onClick={() =>
            void session.signOut().then(() => navigate(`/login?next=${encodeURIComponent(next)}`))
          }
        >
          Switch account
        </Button>
      </>
    );
  } else {
    body = (
      <>
        <InvitationSummary title={lookup.data.title} role={lookup.data.role} />
        <p className="text-sm text-ink-muted">
          Signed in as {session.me?.user.email}. Accept to open the page. Nothing is shared until
          you do.
        </p>
        {accept.isError ? (
          <p className="mt-3 text-sm text-danger" role="alert">
            {isApiError(accept.error)
              ? accept.error.message
              : "The invitation could not be accepted. Try again."}
          </p>
        ) : null}
        <Button className="mt-4" variant="primary" pending={accept.isPending} onClick={() => accept.mutate()}>
          Accept invitation
        </Button>
      </>
    );
  }

  return (
    <AuthLayout title="You have an invitation" lede="Someone shared a Renote page with you.">
      {body}
    </AuthLayout>
  );
}

function InvitationSummary({ title, role }: { title: string; role: "viewer" | "editor" }) {
  return (
    <p className="mb-4 text-sm">
      <span className="font-medium">{title || "Untitled"}</span>
      <span className="text-ink-muted"> · {role === "editor" ? "can edit" : "can view"}</span>
    </p>
  );
}
