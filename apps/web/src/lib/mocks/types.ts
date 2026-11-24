import type { Me, PageDetail, PageSummary, TrashItem } from "@renote/contracts";

export type Scenario =
  | "owner"
  | "editor"
  | "viewer"
  | "outsider"
  | "unverified"
  | "empty"
  | "populated"
  | "pending-invite"
  | "expired-invite"
  | "large-database"
  | "provisioning-pending"
  | "provisioning-failed";

export interface MockAccount {
  email: string;
  password: string;
  verified: boolean;
  me: Me;
}

export interface MockState {
  scenario: Scenario;
  account: MockAccount | null;
  sessionEmail: string | null;
  pages: Map<string, PageDetail>;
  children: Map<string | null, string[]>;
  trash: TrashItem[];
  sharedIds: string[];
  recentIds: string[];
  delayMs: number;
  failNext: string | null;
  staleMove: boolean;
  operations: Map<string, { id: string; status: "pending" | "succeeded" | "failed"; pageId: string | null; resultPageId?: string }>;
  idempotency: Map<string, unknown>;
  resetTokens: Map<string, { email: string; consumed: boolean }>;
  verificationTokens: Map<string, { email: string; consumed: boolean }>;
  resendAvailableAt: number;
  grants: MockGrant[];
  invitations: MockInvitation[];
}

export interface MockGrant {
  pageId: string;
  userId: string;
  displayName: string;
  role: "viewer" | "editor";
}

export interface MockInvitation {
  id: string;
  pageId: string;
  email: string;
  role: "viewer" | "editor";
  state: "pending" | "accepted" | "expired" | "revoked";
  expiresAt: string;
}

export type { PageSummary };
