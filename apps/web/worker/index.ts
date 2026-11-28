import { hashSecret, readStore, writeStore, type AccountKv, type StoredAccount } from "./accounts";
import { sendEmail, signInMessage, verificationMessage } from "./email";

interface Env {
  API?: { fetch(request: Request): Promise<Response> };
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  APP_ORIGIN?: string;
  ACCOUNTS?: AccountKv;
}

const GENERIC = "If an account can receive that email, we sent instructions. Check your inbox.";
const FROM_FALLBACK = "Renote <noreply@nomelo.io>";
const SESSION_COOKIE = "renote_session";
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (env.API && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/collab/'))) {
      const response = await env.API.fetch(request);
      // Better Auth clears its own cookie. Also drop the provisional worker
      // cookie so a refresh cannot restore the session this request just ended.
      if (request.method === "POST" && url.pathname === "/api/auth/sign-out" && response.ok) {
        const headers = new Headers(response.headers);
        headers.append("Set-Cookie", clearCookie(request));
        return new Response(response.body, { status: response.status, headers });
      }
      return response;
    }
    if (request.method === "GET" && url.pathname === "/api/health") return json({ data: { ok: true } });
    if (request.method === "POST" && url.pathname === "/api/v1/auth/signup") return signup(request, env);
    if (request.method === "POST" && url.pathname === "/api/v1/auth/sign-in") return signIn(request, env);
    if (request.method === "POST" && url.pathname === "/api/v1/auth/verify") return verify(request, env);
    if (request.method === "POST" && url.pathname === "/api/v1/auth/send-verification") return sendVerification(request, env);
    if (request.method === "GET" && url.pathname === "/api/v1/me") return me(request, env);
    if (request.method === "POST" && url.pathname === "/api/auth/sign-out") return signOut(request, env);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/collab/")) {
      return error(503, "DEPENDENCY_UNAVAILABLE", "The Renote API is not configured in this frontend worker.");
    }
    return new Response("Not found", { status: 404 });
  },
};

async function signup(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!isEmail(email) || displayName.length < 1 || displayName.length > 80 || password.length < 12 || password.length > 128) {
    return error(422, "VALIDATION_ERROR", "Check the name, email, and password.");
  }

  const store = await readStore(env.ACCOUNTS);
  if (!store.accounts.some((account) => account.email === email)) {
    store.accounts.push({
      id: crypto.randomUUID(),
      email,
      displayName,
      passwordHash: await hashSecret(password),
      verified: false,
      theme: "system",
    });
    await writeStore(env.ACCOUNTS, store);
  }

  try {
    await issueVerification(env, request, email);
  } catch (cause) {
    return mailError(cause);
  }
  return json({ data: { ok: true, message: GENERIC } });
}

async function signIn(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const store = await readStore(env.ACCOUNTS);
  const account = store.accounts.find((item) => item.email === email);
  const hash = await hashSecret(password);
  if (!account || account.passwordHash !== hash) {
    return error(401, "UNAUTHENTICATED", "Email or password is incorrect.");
  }
  if (!account.verified) {
    return error(403, "FORBIDDEN", "Verify your email before signing in.");
  }

  const sessionId = crypto.randomUUID();
  store.sessions[sessionId] = account.email;
  await writeStore(env.ACCOUNTS, store);

  try {
    await deliver(env, email, signInMessage(originOf(request, env)));
  } catch (cause) {
    delete store.sessions[sessionId];
    await writeStore(env.ACCOUNTS, store);
    return mailError(cause);
  }

  return json(
    { data: { ok: true, message: "Signed in. A confirmation email is on its way." } },
    200,
    { "Set-Cookie": sessionCookie(sessionId, request) },
  );
}

async function sendVerification(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  if (!isEmail(email)) return json({ data: { ok: true, message: GENERIC } });

  const store = await readStore(env.ACCOUNTS);
  const account = store.accounts.find((item) => item.email === email);
  const wait = Math.ceil(((store.resendAfter[email] ?? 0) - Date.now()) / 1000);
  if (wait > 0) {
    return error(429, "RATE_LIMITED", "Wait a minute before requesting another email.", { "Retry-After": String(wait) });
  }
  if (!account || account.verified) return json({ data: { ok: true, message: GENERIC } });

  store.resendAfter[email] = Date.now() + RESEND_COOLDOWN_MS;
  await writeStore(env.ACCOUNTS, store);
  try {
    await issueVerification(env, request, email);
  } catch (cause) {
    return mailError(cause);
  }
  return json({ data: { ok: true, message: GENERIC } });
}

async function verify(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const token = typeof body.token === "string" ? body.token : "";
  const store = await readStore(env.ACCOUNTS);
  const key = await tokenKey("verify", token);
  const record = key ? store.tokens[key] : undefined;
  if (!record || record.purpose !== "verify" || record.expiresAt < Date.now()) {
    return error(400, "VALIDATION_ERROR", "This verification link is invalid or already used.");
  }
  delete store.tokens[key!];
  const account = store.accounts.find((item) => item.email === record.email);
  if (!account) return error(400, "VALIDATION_ERROR", "This verification link is invalid or already used.");
  account.verified = true;
  await writeStore(env.ACCOUNTS, store);
  return json({ data: { ok: true } });
}

async function me(request: Request, env: Env): Promise<Response> {
  const store = await readStore(env.ACCOUNTS);
  const account = accountFromCookie(request, store.sessions, store.accounts);
  if (!account) return error(401, "UNAUTHENTICATED", "Sign in to continue.");
  return json({
    data: {
      user: {
        id: account.id,
        email: account.email,
        displayName: account.displayName,
        emailVerified: account.verified,
      },
      workspace: account.verified
        ? {
            id: `ws_${account.id}`,
            name: `${account.displayName}'s notes`,
            ownerUserId: account.id,
            storageUsedBytes: 0,
            storageQuotaBytes: 1_073_741_824,
          }
        : null,
      provisioning: account.verified
        ? { status: "ready" }
        : { status: "pending", message: "Verify your email to open your workspace." },
      preferences: { theme: account.theme, lastPageId: null },
    },
  });
}

async function signOut(request: Request, env: Env): Promise<Response> {
  const sessionId = readCookie(request, SESSION_COOKIE);
  if (sessionId) {
    const store = await readStore(env.ACCOUNTS);
    delete store.sessions[sessionId];
    await writeStore(env.ACCOUNTS, store);
  }
  return json({ data: { ok: true } }, 200, { "Set-Cookie": clearCookie(request) });
}

async function issueVerification(env: Env, request: Request, email: string): Promise<void> {
  const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
  const store = await readStore(env.ACCOUNTS);
  store.tokens[await tokenKey("verify", token)] = {
    email,
    purpose: "verify",
    expiresAt: Date.now() + VERIFY_TTL_MS,
  };
  await writeStore(env.ACCOUNTS, store);
  await deliver(env, email, verificationMessage(originOf(request, env), token));
}

async function deliver(env: Env, to: string, message: { subject: string; text: string; html: string }): Promise<void> {
  if (!env.RESEND_API_KEY) throw new Error("Email is not configured.");
  await sendEmail(env.RESEND_API_KEY, env.RESEND_FROM || FROM_FALLBACK, { to, ...message });
}

async function tokenKey(purpose: string, token: string): Promise<string> {
  if (!token) return "";
  return `${purpose}:${await hashSecret(token)}`;
}

function accountFromCookie(request: Request, sessions: Record<string, string>, accounts: StoredAccount[]): StoredAccount | undefined {
  const sessionId = readCookie(request, SESSION_COOKIE);
  const email = sessionId ? sessions[sessionId] : undefined;
  return email ? accounts.find((account) => account.email === email) : undefined;
}

function sessionCookie(value: string, request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=1209600${secure}`;
}

function clearCookie(request: Request): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function originOf(request: Request, env: Env): string {
  return env.APP_ORIGIN || new URL(request.url).origin;
}

function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isEmail(value: string): boolean {
  return value.length >= 3 && value.length <= 320 && value.includes("@") && !value.includes(" ");
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

function error(status: number, code: string, message: string, headers: HeadersInit = {}): Response {
  return json({ error: { code, message, requestId: crypto.randomUUID() } }, status, headers);
}

function mailError(cause: unknown): Response {
  const detail = cause instanceof Error ? cause.message : "Email could not be sent.";
  return error(503, "DEPENDENCY_UNAVAILABLE", detail);
}
