import type { Actor, Env, PageRow } from '../../apps/api/src/env';
import { fail, one, rows } from '../../apps/api/src/util';

export type Role = 'owner' | 'editor' | 'viewer';
export async function ancestors(db: D1Database, pageId: string): Promise<PageRow[]> {
  return rows<PageRow>(db, `WITH RECURSIVE chain AS (SELECT *,1 AS level FROM pages WHERE id=? UNION ALL SELECT p.*,c.level+1 FROM pages p JOIN chain c ON p.id=c.parent_id WHERE c.level<21) SELECT * FROM chain ORDER BY level`, pageId);
}
export async function access(env: Env, actor: Pick<Actor, 'id'>, pageId: string, trash = false): Promise<{ page: PageRow; role: Role; chain: PageRow[] }> {
  const chain = await ancestors(env.DB, pageId);
  const page = chain[0];
  if (!page) return fail(404, 'NOT_FOUND', 'Page unavailable.');
  const ws = await one<{ owner_id: string }>(env.DB, 'SELECT owner_id FROM workspaces WHERE id=?', page.workspace_id);
  const owner = ws?.owner_id === actor.id;
  if (chain.some(p => p.deleted_at !== null) && !(trash && owner)) return fail(404, 'NOT_FOUND', 'Page unavailable.');
  if (owner) return { page, role: 'owner', chain };
  const grants = await rows<{ role: Role }>(env.DB, `SELECT role FROM grants WHERE user_id=? AND page_id IN (${chain.map(() => '?').join(',')})`, actor.id, ...chain.map(p => p.id));
  const role = grants.some(g => g.role === 'editor') ? 'editor' : grants.length ? 'viewer' : null;
  if (!role) return fail(404, 'NOT_FOUND', 'Page unavailable.');
  return { page, role, chain };
}
export function requireEdit(role: Role) { if (role === 'viewer') fail(403, 'FORBIDDEN', 'Editing is not permitted.'); }
export function requireOwner(role: Role) { if (role !== 'owner') fail(403, 'FORBIDDEN', 'Only the owner can perform this action.'); }
export function capabilities(role: Role, kind: PageRow['kind']) {
  const owner = role === 'owner', edit = role !== 'viewer';
  return { role, canRead: true, canEditContent: edit, canCreateChild: edit && kind === 'note', canMove: owner && kind !== 'database_row', canTrash: owner || (edit && kind === 'database_row'), canRestore: owner || (edit && kind === 'database_row'), canPurge: owner, canShare: owner && kind !== 'database_row', canDuplicate: owner && kind === 'note', canExport: true, canFavorite: true };
}
export async function readable(env: Env, actor: Pick<Actor, 'id'>, pageId: string): Promise<boolean> {
  try { await access(env, actor, pageId); return true; } catch (e) { if (e instanceof Error && 'status' in e && e.status === 404) return false; throw e; }
}
