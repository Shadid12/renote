import type { CreatePageInput, MovePreview, PageDetail, UpdatePageInput } from "@renote/contracts";
import { getMockState, listChildren, reorder, resetMock, toSummary, touchRecent, trashPage } from "./store";
import type { Scenario } from "./types";

function envelope(data: unknown, meta?: Record<string, unknown>) {
  return new Response(JSON.stringify({ data, meta: { requestId: crypto.randomUUID(), ...meta } }), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

function fail(status: number, code: string, message: string, extra?: Record<string, unknown>) {
  return new Response(
    JSON.stringify({ error: { code, message, requestId: crypto.randomUUID(), ...extra } }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function requireSession() {
  const state = getMockState();
  if (!state.sessionEmail || !state.account) return fail(401, "UNAUTHENTICATED", "Sign in to continue.");
  return null;
}

function visiblePage(id: string): boolean {
  const state = getMockState();
  if (state.scenario === "editor" || state.scenario === "viewer") {
    if (state.sharedIds.includes(id)) return true;
    const parentId = state.pages.get(id)?.parentId;
    return parentId ? visiblePage(parentId) : false;
  }
  return state.scenario !== "outsider";
}

export async function mockFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const state = getMockState();
  if (state.delayMs) await new Promise((resolve) => setTimeout(resolve, state.delayMs));
  const url = new URL(path, "http://renote.local");
  const method = (init.method ?? "GET").toUpperCase();
  const key = `${method} ${url.pathname}`;

  if (url.pathname === "/api/v1/__mock/reset") {
    const scenario = (url.searchParams.get("scenario") ?? "populated") as Scenario;
    resetMock(scenario);
    return envelope({ scenario });
  }

  if (state.failNext && state.failNext === key) {
    state.failNext = null;
    return fail(503, "DEPENDENCY_UNAVAILABLE", "A dependency is temporarily unavailable.");
  }

  if (url.pathname === "/api/v1/me" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope(state.account!.me);
  }

  if (url.pathname === "/api/v1/me" && method === "PATCH") {
    const denied = requireSession();
    if (denied) return denied;
    const body = JSON.parse(String(init.body ?? "{}")) as { displayName?: string; theme?: "system" | "light" | "dark" };
    if (body.displayName) state.account!.me.user.displayName = body.displayName;
    if (body.theme) state.account!.me.preferences.theme = body.theme;
    return envelope(state.account!.me);
  }

  if (url.pathname === "/api/v1/tree" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    const parentId = url.searchParams.get("parentId");
    return envelope(listChildren(parentId).filter((page) => visiblePage(page.id)));
  }

  if (url.pathname === "/api/v1/favorites" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope([...state.pages.values()].filter((page) => page.favorite && page.lifecycle === "active" && visiblePage(page.id)).map(toSummary));
  }

  if (url.pathname === "/api/v1/recent" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope(
      state.recentIds
        .map((id) => state.pages.get(id))
        .filter((page): page is PageDetail => Boolean(page && page.lifecycle === "active" && visiblePage(page.id)))
        .map(toSummary),
    );
  }

  if (url.pathname === "/api/v1/shared" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope(
      state.sharedIds
        .map((id) => state.pages.get(id))
        .filter((page): page is PageDetail => Boolean(page))
        .map(toSummary),
    );
  }

  if (url.pathname === "/api/v1/trash" && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    if (state.account?.me.user.id !== "user_ada") return envelope([]);
    return envelope(state.trash);
  }

  const pageMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)$/);
  if (pageMatch && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    const page = state.pages.get(pageMatch[1]!);
    if (!page || page.lifecycle === "trashed" || !visiblePage(page.id)) return fail(404, "NOT_FOUND", "That page is not available.");
    touchRecent(page.id);
    if (state.account) state.account.me.preferences.lastPageId = page.id;
    return envelope(page);
  }

  if (url.pathname === "/api/v1/pages" && method === "POST") {
    const denied = requireSession();
    if (denied) return denied;
    const body = JSON.parse(String(init.body ?? "{}")) as CreatePageInput;
    const idem = init.headers instanceof Headers ? init.headers.get("Idempotency-Key") : null;
    if (idem && state.idempotency.has(idem)) return envelope(state.idempotency.get(idem));
    const parent = body.parentId ? state.pages.get(body.parentId) : null;
    if (body.parentId && (!parent || !parent.capabilities.canCreateChild || parent.kind === "database_row")) {
      return fail(403, "FORBIDDEN", "You cannot create a page there.");
    }
    const id = `page_${crypto.randomUUID().slice(0, 8)}`;
    const created: PageDetail = {
      id,
      workspaceId: state.account!.me.workspace?.id ?? "ws_ada",
      parentId: body.parentId,
      kind: body.kind,
      title: body.title?.trim() || "Untitled",
      icon: body.icon ?? (body.kind === "database" ? "▦" : "✎"),
      position: "z",
      depth: parent ? parent.depth + 1 : 1,
      hasChildren: false,
      favorite: false,
      lifecycle: "active",
      updatedAt: new Date().toISOString(),
      revision: 1,
      capabilities: parent?.capabilities ?? [...state.pages.values()][0]?.capabilities ?? {
        role: "owner",
        canRead: true,
        canEditContent: true,
        canCreateChild: true,
        canMove: true,
        canTrash: true,
        canRestore: true,
        canPurge: true,
        canShare: true,
        canDuplicate: true,
        canExport: true,
        canFavorite: true,
      },
      breadcrumbs: parent ? [...parent.breadcrumbs, { id: parent.id, title: parent.title, kind: parent.kind, icon: parent.icon }] : [],
      fullWidth: false,
      schemaVersion: 1,
      documentGeneration: 1,
      createdAt: new Date().toISOString(),
      creatorId: state.account!.me.user.id,
    };
    if (created.depth > 20) return fail(422, "LIMIT_EXCEEDED", "Pages can only be nested 20 levels deep.");
    state.pages.set(id, created);
    const siblings = state.children.get(body.parentId) ?? [];
    state.children.set(body.parentId, [...siblings, id]);
    if (parent) parent.hasChildren = true;
    if (idem) state.idempotency.set(idem, created);
    return envelope(created);
  }

  if (pageMatch && method === "PATCH") {
    const page = state.pages.get(pageMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    const body = JSON.parse(String(init.body ?? "{}")) as UpdatePageInput;
    if (body.expectedRevision !== page.revision) {
      return new Response(
        JSON.stringify({
          error: {
            code: "CONFLICT",
            message: "This page changed somewhere else.",
            requestId: crypto.randomUUID(),
            latest: page,
            attempted: { title: body.title, icon: body.icon, fullWidth: body.fullWidth },
          },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      );
    }
    if (!page.capabilities.canEditContent) return fail(403, "FORBIDDEN", "You can only read this page.");
    if (body.title !== undefined) page.title = body.title.trim() || "Untitled";
    if (body.icon !== undefined) page.icon = body.icon;
    if (body.fullWidth !== undefined) page.fullWidth = body.fullWidth;
    page.revision += 1;
    page.updatedAt = new Date().toISOString();
    return envelope(page);
  }

  const favoriteMatch = url.pathname.match(/^\/api\/v1\/favorites\/([^/]+)$/);
  if (favoriteMatch && (method === "PUT" || method === "DELETE")) {
    const page = state.pages.get(favoriteMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    page.favorite = method === "PUT";
    return envelope(toSummary(page));
  }

  const duplicateMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/duplicate$/);
  if (duplicateMatch && method === "POST") {
    const source = state.pages.get(duplicateMatch[1]!);
    if (!source || source.kind !== "note") return fail(422, "VALIDATION_ERROR", "Only a single note can be duplicated.");
    const idem = init.headers instanceof Headers ? init.headers.get("Idempotency-Key") : null;
    if (idem && state.idempotency.has(idem)) return envelope(state.idempotency.get(idem));
    const copyId = `page_${crypto.randomUUID().slice(0, 8)}`;
    const copy: PageDetail = {
      ...structuredClone(source),
      id: copyId,
      title: `${source.title} copy`,
      duplicateStatus: state.scenario === "populated" && source.id === "page_sources" ? "incomplete" : "complete",
      revision: 1,
    };
    state.pages.set(copyId, copy);
    const siblings = state.children.get(source.parentId) ?? [];
    state.children.set(source.parentId, [...siblings, copyId]);
    const operation = { id: `op_${copyId}`, status: "succeeded" as const, pageId: source.id, resultPageId: copyId };
    state.operations.set(operation.id, operation);
    const payload = { operation, page: copy };
    if (idem) state.idempotency.set(idem, payload);
    return envelope(payload);
  }

  const previewMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/move-preview$/);
  if (previewMatch && method === "POST") {
    const page = state.pages.get(previewMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canMove) return fail(403, "FORBIDDEN", "Only the workspace owner can move pages.");
    const body = JSON.parse(String(init.body ?? "{}")) as { destinationParentId: string | null };
    if (body.destinationParentId === page.id) return fail(422, "VALIDATION_ERROR", "A page cannot move inside itself.");
    const preview: MovePreview = {
      previewToken: state.staleMove ? "stale" : `preview_${page.revision}_${body.destinationParentId ?? "root"}`,
      sourceRevision: page.revision,
      destinationRevision: 1,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      changes: page.id === "page_research" ? [{ userId: "user_guest", displayName: "Grace Hopper", before: "editor", after: null }] : [],
      valid: !state.staleMove,
      reason: state.staleMove ? "Access changed. Refresh the preview." : undefined,
    };
    return envelope(preview);
  }

  const moveMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/move$/);
  if (moveMatch && method === "POST") {
    const page = state.pages.get(moveMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canMove) return fail(403, "FORBIDDEN", "Only the workspace owner can move pages.");
    const body = JSON.parse(String(init.body ?? "{}")) as {
      destinationParentId: string | null;
      beforePageId?: string | null;
      previewToken: string;
    };
    const expected = `preview_${page.revision}_${body.destinationParentId ?? "root"}`;
    if (body.previewToken !== expected) return fail(409, "CONFLICT", "That move preview is stale. Review access changes again.");
    const previous = page.parentId;
    state.children.set(previous, (state.children.get(previous) ?? []).filter((id) => id !== page.id));
    page.parentId = body.destinationParentId;
    const parent = body.destinationParentId ? state.pages.get(body.destinationParentId) : null;
    page.depth = parent ? parent.depth + 1 : 1;
    page.breadcrumbs = parent ? [...parent.breadcrumbs, { id: parent.id, title: parent.title, kind: parent.kind, icon: parent.icon }] : [];
    if (parent) parent.hasChildren = true;
    reorder(body.destinationParentId, page.id, body.beforePageId ?? null);
    page.revision += 1;
    return envelope(page);
  }

  const trashMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/trash$/);
  if (trashMatch && method === "POST") {
    const page = state.pages.get(trashMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canTrash) return fail(403, "FORBIDDEN", "Only the workspace owner can trash a page subtree.");
    return envelope(trashPage(page));
  }

  const restoreMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/restore$/);
  if (restoreMatch && method === "POST") {
    const page = state.pages.get(restoreMatch[1]!);
    if (!page) return fail(404, "NOT_FOUND", "That page is not available.");
    const body = JSON.parse(String(init.body ?? "{}")) as { parentId?: string | null };
    const original = state.trash.find((item) => item.id === page.id);
    const parentId = body.parentId === undefined ? (original?.originalParentLive ? original.originalParentId : null) : body.parentId;
    page.lifecycle = "active";
    page.parentId = parentId ?? null;
    const siblings = state.children.get(page.parentId) ?? [];
    state.children.set(page.parentId, [...siblings, page.id]);
    state.trash = state.trash.filter((item) => item.id !== page.id);
    return envelope(page);
  }

  const accessMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/access$/);
  if (accessMatch && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    const page = state.pages.get(accessMatch[1]!);
    if (!page || !visiblePage(page.id)) return fail(404, "NOT_FOUND", "That page is not available.");
    const owner = page.capabilities.canShare;
    const chain = [page.id, ...page.breadcrumbs.map((crumb) => crumb.id)];
    const grants = owner
      ? state.grants
          .filter((grant) => chain.includes(grant.pageId))
          .map((grant) => ({
            sourcePageId: grant.pageId,
            sourceTitle: state.pages.get(grant.pageId)?.title ?? "Untitled",
            userId: grant.userId,
            role: grant.role,
            displayName: grant.displayName,
            source: grant.pageId === page.id ? ("direct" as const) : ("inherited" as const),
          }))
      : [];
    return envelope({ capabilities: page.capabilities, grants });
  }

  const invitationsMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/invitations$/);
  if (invitationsMatch && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    const page = state.pages.get(invitationsMatch[1]!);
    if (!page || !visiblePage(page.id)) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canShare) return fail(403, "FORBIDDEN", "Only the workspace owner can manage sharing.");
    return envelope(
      state.invitations
        .filter((invitation) => invitation.pageId === page.id)
        .map((invitation) => ({
          id: invitation.id,
          pageId: invitation.pageId,
          email: invitation.email,
          role: invitation.role,
          state: invitation.state,
          expiresAt: invitation.expiresAt,
        })),
    );
  }

  if (invitationsMatch && method === "POST") {
    const denied = requireSession();
    if (denied) return denied;
    const page = state.pages.get(invitationsMatch[1]!);
    if (!page || !visiblePage(page.id)) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canShare) return fail(403, "FORBIDDEN", "Only the workspace owner can invite people.");
    if (page.kind === "database_row") return fail(422, "VALIDATION_ERROR", "Share the database instead.");
    const body = JSON.parse(String(init.body ?? "{}")) as { email?: string; role?: "viewer" | "editor" };
    const email = body.email?.trim().toLowerCase() ?? "";
    if (!email.includes("@") || (body.role !== "viewer" && body.role !== "editor")) {
      return fail(422, "VALIDATION_ERROR", "Enter an email and a role.");
    }
    const invitation = {
      id: `inv_${crypto.randomUUID().slice(0, 8)}`,
      pageId: page.id,
      email,
      role: body.role,
      state: "pending" as const,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    state.invitations.unshift(invitation);
    return new Response(
      JSON.stringify({ data: { id: invitation.id, state: "pending", expiresAt: invitation.expiresAt } }),
      { status: 201, headers: { "Content-Type": "application/json" } },
    );
  }

  if (url.pathname === "/api/v1/invitations/lookup" && method === "GET") {
    const invitation = state.invitations.find((item) => item.state === "pending");
    if (!invitation || !url.searchParams.get("token")) return fail(404, "NOT_FOUND", "Invitation unavailable.");
    const page = state.pages.get(invitation.pageId);
    return envelope({
      id: invitation.id,
      title: page?.title ?? "Untitled",
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      matchesEmail: !state.account || state.account.email === invitation.email,
    });
  }

  if (url.pathname === "/api/v1/invitations/accept" && method === "POST") {
    const denied = requireSession();
    if (denied) return denied;
    const body = JSON.parse(String(init.body ?? "{}")) as { token?: string };
    const invitation = state.invitations.find((item) => item.state === "pending");
    if (!invitation || !body.token) return fail(404, "NOT_FOUND", "Invitation unavailable.");
    if (state.account && state.account.email !== invitation.email) {
      return fail(404, "NOT_FOUND", "Invitation unavailable for this account.");
    }
    invitation.state = "accepted";
    if (!state.sharedIds.includes(invitation.pageId)) state.sharedIds.push(invitation.pageId);
    return envelope({ pageId: invitation.pageId, state: "accepted" });
  }

  const invitationAction = url.pathname.match(/^\/api\/v1\/invitations\/([^/]+)(?:\/(resend))?$/);
  if (invitationAction && (method === "DELETE" || method === "POST")) {
    const denied = requireSession();
    if (denied) return denied;
    const invitation = state.invitations.find((item) => item.id === invitationAction[1]);
    if (!invitation) return fail(404, "NOT_FOUND", "Invitation unavailable.");
    const page = state.pages.get(invitation.pageId);
    if (!page?.capabilities.canShare) return fail(403, "FORBIDDEN", "Only the workspace owner can manage invitations.");
    if (invitation.state === "accepted") return fail(409, "CONFLICT", "Manage the accepted grant instead.");
    if (method === "DELETE") invitation.state = "revoked";
    else {
      invitation.state = "pending";
      invitation.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    }
    return envelope({ ok: true });
  }

  const grantMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)\/grants\/([^/]+)$/);
  if (grantMatch && (method === "PATCH" || method === "DELETE")) {
    const denied = requireSession();
    if (denied) return denied;
    const page = state.pages.get(grantMatch[1]!);
    if (!page || !visiblePage(page.id)) return fail(404, "NOT_FOUND", "That page is not available.");
    if (!page.capabilities.canShare) return fail(403, "FORBIDDEN", "Only the workspace owner can manage grants.");
    if (page.kind === "database_row") return fail(422, "VALIDATION_ERROR", "Rows inherit access.");
    const index = state.grants.findIndex((grant) => grant.pageId === page.id && grant.userId === grantMatch[2]);
    if (index < 0) return fail(404, "NOT_FOUND", "That grant is not on this page.");
    if (method === "DELETE") state.grants.splice(index, 1);
    else {
      const body = JSON.parse(String(init.body ?? "{}")) as { role?: "viewer" | "editor" };
      if (body.role !== "viewer" && body.role !== "editor") return fail(422, "VALIDATION_ERROR", "Choose viewer or editor.");
      state.grants[index]!.role = body.role;
    }
    return envelope({ ok: true });
  }

  const mockBudget = { limit: 100000, used: 0, remaining: 100000, resetsAt: new Date(new Date().setUTCHours(24, 0, 0, 0)).toISOString() };
  if (/^\/api\/v1\/pages\/[^/]+\/agent\/usage$/.test(url.pathname) && method === "GET") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope(mockBudget);
  }
  if (/^\/api\/v1\/pages\/[^/]+\/agent$/.test(url.pathname) && method === "POST") {
    const denied = requireSession();
    if (denied) return denied;
    return envelope({
      reply: "Mock mode is on, so no model was called. Turn off VITE_USE_MOCKS to use the writing agent.",
      mode: "none",
      content: null,
      budget: mockBudget,
    });
  }

  const purgeMatch = url.pathname.match(/^\/api\/v1\/pages\/([^/]+)$/);
  if (purgeMatch && method === "DELETE") {
    const page = state.pages.get(purgeMatch[1]!);
    if (!page?.capabilities.canPurge) return fail(403, "FORBIDDEN", "Only the workspace owner can permanently delete pages.");
    state.pages.delete(purgeMatch[1]!);
    state.trash = state.trash.filter((item) => item.id !== purgeMatch[1]);
    return envelope({ id: purgeMatch[1], status: "succeeded" });
  }

  return fail(404, "NOT_FOUND", "That mock endpoint is not implemented.");
}

export function installMockControls() {
  if (!import.meta.env.DEV) return;
  const controls = {
    reset: resetMock,
    state: getMockState,
  };
  Object.defineProperty(window, "__RENOTE_MOCKS__", { value: controls, configurable: true });
}
