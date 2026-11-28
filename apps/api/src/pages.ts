import { Hono } from 'hono';
import { z } from 'zod';
import { createPageSchema, updatePageSchema, movePreviewRequestSchema, moveRequestSchema, restoreRequestSchema } from '@renote/contracts';
import type { AppContext } from './context';
import type { Actor, Env, PageRow } from './env';
import { access, capabilities, readable, requireEdit, requireOwner, type Role } from '../../../packages/permissions';
import { provision } from '../../../packages/auth';
import { ApiError, fail, id, internal, iso, now, one, rows, stmt } from './util';

export async function detail(env: Env, actor: Actor, pageId: string, trash = false) {
  const { page: p, role, chain } = await access(env, actor, pageId, trash);
  const breadcrumbs = [];
  for (const ancestor of [...chain].reverse()) if (await readable(env, actor, ancestor.id)) breadcrumbs.push({ id: ancestor.id, title: ancestor.title, kind: ancestor.kind, icon: ancestor.icon });
  return { id: p.id, workspaceId: p.workspace_id, parentId: p.parent_id, kind: p.kind, title: p.title, icon: p.icon, position: String(p.position), depth: chain.length, hasChildren: !!await one(env.DB, "SELECT id FROM pages WHERE parent_id=? AND deleted_at IS NULL AND kind<>'database_row' LIMIT 1", p.id), favorite: !!await one(env.DB, 'SELECT page_id FROM favorites WHERE user_id=? AND page_id=?', actor.id, p.id), lifecycle: p.deleted_at ? 'trashed' as const : 'active' as const, updatedAt: iso(p.updated_at), revision: p.revision, capabilities: capabilities(role, p.kind), breadcrumbs, fullWidth: !!p.full_width, schemaVersion: p.schema_version, documentGeneration: p.generation, createdAt: iso(p.created_at), creatorId: p.creator_id };
}

export async function createPage(env: Env, actor: Actor, input: { parentId: string | null; kind: PageRow['kind']; title?: string; icon?: string | null }, pageId = id()) {
  let workspaceId: string;
  if (input.parentId) {
    const a = await access(env, actor, input.parentId); requireEdit(a.role);
    if (a.page.kind !== (input.kind === 'database_row' ? 'database' : 'note')) fail(422, 'VALIDATION_ERROR', 'Invalid parent kind.');
    if (a.chain.length >= 20) fail(422, 'LIMIT_EXCEEDED', 'Maximum page depth reached.');
    workspaceId = a.page.workspace_id;
  } else {
    if (input.kind === 'database_row') fail(422, 'VALIDATION_ERROR', 'Rows require a database.');
    workspaceId = (await provision(env, actor))!.id;
  }
  const count = await one<{ n: number }>(env.DB, 'SELECT count(*) n FROM pages WHERE workspace_id=?', workspaceId);
  if ((count?.n ?? 0) >= 5000) fail(422, 'LIMIT_EXCEEDED', 'Workspace page quota reached.');
  const t = now();
  const queries = [stmt(env.DB, 'INSERT OR IGNORE INTO pages(id,workspace_id,parent_id,kind,title,icon,position,creator_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)', pageId, workspaceId, input.parentId, input.kind, input.title ?? '', input.icon ?? null, t, actor.id, t, t), stmt(env.DB, 'INSERT OR IGNORE INTO projections(page_id,title) VALUES(?,?)', pageId, input.title ?? ''), stmt(env.DB, 'UPDATE workspaces SET revision=revision+1 WHERE id=?', workspaceId)];
  if (input.kind === 'database') {
    for (const [position, [type, name]] of [['title','Name'],['created_time','Created time'],['updated_time','Last edited time']].entries()) queries.push(stmt(env.DB, 'INSERT OR IGNORE INTO properties(id,database_id,name,type,position) VALUES(?,?,?,?,?)', `${pageId}_${type}`, pageId, name, type, position));
    queries.push(stmt(env.DB, "INSERT OR IGNORE INTO views(id,database_id,name,is_default) VALUES(?,?,'Table',1)", `${pageId}_default`, pageId));
  }
  await env.DB.batch(queries);
  return detail(env, actor, pageId);
}

export async function initialize(env: Env, pageId: string) {
  const r = await internal(env, pageId, '/initialize');
  if (r.ok) await stmt(env.DB, 'UPDATE pages SET initialized=1 WHERE id=?', pageId).run();
  return r.ok;
}

export const pages = new Hono<AppContext>();
pages.get('/me', async c => {
  const a = c.get('actor'), ws = (await provision(c.env, a))!;
  const user = await one<{ theme: string }>(c.env.DB, 'SELECT theme FROM user WHERE id=?', a.id);
  const usage = await one<{ n: number }>(c.env.DB, "SELECT coalesce(sum(size),0) n FROM assets WHERE workspace_id=? AND state='ready'", ws.id);
  return c.json({ data: { user: { id: a.id, email: a.email, displayName: a.name, emailVerified: true }, workspace: { id: ws.id, name: ws.name, ownerUserId: ws.owner_id, storageUsedBytes: usage?.n ?? 0, storageQuotaBytes: ws.quota }, provisioning: { status: 'ready' }, preferences: { theme: user?.theme ?? 'system', lastPageId: null } } });
});
pages.patch('/me', async c => {
  const b = z.object({ displayName: z.string().trim().min(1).max(80).optional(), theme: z.enum(['system','light','dark']).optional() }).strict().parse(await c.req.json());
  await stmt(c.env.DB, 'UPDATE user SET name=coalesce(?,name),theme=coalesce(?,theme),updatedAt=? WHERE id=?', b.displayName ?? null, b.theme ?? null, now(), c.get('actor').id).run();
  return c.json({ data: { ok: true } });
});
async function list(env: Env, actor: Actor, sql: string, args: unknown[], trash = false) {
  const result = [];
  for (const p of await rows<PageRow>(env.DB, sql, ...args)) {
    try { const d = await detail(env, actor, p.id, trash); result.push(trash ? { ...d, deletedAt: iso(p.deleted_at!), purgeAt: iso(p.deleted_at! + 30*86400000), originalParentId: p.parent_id, originalParentLive: !p.parent_id || await readable(env, actor, p.parent_id), sharingResumes: true } : d); }
    catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  }
  return result;
}
pages.get('/tree', async c => {
  const a = c.get('actor'), parent = c.req.query('parentId') || null;
  let ws: string;
  if (parent) ws = (await access(c.env, a, parent)).page.workspace_id; else ws = (await provision(c.env,a))!.id;
  return c.json({ data: await list(c.env,a,"SELECT * FROM pages WHERE workspace_id=? AND parent_id IS ? AND deleted_at IS NULL AND kind<>'database_row' ORDER BY position,id LIMIT 100",[ws,parent]) });
});
pages.get('/workspaces/:workspaceId/tree', async c => {
  const a = c.get('actor'), parent = c.req.query('parentId') || null, ws = c.req.param('workspaceId');
  if (parent) { if ((await access(c.env,a,parent)).page.workspace_id !== ws) fail(404,'NOT_FOUND','Workspace unavailable.'); }
  else if (!await one(c.env.DB,'SELECT id FROM workspaces WHERE id=? AND owner_id=?',ws,a.id)) fail(404,'NOT_FOUND','Workspace unavailable.');
  return c.json({ data: await list(c.env,a,"SELECT * FROM pages WHERE workspace_id=? AND parent_id IS ? AND deleted_at IS NULL AND kind<>'database_row' ORDER BY position,id LIMIT 100",[ws,parent]) });
});
for (const kind of ['favorites','recent','shared','trash'] as const) pages.get(`/${kind}`, async c => {
  const a = c.get('actor');
  const sql = kind === 'favorites' ? 'SELECT p.* FROM pages p JOIN favorites f ON f.page_id=p.id WHERE f.user_id=? ORDER BY p.updated_at DESC LIMIT 100' : kind === 'recent' ? 'SELECT p.* FROM pages p JOIN recents r ON r.page_id=p.id WHERE r.user_id=? ORDER BY r.opened_at DESC LIMIT 100' : kind === 'shared' ? 'SELECT p.* FROM pages p JOIN grants g ON g.page_id=p.id WHERE g.user_id=? ORDER BY p.updated_at DESC LIMIT 100' : 'SELECT p.* FROM pages p JOIN workspaces w ON w.id=p.workspace_id WHERE w.owner_id=? AND p.deleted_at IS NOT NULL ORDER BY p.deleted_at DESC LIMIT 100';
  return c.json({ data: await list(c.env,a,sql,[a.id],kind==='trash') });
});
pages.post('/pages', async c => {
  const b = createPageSchema.parse(await c.req.json());
  return c.json({ data: await createPage(c.env,c.get('actor'),b,c.get('operationId') || id()) },201);
});
pages.get('/pages/:pageId', async c => {
  const a = c.get('actor'), pageId = c.req.param('pageId');
  const d = await detail(c.env,a,pageId);
  await stmt(c.env.DB,'INSERT INTO recents(user_id,page_id,opened_at) VALUES(?,?,?) ON CONFLICT(user_id,page_id) DO UPDATE SET opened_at=excluded.opened_at',a.id,pageId,now()).run();
  return c.json({ data: d });
});
pages.patch('/pages/:pageId', async c => {
  const a=c.get('actor'), p=c.req.param('pageId'), b=updatePageSchema.parse(await c.req.json()), found=await access(c.env,a,p); requireEdit(found.role);
  if (found.page.revision!==b.expectedRevision) throw new ApiError(409,'CONFLICT','Page changed.',{ latest: await detail(c.env,a,p), attempted:b });
  await c.env.DB.batch([stmt(c.env.DB,'UPDATE pages SET title=coalesce(?,title),icon=CASE WHEN ? THEN ? ELSE icon END,full_width=coalesce(?,full_width),revision=revision+1,updated_at=? WHERE id=? AND revision=?',b.title??null,Object.hasOwn(b,'icon')?1:0,b.icon??null,b.fullWidth===undefined?null:Number(b.fullWidth),now(),p,b.expectedRevision),stmt(c.env.DB,'INSERT INTO projections(page_id,title) SELECT id,title FROM pages WHERE id=? ON CONFLICT(page_id) DO UPDATE SET title=excluded.title',p)]);
  return c.json({ data: await detail(c.env,a,p) });
});
for (const method of ['put','delete'] as const) pages[method]('/favorites/:pageId',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'); await access(c.env,a,p);
  await (method==='put'?stmt(c.env.DB,'INSERT OR IGNORE INTO favorites(user_id,page_id) VALUES(?,?)',a.id,p):stmt(c.env.DB,'DELETE FROM favorites WHERE user_id=? AND page_id=?',a.id,p)).run();
  return c.json({data:await detail(c.env,a,p)});
});
pages.post('/pages/:pageId/move-preview',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),b=movePreviewRequestSchema.parse(await c.req.json()),found=await access(c.env,a,p); requireOwner(found.role);
  await validateMove(c.env,a,found.page,b.destinationParentId);
  const w=await one<{revision:number}>(c.env.DB,'SELECT revision FROM workspaces WHERE id=?',found.page.workspace_id),token=id(),expires=now()+300000;
  await stmt(c.env.DB,'INSERT INTO move_previews(token,page_id,actor_id,destination,before_id,workspace_revision,expires_at) VALUES(?,?,?,?,?,?,?)',token,p,a.id,b.destinationParentId,b.beforePageId??null,w!.revision,expires).run();
  const users=await rows<{id:string;name:string}>(c.env.DB,'SELECT DISTINCT u.id,u.name FROM user u JOIN grants g ON g.user_id=u.id JOIN pages p ON p.id=g.page_id WHERE p.workspace_id=?',found.page.workspace_id);
  const changes=[];
  const subtree = await rows<{id:string}>(c.env.DB,'WITH RECURSIVE sub AS (SELECT id FROM pages WHERE id=? UNION ALL SELECT p.id FROM pages p JOIN sub s ON p.parent_id=s.id) SELECT id FROM sub',p);
  for(const u of users) {
    const before:Record<string,string|null>={}; for(const child of subtree) { try { before[child.id]=(await access(c.env,{id:u.id},child.id)).role; } catch { before[child.id]=null; } }
    // Simulate inheritance without mutating stored hierarchy.
    for(const child of subtree) {
      const chain=(await import('../../../packages/permissions')).ancestors;
      const current=await chain(c.env.DB,child.id); const cut=current.findIndex(x=>x.id===p); const afterChain=current.slice(0,cut+1);
      if(b.destinationParentId) afterChain.push(...await chain(c.env.DB,b.destinationParentId));
      const gs=await rows<{role:string}>(c.env.DB,`SELECT role FROM grants WHERE user_id=? AND page_id IN (${afterChain.map(()=>'?').join(',')})`,u.id,...afterChain.map(x=>x.id));
      const after=gs.some(g=>g.role==='editor')?'editor':gs.length?'viewer':null;
      if(before[child.id]!==after) changes.push({userId:u.id,displayName:u.name,before:before[child.id],after,pageId:child.id});
    }
  }
  return c.json({data:{previewToken:token,sourceRevision:w!.revision,destinationRevision:w!.revision,expiresAt:iso(expires),changes,valid:true}});
});
async function validateMove(env:Env,a:Actor,p:PageRow,parent:string|null) {
  if(p.kind==='database_row') fail(422,'VALIDATION_ERROR','Rows cannot move to another parent.');
  if(parent) { const d=await access(env,a,parent); if(d.page.workspace_id!==p.workspace_id||d.page.kind!=='note'||d.chain.some(x=>x.id===p.id)) fail(422,'VALIDATION_ERROR','Invalid move destination.');
    const depth=await one<{n:number}>(env.DB,'WITH RECURSIVE sub AS (SELECT id,1 n FROM pages WHERE id=? UNION ALL SELECT p.id,s.n+1 FROM pages p JOIN sub s ON p.parent_id=s.id) SELECT max(n) n FROM sub',p.id);
    if(d.chain.length+(depth?.n??1)>20) fail(422,'LIMIT_EXCEEDED','Maximum depth exceeded.');
  }
}
pages.post('/pages/:pageId/move',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),b=moveRequestSchema.parse(await c.req.json()),f=await access(c.env,a,p); requireOwner(f.role); await validateMove(c.env,a,f.page,b.destinationParentId);
  const preview=await one<{workspace_revision:number;expires_at:number;destination:string|null;before_id:string|null}>(c.env.DB,'SELECT * FROM move_previews WHERE token=? AND page_id=? AND actor_id=?',b.previewToken,p,a.id);
  const w=await one<{revision:number}>(c.env.DB,'SELECT revision FROM workspaces WHERE id=?',f.page.workspace_id);
  if(!preview||preview.expires_at<now()||preview.workspace_revision!==w!.revision||preview.destination!==b.destinationParentId||preview.before_id!==(b.beforePageId??null)) fail(409,'CONFLICT','Refresh the move preview.');
  const siblings=await rows<{id:string}>(c.env.DB,'SELECT id FROM pages WHERE workspace_id=? AND parent_id IS ? AND id<>? ORDER BY position,id',f.page.workspace_id,b.destinationParentId,p);
  const index=b.beforePageId?siblings.findIndex(x=>x.id===b.beforePageId):siblings.length;
  if(index<0) fail(422,'VALIDATION_ERROR','Invalid sibling.'); siblings.splice(index,0,{id:p});
  await c.env.DB.batch([stmt(c.env.DB,'UPDATE pages SET parent_id=?,revision=revision+1,updated_at=? WHERE id=?',b.destinationParentId,now(),p),...siblings.map((x,i)=>stmt(c.env.DB,'UPDATE pages SET position=? WHERE id=?',i,x.id)),stmt(c.env.DB,'UPDATE workspaces SET revision=revision+1 WHERE id=?',f.page.workspace_id),stmt(c.env.DB,'DELETE FROM move_previews WHERE token=?',b.previewToken)]);
  return c.json({data:await detail(c.env,a,p)});
});
// Database editors manage rows; every other subtree deletion stays owner-only.
const requireLifecycle=(f:{role:Role;page:PageRow})=>f.page.kind==='database_row'?requireEdit(f.role):requireOwner(f.role);
/** A trashed row is reachable by anyone who can still edit its live database. */
async function lifecycleAccess(env:Env,a:Actor,p:string,trash:boolean) {
  const row=await one<PageRow>(env.DB,'SELECT * FROM pages WHERE id=?',p);
  if(row?.kind==='database_row'&&row.parent_id) { const db=await access(env,a,row.parent_id); return { page:row, role:db.role }; }
  return access(env,a,p,trash);
}
pages.post('/pages/:pageId/trash',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),f=await lifecycleAccess(c.env,a,p,false); requireLifecycle(f);
  if(f.page.deleted_at) fail(404,'NOT_FOUND','Page unavailable.');
  const before=await detail(c.env,a,p);
  const t=now(); await c.env.DB.batch([stmt(c.env.DB,'UPDATE pages SET deleted_at=?,deletion_batch=?,revision=revision+1 WHERE id=?',t,id(),p),stmt(c.env.DB,'UPDATE workspaces SET revision=revision+1 WHERE id=?',f.page.workspace_id)]);
  return c.json({data:{...before,lifecycle:'trashed',revision:before.revision+1,deletedAt:iso(t),purgeAt:iso(t+30*86400000),originalParentId:f.page.parent_id,originalParentLive:true,sharingResumes:true}});
});
pages.post('/pages/:pageId/restore',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),b=restoreRequestSchema.parse(await c.req.json()),f=await lifecycleAccess(c.env,a,p,true);requireLifecycle(f);
  if(f.page.kind==='database_row'&&f.page.deleted_at&&f.page.deleted_at<now()-30*86400000) fail(404,'NOT_FOUND','Page unavailable.');
  let parent=b.parentId===undefined?f.page.parent_id:b.parentId;
  if(parent&&!await readable(c.env,a,parent)) parent=null;
  if(f.page.kind==='database_row') { if(parent!==f.page.parent_id||!parent) fail(422,'VALIDATION_ERROR','Restore the database first.'); } else await validateMove(c.env,a,f.page,parent);
  await c.env.DB.batch([stmt(c.env.DB,'UPDATE pages SET deleted_at=NULL,deletion_batch=NULL,parent_id=?,revision=revision+1 WHERE id=?',parent,p),stmt(c.env.DB,'UPDATE workspaces SET revision=revision+1 WHERE id=?',f.page.workspace_id)]);
  return c.json({data:await detail(c.env,a,p)});
});
