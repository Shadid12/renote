import type { Capabilities, PageDetail, Role } from "@renote/contracts";
import type { MockAccount, MockState, Scenario } from "./types";

function caps(role: Role): Capabilities {
  const owner = role === "owner";
  const editor = role === "editor" || owner;
  return {
    role,
    canRead: true,
    canEditContent: editor,
    canCreateChild: editor,
    canMove: owner,
    canTrash: owner,
    canRestore: owner,
    canPurge: owner,
    canShare: owner,
    canDuplicate: editor,
    canExport: true,
    canFavorite: true,
  };
}

function page(input: Partial<PageDetail> & Pick<PageDetail, "id" | "title" | "kind" | "parentId">, role: Role): PageDetail {
  return {
    workspaceId: "ws_ada",
    icon: input.kind === "database" ? "▦" : "✎",
    position: "a0",
    depth: input.parentId ? 2 : 1,
    hasChildren: false,
    favorite: false,
    lifecycle: "active",
    updatedAt: "2026-11-21T12:00:00.000Z",
    createdAt: "2026-11-20T12:00:00.000Z",
    revision: 1,
    capabilities: caps(role),
    breadcrumbs: [],
    fullWidth: false,
    schemaVersion: 1,
    documentGeneration: 1,
    creatorId: "user_ada",
    ...input,
  };
}

export function ownerAccount(overrides?: Partial<MockAccount["me"]>): MockAccount {
  return {
    email: "ada@example.com",
    password: "correct horse battery",
    verified: true,
    me: {
      user: {
        id: "user_ada",
        email: "ada@example.com",
        displayName: "Ada Lovelace",
        emailVerified: true,
      },
      workspace: {
        id: "ws_ada",
        name: "Ada's notes",
        ownerUserId: "user_ada",
        storageUsedBytes: 12_000_000,
        storageQuotaBytes: 1_073_741_824,
      },
      provisioning: { status: "ready" },
      preferences: { theme: "system", lastPageId: "page_welcome" },
      ...overrides,
    },
  };
}

export function createState(scenario: Scenario = "owner"): MockState {
  const role: Role = scenario === "editor" ? "editor" : scenario === "viewer" ? "viewer" : "owner";
  const welcome = page({ id: "page_welcome", title: "Welcome", kind: "note", parentId: null, favorite: true, position: "a0" }, role);
  const research = page({ id: "page_research", title: "Research", kind: "note", parentId: null, hasChildren: true, position: "a1" }, role);
  const sources = page(
    {
      id: "page_sources",
      title: "Sources",
      kind: "note",
      parentId: "page_research",
      depth: 2,
      position: "a0",
      breadcrumbs: [{ id: "page_research", title: "Research", kind: "note", icon: "✎" }],
    },
    role,
  );
  const tracker = page({ id: "page_tracker", title: "Reading tracker", kind: "database", parentId: null, position: "a2" }, role);
  welcome.breadcrumbs = [];
  research.breadcrumbs = [];
  tracker.breadcrumbs = [];

  const pages = new Map<string, PageDetail>([
    [welcome.id, welcome],
    [research.id, research],
    [sources.id, sources],
    [tracker.id, tracker],
  ]);

  const account =
    scenario === "unverified"
      ? {
          ...ownerAccount(),
          verified: false,
          me: {
            ...ownerAccount().me,
            user: { ...ownerAccount().me.user, emailVerified: false },
            workspace: null,
            provisioning: { status: "pending" as const, message: "Verify your email to open your workspace." },
          },
        }
      : scenario === "provisioning-pending"
        ? {
            ...ownerAccount(),
            me: {
              ...ownerAccount().me,
              workspace: null,
              provisioning: { status: "pending" as const, message: "Your workspace is still being prepared." },
            },
          }
        : scenario === "provisioning-failed"
          ? {
              ...ownerAccount(),
              me: {
                ...ownerAccount().me,
                workspace: null,
                provisioning: { status: "failed" as const, message: "Workspace setup did not finish. You can retry safely." },
              },
            }
          : ownerAccount();

  const empty = scenario === "empty";
  const state: MockState = {
    scenario,
    account,
    sessionEmail: scenario === "outsider" ? null : account.email,
    pages: empty ? new Map() : pages,
    children: new Map([
      [null, empty ? [] : ["page_welcome", "page_research", "page_tracker"]],
      ["page_research", empty ? [] : ["page_sources"]],
    ]),
    trash: [],
    sharedIds: scenario === "editor" || scenario === "viewer" ? ["page_research"] : [],
    recentIds: empty ? [] : ["page_welcome", "page_tracker"],
    delayMs: 0,
    failNext: null,
    staleMove: false,
    operations: new Map(),
    idempotency: new Map(),
    resetTokens: new Map([
      ["valid-reset", { email: account.email, consumed: false }],
      ["used-reset", { email: account.email, consumed: true }],
    ]),
    verificationTokens: new Map([["valid-verify", { email: account.email, consumed: false }]]),
    resendAvailableAt: 0,
    grants: [
      {
        pageId: "page_research",
        userId: "user_guest",
        displayName: "Grace Hopper",
        role: "editor",
      },
    ],
    invitations: [
      {
        id: "inv_pending",
        pageId: "page_research",
        email: "guest@example.com",
        role: "viewer",
        state: "pending",
        expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ],
  };

  if (scenario === "large-database") {
    for (let index = 0; index < 50; index += 1) {
      const id = `page_row_${index}`;
      pages.set(
        id,
        page({ id, title: `Row ${index + 1}`, kind: "database_row", parentId: "page_tracker", depth: 2, position: `b${index}` }, role),
      );
    }
    state.children.set(
      "page_tracker",
      Array.from({ length: 50 }, (_, index) => `page_row_${index}`),
    );
  }

  if (scenario === "pending-invite" || scenario === "expired-invite") {
    state.sharedIds = [];
  }

  if (scenario === "outsider") {
    state.sessionEmail = "outsider@example.com";
    state.account = {
      email: "outsider@example.com",
      password: "correct horse battery",
      verified: true,
      me: {
        user: {
          id: "user_out",
          email: "outsider@example.com",
          displayName: "Outside Guest",
          emailVerified: true,
        },
        workspace: {
          id: "ws_out",
          name: "Outside notes",
          ownerUserId: "user_out",
          storageUsedBytes: 0,
          storageQuotaBytes: 1_073_741_824,
        },
        provisioning: { status: "ready" },
        preferences: { theme: "system", lastPageId: null },
      },
    };
    state.pages = new Map();
    state.children = new Map([[null, []]]);
    state.sharedIds = [];
    state.recentIds = [];
  }

  return state;
}
