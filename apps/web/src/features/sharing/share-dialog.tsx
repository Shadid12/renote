import type { Grant, Invitation, PageDetail, ShareRole } from "@renote/contracts";
import { Button, Dialog, FieldError, Input, Label, useToast } from "@renote/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Share2 } from "lucide-react";
import { useState } from "react";
import { isApiError } from "../../lib/api/errors";
import { queryKeys } from "../../lib/api/query-client";
import {
  createInvitation,
  fetchAccess,
  fetchInvitations,
  fetchPublicLink,
  removeGrant,
  resendInvitation,
  revokeInvitation,
  setPublicLink,
  updateGrant,
} from "./api";

const roles: { value: ShareRole; label: string }[] = [
  { value: "viewer", label: "Can view" },
  { value: "editor", label: "Can edit" },
];

function roleLabel(role: ShareRole) {
  return role === "editor" ? "Can edit" : "Can view";
}

function effectiveRole(grants: Grant[], userId: string): ShareRole | null {
  const mine = grants.filter((grant) => grant.userId === userId);
  if (!mine.length) return null;
  return mine.some((grant) => grant.role === "editor") ? "editor" : "viewer";
}

export function ShareButton({ page }: { page: PageDetail }) {
  const [open, setOpen] = useState(false);
  if (!page.capabilities.canShare && page.kind !== "database_row") return null;
  return (
    <>
      <button
        type="button"
        className="docx-share-button"
        aria-label="Share"
        title="Share"
        onClick={() => setOpen(true)}
      >
        <Share2 size={15} />
        <span>Share</span>
      </button>
      {open ? <ShareDialog page={page} onOpenChange={setOpen} /> : null}
    </>
  );
}

function ShareDialog({
  page,
  onOpenChange,
}: {
  page: PageDetail;
  onOpenChange: (open: boolean) => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("viewer");
  const [emailError, setEmailError] = useState<string | null>(null);
  const canManage = page.capabilities.canShare && page.kind !== "database_row";
  const databaseCrumb = [...page.breadcrumbs].reverse().find((crumb) => crumb.kind === "database");

  const access = useQuery({
    queryKey: queryKeys.access(page.id),
    queryFn: ({ signal }) => fetchAccess(page.id, signal),
  });
  const publicLink = useQuery({
    queryKey: queryKeys.publicLink(page.id),
    queryFn: ({ signal }) => fetchPublicLink(page.id, signal),
    enabled: canManage && page.kind === "note",
  });
  const invitations = useQuery({
    queryKey: queryKeys.invitations(page.id),
    queryFn: ({ signal }) => fetchInvitations(page.id, signal),
    enabled: canManage,
  });

  function refresh() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.access(page.id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.invitations(page.id) }),
    ]);
  }

  const invite = useMutation({
    mutationFn: () => createInvitation(page.id, { email: email.trim().toLowerCase(), role }),
    onSuccess: async () => {
      setEmail("");
      setEmailError(null);
      toast.push("Invitation queued. Delivery is not confirmed until the email is sent.");
      await refresh();
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 422) {
        setEmailError(error.message);
        return;
      }
      toast.push(
        isApiError(error) ? error.message : "The invitation could not be queued. Try again.",
      );
    },
  });

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/app/pages/${page.id}`);
      toast.push("Link copied. It only opens for people who already have access.");
    } catch {
      toast.push("The link could not be copied.");
    }
  }

  const publish = useMutation({
    mutationFn: (enabled: boolean) => setPublicLink(page.id, enabled),
    onSuccess: async (result) => {
      const current = queryClient.getQueryData<{ url: string | null }>(queryKeys.publicLink(page.id));
      const next = result.url ? result : { ...result, url: current?.url ?? null };
      queryClient.setQueryData(queryKeys.publicLink(page.id), next);
      toast.push(next.enabled ? "Anyone with the link can now view this note." : "Public link turned off.");
      if (result.url) {
        try {
          await navigator.clipboard.writeText(result.url);
          toast.push("Public link copied.");
        } catch {
          toast.push("The public link could not be copied. Copy it from the share dialog.");
        }
      }
    },
    onError: (error) =>
      toast.push(isApiError(error) ? error.message : "The public link could not be changed."),
  });

  return (
    <Dialog
      open
      onOpenChange={onOpenChange}
      title={`Share “${page.title || "Untitled"}”`}
      description={
        page.kind === "database_row"
          ? "Rows inherit access from their database. Share the database to change who can open this row."
          : "People you invite get this page and everything inside it. The email includes the page name."
      }
    >
      {page.kind === "database_row" ? (
        <p className="text-sm text-ink-muted">
          {databaseCrumb
            ? `Manage sharing on ${databaseCrumb.title || "the database"}.`
            : "Open the database page to manage sharing."}
        </p>
      ) : null}

      {canManage ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
              setEmailError("Enter a valid email address.");
              return;
            }
            setEmailError(null);
            invite.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="share-email">Email</Label>
            <div className="flex gap-2">
              <Input
                id="share-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(emailError)}
                required
              />
              <select
                aria-label="Role"
                className="h-10 rounded-[var(--radius-control)] border border-line bg-surface px-2 text-sm"
                value={role}
                onChange={(event) => setRole(event.target.value as ShareRole)}
              >
                {roles.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <FieldError>{emailError}</FieldError>
            <p className="text-xs text-ink-muted">
              {email.trim() || "The recipient"} will receive an email that names this page. Queuing
              the invitation does not mean it has reached their inbox.
            </p>
          </div>
          <Button type="submit" variant="primary" pending={invite.isPending}>
            Invite
          </Button>
        </form>
      ) : null}

      <section className="mt-5 space-y-2">
        <h2 className="text-sm font-medium">People with access</h2>
        {access.isLoading ? <p className="text-sm text-ink-muted">Loading access…</p> : null}
        {access.isError ? (
          <p className="text-sm text-danger">Access could not be loaded.</p>
        ) : null}
        <ul className="space-y-2">
          <li className="flex items-center justify-between gap-3 text-sm">
            <span>You</span>
            <span className="text-ink-muted">
              {page.capabilities.role === "owner" ? "Owner" : roleLabel(page.capabilities.role === "editor" ? "editor" : "viewer")}
            </span>
          </li>
          {access.data?.grants.map((grant) => (
            <GrantRow
              key={`${grant.sourcePageId}:${grant.userId}`}
              page={page}
              grant={grant}
              grants={access.data?.grants ?? []}
              canManage={canManage}
              onChanged={refresh}
            />
          ))}
        </ul>
      </section>

      {canManage ? (
        <section className="mt-5 space-y-2">
          <h2 className="text-sm font-medium">Invitations</h2>
          {invitations.isLoading ? <p className="text-sm text-ink-muted">Loading invitations…</p> : null}
          {invitations.data && !invitations.data.length ? (
            <p className="text-sm text-ink-muted">No invitations yet.</p>
          ) : null}
          <ul className="space-y-2">
            {invitations.data?.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} onChanged={refresh} />
            ))}
          </ul>
        </section>
      ) : null}

      {canManage && page.kind === "note" ? (
        <section className="mt-5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium">Publish to the web</h2>
            <Button
              type="button"
              variant={publicLink.data?.enabled ? "secondary" : "primary"}
              size="sm"
              pending={publish.isPending}
              onClick={() => publish.mutate(!publicLink.data?.enabled)}
            >
              {publicLink.data?.enabled ? "Turn off" : "Publish"}
            </Button>
          </div>
          <p className="text-xs text-ink-muted">
            Anyone with the link can view this note. Child pages, databases, and files stay private.
            Turning it off makes the current link stop working.
          </p>
          {publicLink.data?.enabled && publicLink.data.url ? (
            <div className="flex gap-2">
              <input
                readOnly
                aria-label="Public link"
                className="h-10 min-w-0 flex-1 rounded-[var(--radius-control)] border border-line bg-surface px-2 text-sm"
                value={publicLink.data.url}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(publicLink.data?.url ?? "")
                    .then(() => toast.push("Public link copied."))
                    .catch(() => toast.push("The public link could not be copied."))
                }
              >
                Copy
              </Button>
            </div>
          ) : null}
          {publicLink.data?.enabled && !publicLink.data.url ? (
            <p className="text-xs text-ink-muted">
              This note is already public. Publish again to create a new link you can copy. The
              previous link will stop working.
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="mt-5 flex justify-between gap-2">
        <Button type="button" variant="secondary" onClick={() => void copyLink()}>
          Copy private link
        </Button>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}

function GrantRow({
  page,
  grant,
  grants,
  canManage,
  onChanged,
}: {
  page: PageDetail;
  grant: Grant;
  grants: Grant[];
  canManage: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const toast = useToast();
  const direct = grant.source !== "inherited" && grant.sourcePageId === page.id;
  const effective = effectiveRole(grants, grant.userId);
  const change = useMutation({
    mutationFn: (role: ShareRole) => updateGrant(page.id, grant.userId, role),
    onSuccess: async () => {
      toast.push("Access updated.");
      await onChanged();
    },
    onError: (error) => toast.push(isApiError(error) ? error.message : "That change did not save."),
  });
  const remove = useMutation({
    mutationFn: () => removeGrant(page.id, grant.userId),
    onSuccess: async () => {
      const remaining = effectiveRole(
        grants.filter((item) => !(item.sourcePageId === grant.sourcePageId && item.userId === grant.userId)),
        grant.userId,
      );
      toast.push(
        remaining
          ? `${grant.displayName || "They"} still has ${roleLabel(remaining).toLowerCase()} through another grant.`
          : "Access removed.",
      );
      await onChanged();
    },
    onError: (error) => toast.push(isApiError(error) ? error.message : "That grant could not be removed."),
  });

  return (
    <li className="stagger-item flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0">
        <span className="block truncate">{grant.displayName || "Someone"}</span>
        <span className="block text-xs text-ink-muted">
          {direct ? "Direct" : `Inherited from ${grant.sourceTitle || "a parent page"}`}
          {effective && effective !== grant.role ? ` · effective ${roleLabel(effective).toLowerCase()}` : ""}
        </span>
      </span>
      {canManage && direct ? (
        <span className="flex shrink-0 items-center gap-1">
          <select
            aria-label={`Role for ${grant.displayName || "this person"}`}
            className="h-8 rounded-[var(--radius-control)] border border-line bg-surface px-2 text-sm"
            value={grant.role}
            disabled={change.isPending}
            onChange={(event) => change.mutate(event.target.value as ShareRole)}
          >
            {roles.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            pending={remove.isPending}
            onClick={() => remove.mutate()}
          >
            Remove
          </Button>
        </span>
      ) : (
        <span className="text-ink-muted">{roleLabel(grant.role)}</span>
      )}
    </li>
  );
}

function InvitationRow({
  invitation,
  onChanged,
}: {
  invitation: Invitation;
  onChanged: () => Promise<unknown>;
}) {
  const toast = useToast();
  const resend = useMutation({
    mutationFn: () => resendInvitation(invitation.id),
    onSuccess: async () => {
      toast.push("A new invitation email was queued.");
      await onChanged();
    },
    onError: (error) => toast.push(isApiError(error) ? error.message : "The invitation could not be resent."),
  });
  const revoke = useMutation({
    mutationFn: () => revokeInvitation(invitation.id),
    onSuccess: async () => {
      toast.push("Invitation revoked.");
      await onChanged();
    },
    onError: (error) => toast.push(isApiError(error) ? error.message : "The invitation could not be revoked."),
  });
  const open = invitation.state === "pending" || invitation.state === "expired";

  return (
    <li className="stagger-item flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0">
        <span className="block truncate">{invitation.email}</span>
        <span className="block text-xs capitalize text-ink-muted">
          {invitation.state} · {roleLabel(invitation.role)}
        </span>
      </span>
      {open ? (
        <span className="flex shrink-0 gap-1">
          <Button type="button" variant="ghost" size="sm" pending={resend.isPending} onClick={() => resend.mutate()}>
            Resend
          </Button>
          {invitation.state === "pending" ? (
            <Button type="button" variant="ghost" size="sm" pending={revoke.isPending} onClick={() => revoke.mutate()}>
              Revoke
            </Button>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}
