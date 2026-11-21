import { getMockState } from "./store";
import type { AuthResult } from "../api/auth";

const GENERIC = "If an account can receive that email, we sent instructions. Check your inbox.";

export const mockAuth = {
  async signUp(input: { displayName: string; email: string; password: string }): Promise<AuthResult> {
    const state = getMockState();
    if (state.account && input.email === state.account.email) {
      return { ok: true, status: 200, message: GENERIC };
    }
    state.account = {
      email: input.email,
      password: input.password,
      verified: false,
      me: {
        user: {
          id: "user_new",
          email: input.email,
          displayName: input.displayName,
          emailVerified: false,
        },
        workspace: null,
        provisioning: { status: "pending", message: "Verify your email to open your workspace." },
        preferences: { theme: "system", lastPageId: null },
      },
    };
    state.sessionEmail = null;
    return { ok: true, status: 200, message: GENERIC };
  },
  async signIn(input: { email: string; password: string }): Promise<AuthResult> {
    const state = getMockState();
    const account = state.account;
    if (!account || account.email !== input.email || account.password !== input.password) {
      return { ok: false, status: 401, message: "Email or password is incorrect.", code: "INVALID_CREDENTIALS" };
    }
    if (!account.verified || !account.me.user.emailVerified) {
      return { ok: false, status: 403, message: "Verify your email before signing in.", code: "EMAIL_NOT_VERIFIED" };
    }
    state.sessionEmail = account.email;
    return { ok: true, status: 200 };
  },
  async signOut(): Promise<AuthResult> {
    getMockState().sessionEmail = null;
    return { ok: true, status: 200 };
  },
  async sendVerification(_email: string): Promise<AuthResult> {
    const state = getMockState();
    if (Date.now() < state.resendAvailableAt) {
      return { ok: false, status: 429, message: "Wait a minute before requesting another email.", code: "RATE_LIMITED" };
    }
    state.resendAvailableAt = Date.now() + 60_000;
    return { ok: true, status: 200, message: GENERIC };
  },
  async requestReset(_email: string): Promise<AuthResult> {
    return { ok: true, status: 200, message: GENERIC };
  },
  async resetPassword(input: { token: string; newPassword: string }): Promise<AuthResult> {
    const state = getMockState();
    const token = state.resetTokens.get(input.token);
    if (!token || token.consumed || input.token === "expired-reset") {
      return { ok: false, status: 400, message: "This reset link is invalid or already used.", code: "INVALID_TOKEN" };
    }
    token.consumed = true;
    if (state.account && state.account.email === token.email) {
      state.account.password = input.newPassword;
      state.sessionEmail = null;
    }
    return { ok: true, status: 200 };
  },
  consumeVerification(token: string): "verified" | "invalid" {
    const state = getMockState();
    const record = state.verificationTokens.get(token);
    if (!record || record.consumed) return "invalid";
    record.consumed = true;
    if (state.account) {
      state.account.verified = true;
      state.account.me.user.emailVerified = true;
      state.account.me.provisioning = { status: "ready" };
      state.account.me.workspace = state.account.me.workspace ?? {
        id: "ws_new",
        name: `${state.account.me.user.displayName}'s notes`,
        ownerUserId: state.account.me.user.id,
        storageUsedBytes: 0,
        storageQuotaBytes: 1_073_741_824,
      };
    }
    return "verified";
  },
};
