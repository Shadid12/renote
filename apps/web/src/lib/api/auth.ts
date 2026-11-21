import { createAuthClient } from "better-auth/client";
import type { displayNameSchema, emailSchema, passwordSchema } from "@renote/contracts";
import type { z } from "zod";
import { mocksEnabled } from "../config";
import { mockAuth } from "../mocks/auth";

const realAuth = createAuthClient({
  basePath: "/api/auth",
  fetchOptions: {
    credentials: "include",
  },
});

export interface AuthResult {
  ok: boolean;
  status: number;
  message?: string;
  code?: string;
}

function fromError(error: { status?: number; message?: string; code?: string } | null): AuthResult {
  if (!error) return { ok: true, status: 200 };
  return {
    ok: false,
    status: error.status ?? 500,
    message: error.message,
    code: error.code,
  };
}

type SignUpInput = {
  displayName: z.infer<typeof displayNameSchema>;
  email: z.infer<typeof emailSchema>;
  password: z.infer<typeof passwordSchema>;
};

export const authClient = {
  async signUp(input: SignUpInput): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.signUp(input);
    const { error } = await realAuth.signUp.email({
      name: input.displayName,
      email: input.email,
      password: input.password,
    });
    return fromError(error);
  },
  async signIn(input: { email: string; password: string }): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.signIn(input);
    const { error } = await realAuth.signIn.email({
      email: input.email,
      password: input.password,
    });
    return fromError(error);
  },
  async signOut(): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.signOut();
    const { error } = await realAuth.signOut();
    return fromError(error);
  },
  async signOutAll(): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.signOut();
    const result = await realAuth.$fetch("/revoke-sessions", { method: "POST" });
    return fromError(result.error);
  },
  async sendVerificationEmail(email: string): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.sendVerification(email);
    const { error } = await realAuth.sendVerificationEmail({
      email,
      callbackURL: "/verify-email",
    });
    return fromError(error);
  },
  async requestPasswordReset(email: string): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.requestReset(email);
    const { error } = await realAuth.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
    });
    return fromError(error);
  },
  async resetPassword(input: { token: string; newPassword: string }): Promise<AuthResult> {
    if (mocksEnabled) return mockAuth.resetPassword(input);
    const { error } = await realAuth.resetPassword(input);
    return fromError(error);
  },
};
