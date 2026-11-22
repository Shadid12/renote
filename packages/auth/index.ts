import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';
import type { Env, Actor } from '../../apps/api/src/env';
import { fail, id, now, one, seal, stmt } from '../../apps/api/src/util';

export async function enqueueEmail(env: Env, to: string, subject: string, text: string) {
  const eventId = id();
  const payload = await seal(env, { to, subject, text });
  await env.DB.batch([
    stmt(env.DB, 'INSERT INTO outbox(id,kind,resource_id,payload,created_at,available_at) VALUES(?,?,?,?,?,?)', eventId, 'email', eventId, payload, now(), now()),
    stmt(env.DB, 'INSERT INTO deliveries(id,updated_at) VALUES(?,?)', eventId, now()),
  ]);
}

export function auth(env: Env) {
  return betterAuth({
    database: drizzleAdapter(drizzle(env.DB,{schema}),{provider:'sqlite',schema,transaction:false}),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_ORIGIN,
    basePath: '/api/auth',
    trustedOrigins: [env.APP_ORIGIN],
    emailAndPassword: {
      enabled: true, requireEmailVerification: true, minPasswordLength: 12, maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800, revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => { await enqueueEmail(env, user.email, 'Reset your Renote password', `Reset your password within 30 minutes:\n${url}`); },
      onPasswordReset: async ({ user }) => { await enqueueEmail(env, user.email, 'Your Renote password changed', 'Your password was changed and your sessions were revoked.'); },
    },
    emailVerification: {
      sendOnSignUp: true, expiresIn: 86400,
      sendVerificationEmail: async ({ user, url }) => { await enqueueEmail(env, user.email, 'Verify your Renote email', `Verify your email within 24 hours:\n${url}`); },
    },
    session: { expiresIn: 604800, updateAge: 86400, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 30 },
    user: { additionalFields: { theme: { type: 'string', defaultValue: 'system', input: false } } },
    databaseHooks: {
      user: { create: { before: async (user) => {
        const name = user.name.trim();
        if (!name || name.length > 80) throw new Error('Display name must be 1–80 characters.');
        return { data: { ...user, name, email: user.email.trim().toLowerCase() } };
      } } },
    },
  });
}

export async function actorFor(env: Env, request: Request): Promise<Actor> {
  const result = await auth(env).api.getSession({ headers: request.headers });
  if (!result) return fail(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  if (!result.user.emailVerified) return fail(403, 'FORBIDDEN', 'Verify your email first.');
  return { id: result.user.id, email: result.user.email, name: result.user.name, sessionId: result.session.id };
}

export async function provision(env: Env, actor: Actor) {
  const workspaceId = `ws_${actor.id}`, pageId = `welcome_${actor.id}`;
  await env.DB.batch([
    stmt(env.DB, 'INSERT OR IGNORE INTO workspaces(id,owner_id,name) VALUES(?,?,?)', workspaceId, actor.id, `${actor.name.slice(0,60)}’s notes`),
    stmt(env.DB, "INSERT OR IGNORE INTO pages(id,workspace_id,kind,title,creator_id,created_at,updated_at) VALUES(?,?,'note','Welcome',?,?,?)", pageId, workspaceId, actor.id, now(), now()),
  ]);
  return one<{ id: string; owner_id: string; name: string; quota: number }>(env.DB, 'SELECT * FROM workspaces WHERE owner_id=?', actor.id);
}
