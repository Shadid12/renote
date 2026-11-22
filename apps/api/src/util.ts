import type { Env } from './env';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export function fail(status: number, code: string, message: string): never { throw new ApiError(status, code, message); }
export const now = () => Date.now();
export const id = (): string => crypto.randomUUID();
export const iso = (value: number) => new Date(value).toISOString();
export const stmt = (db: D1Database, sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args);
export async function rows<T>(db: D1Database, sql: string, ...args: unknown[]): Promise<T[]> { return (await stmt(db, sql, ...args).all<T>()).results; }
export async function one<T>(db: D1Database, sql: string, ...args: unknown[]): Promise<T | null> { return stmt(db, sql, ...args).first<T>(); }
export async function hash(value: string | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value));
  return [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join('');
}
export function base64(value: Uint8Array): string { let s = ''; for (const b of value) s += String.fromCharCode(b); return btoa(s); }
export function bytes(value: string): Uint8Array<ArrayBuffer> { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
export async function seal(env: Env, data: unknown): Promise<string> {
  const key = await crypto.subtle.importKey('raw', bytes(env.PAYLOAD_KEY), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(data)));
  return `${base64(iv)}.${base64(new Uint8Array(cipher))}`;
}
export async function unseal<T>(env: Env, data: string): Promise<T> {
  const [iv, cipher] = data.split('.');
  const key = await crypto.subtle.importKey('raw', bytes(env.PAYLOAD_KEY), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv!) }, key, bytes(cipher!)))) as T;
}
export async function internal(env: Env, pageId: string, path: string, body?: unknown): Promise<Response> {
  return env.DOCUMENTS.get(env.DOCUMENTS.idFromName(pageId)).fetch(`https://document${path}`, {
    method: 'POST', headers: { 'x-internal-secret': env.INTERNAL_SECRET, 'content-type': 'application/json' },
    body: JSON.stringify({ pageId, ...body as object }),
  });
}
export async function documentSnapshot(env: Env, pageId: string): Promise<Record<string, unknown>> {
  const r = await internal(env, pageId, '/snapshot');
  if (!r.ok) fail(503, 'DEPENDENCY_UNAVAILABLE', 'Document is unavailable.');
  return r.json();
}
export async function event(db: D1Database, kind: string, resourceId: string, payload: unknown = {}): Promise<string> {
  const eventId = id();
  await stmt(db, 'INSERT INTO outbox(id,kind,resource_id,payload,created_at,available_at) VALUES(?,?,?,?,?,?)', eventId, kind, resourceId, JSON.stringify(payload), now(), now()).run();
  return eventId;
}
export async function rate(db: D1Database, key: string, limit: number, seconds: number) {
  const bucket = Math.floor(now() / (seconds * 1000));
  const r = await one<{ count: number }>(db, 'INSERT INTO rate_limits(key,bucket,count) VALUES(?,?,1) ON CONFLICT(key,bucket) DO UPDATE SET count=count+1 RETURNING count', key, bucket);
  if ((r?.count ?? 0) > limit) fail(429, 'RATE_LIMITED', `Try again in ${seconds} seconds.`);
}
