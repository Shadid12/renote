import { Hono, type Handler } from 'hono';
import { z } from 'zod';
import type { EditorNode } from '../../../packages/editor-schema';
import type { AppContext } from './context';
import { access, capabilities, requireOwner } from '../../../packages/permissions';
import { enqueueEmail } from '../../../packages/auth';
import { documentSnapshot, fail, hash, id, internal, iso, now, one, rate, rows, stmt } from './util';

export const sharing=new Hono<AppContext>();
const invite=z.object({email:z.string().trim().email().transform(s=>s.toLowerCase()),role:z.enum(['viewer','editor'])});
interface Invitation {id:string;page_id:string;email:string;role:'viewer'|'editor';state:string;expires_at:number;accepted_by:string|null;inviter_id:string}
sharing.get('/pages/:pageId/access',async c=>{
  const a=c.get('actor'),f=await access(c.env,a,c.req.param('pageId'));
  const grants=f.role==='owner'?await rows(c.env.DB,`SELECT g.page_id AS sourcePageId,p.title AS sourceTitle,g.user_id AS userId,g.role,u.name AS displayName,CASE WHEN g.page_id=? THEN 'direct' ELSE 'inherited' END AS source FROM grants g JOIN user u ON u.id=g.user_id JOIN pages p ON p.id=g.page_id WHERE g.page_id IN (${f.chain.map(()=>'?').join(',')})`,c.req.param('pageId'),...f.chain.map(p=>p.id)):[];
  return c.json({data:{capabilities:capabilities(f.role,f.page.kind),grants}});
});
sharing.get('/pages/:pageId/invitations',async c=>{
  const p=c.req.param('pageId'),f=await access(c.env,c.get('actor'),p);requireOwner(f.role);
  const result=await rows<Invitation>(c.env.DB,'SELECT id,page_id,email,role,state,expires_at,accepted_by,inviter_id FROM invitations WHERE page_id=? ORDER BY created_at DESC LIMIT 100',p);
  return c.json({data:result.map(x=>({id:x.id,pageId:x.page_id,email:x.email,role:x.role,state:x.state==='pending'&&x.expires_at<now()?'expired':x.state,expiresAt:iso(x.expires_at)}))});
});
sharing.post('/pages/:pageId/invitations',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),b=invite.parse(await c.req.json()),f=await access(c.env,a,p);requireOwner(f.role);
  if(f.page.kind==='database_row')fail(422,'VALIDATION_ERROR','Share the database instead.');
  await rate(c.env.DB,`invite:${a.id}`,50,86400);
  const token=id()+id(),invitationId=id(),expires=now()+7*86400000;
  await stmt(c.env.DB,'INSERT INTO invitations(id,page_id,inviter_id,email,role,digest,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)',invitationId,p,a.id,b.email,b.role,await hash(token),expires,now()).run();
  await enqueueEmail(c.env,b.email,`${a.name} invited you to Renote`,`${a.name} invited you as ${b.role} to ${f.page.title||'Untitled'}.\nAccept within seven days: ${c.env.APP_ORIGIN}/invite/${token}`);
  return c.json({data:{id:invitationId,state:'pending',expiresAt:iso(expires)}},201);
});
sharing.get('/invitations/lookup',async c=>{
  const token=c.req.query('token')??'',inv=await one<Invitation>(c.env.DB,'SELECT * FROM invitations WHERE digest=?',await hash(token));
  if(!inv||inv.state!=='pending'||inv.expires_at<now())fail(404,'NOT_FOUND','Invitation unavailable.');
  const page=await one<{title:string}>(c.env.DB,'SELECT title FROM pages WHERE id=?',inv.page_id);
  const actor=c.get('actor');
  return c.json({data:{id:inv.id,title:page?.title??'Untitled',role:inv.role,expiresAt:iso(inv.expires_at),...(actor?{matchesEmail:inv.email===actor.email.toLowerCase()}:{})}});
});
sharing.post('/invitations/accept',async c=>{
  const a=c.get('actor'),b=z.object({token:z.string().min(1).max(200)}).parse(await c.req.json()),inv=await one<Invitation>(c.env.DB,'SELECT * FROM invitations WHERE digest=?',await hash(b.token));
  if(!inv||inv.email!==a.email.toLowerCase())fail(404,'NOT_FOUND','Invitation unavailable for this account.');
  if(inv.state==='accepted'&&inv.accepted_by===a.id) {await access(c.env,a,inv.page_id);return c.json({data:{pageId:inv.page_id,state:'accepted'}});}
  if(inv.state!=='pending'||inv.expires_at<now())fail(404,'NOT_FOUND','Invitation unavailable.');
  const f=await access(c.env,{id:inv.inviter_id},inv.page_id);requireOwner(f.role);
  await c.env.DB.batch([
    stmt(c.env.DB,"UPDATE invitations SET state='accepted',accepted_by=? WHERE id=? AND state='pending'",a.id,inv.id),
    stmt(c.env.DB,"INSERT INTO grants(page_id,user_id,role) SELECT page_id,accepted_by,role FROM invitations WHERE id=? AND state='accepted' AND accepted_by=? ON CONFLICT(page_id,user_id) DO UPDATE SET role=CASE WHEN grants.role='editor' THEN 'editor' ELSE excluded.role END",inv.id,a.id),
    stmt(c.env.DB,'UPDATE workspaces SET revision=revision+1 WHERE id=?',f.page.workspace_id),
  ]);
  return c.json({data:{pageId:inv.page_id,state:'accepted'}});
});
for(const action of ['revoke','resend'] as const) {
  const handler:Handler<AppContext>=async c=>{
    const inv=await one<Invitation>(c.env.DB,'SELECT * FROM invitations WHERE id=?',c.req.param('invitationId'));
    if(!inv)fail(404,'NOT_FOUND','Invitation unavailable.');
    const a=c.get('actor'),f=await access(c.env,a,inv.page_id);requireOwner(f.role);
    if(inv.state==='accepted')fail(409,'CONFLICT','Manage the accepted grant instead.');
    if(action==='revoke') await stmt(c.env.DB,"UPDATE invitations SET state='revoked' WHERE id=?",inv.id).run();
    else {
      await rate(c.env.DB,`invite:${a.id}`,50,86400);
      const token=id()+id();await stmt(c.env.DB,"UPDATE invitations SET digest=?,expires_at=?,state='pending' WHERE id=?",await hash(token),now()+7*86400000,inv.id).run();
      await enqueueEmail(c.env,inv.email,`${a.name} invited you to Renote`,`${f.page.title||'Untitled'} (${inv.role}): ${c.env.APP_ORIGIN}/invite/${token}`);
    }
    return c.json({data:{ok:true}});
  };
  if(action==='revoke')sharing.delete('/invitations/:invitationId',handler);else sharing.post('/invitations/:invitationId/resend',handler);
}
for(const method of ['patch','delete'] as const)sharing[method]('/pages/:pageId/grants/:userId',async c=>{
  const p=c.req.param('pageId'),u=c.req.param('userId'),f=await access(c.env,c.get('actor'),p);requireOwner(f.role);
  if(f.page.kind==='database_row')fail(422,'VALIDATION_ERROR','Rows inherit access.');
  const q=method==='delete'?stmt(c.env.DB,'DELETE FROM grants WHERE page_id=? AND user_id=?',p,u):stmt(c.env.DB,'UPDATE grants SET role=? WHERE page_id=? AND user_id=?',z.object({role:z.enum(['viewer','editor'])}).parse(await c.req.json()).role,p,u);
  await c.env.DB.batch([q,stmt(c.env.DB,'UPDATE workspaces SET revision=revision+1 WHERE id=?',f.page.workspace_id),stmt(c.env.DB,'INSERT INTO audit(id,actor_id,action,resource_id,created_at) VALUES(?,?,?,?,?)',id(),c.get('actor').id,`grant.${method}`,p,now())]);
  return c.json({data:{ok:true}});
});

interface PublicLinkRow { page_id: string; digest: string }

/** Anyone with the secret can read this note. Descendants, databases, and files stay private. */
function publicDocument(document: EditorNode): EditorNode {
  function visit(node: EditorNode): EditorNode {
    if (node.type === 'pageLink' || node.type === 'databaseView') {
      return { type: 'paragraph', content: [{ type: 'text', text: 'This linked page is not part of the public note.' }] };
    }
    if (node.type === 'image' || node.type === 'file' || node.type === 'audio') {
      const label = node.type === 'image' ? 'picture' : node.type === 'audio' ? 'recording' : 'file';
      return { type: 'paragraph', content: [{ type: 'text', text: `A private ${label} was removed from this public view.` }] };
    }
    return { ...node, content: node.content?.map(visit) };
  }
  return visit(document);
}

sharing.get('/pages/:pageId/public-link', async c => {
  const p = c.req.param('pageId'), f = await access(c.env, c.get('actor'), p); requireOwner(f.role);
  if (f.page.kind !== 'note') return c.json({ data: { enabled: false, url: null } });
  const link = await one<PublicLinkRow>(c.env.DB, 'SELECT page_id,digest FROM public_links WHERE page_id=?', p);
  const token = c.get('publicLinkToken');
  return c.json({ data: { enabled: !!link, url: link && token ? `${c.env.APP_ORIGIN}/p/${token}` : null } });
});

sharing.put('/pages/:pageId/public-link', async c => {
  const a = c.get('actor'), p = c.req.param('pageId'), f = await access(c.env, a, p); requireOwner(f.role);
  if (f.page.kind !== 'note') fail(422, 'VALIDATION_ERROR', 'Only notes can be published.');
  const enabled = z.object({ enabled: z.boolean() }).strict().parse(await c.req.json()).enabled;
  if (!enabled) {
    c.set('publicLinkToken', '');
    await c.env.DB.batch([
      stmt(c.env.DB, 'DELETE FROM public_links WHERE page_id=?', p),
      stmt(c.env.DB, 'INSERT INTO audit(id,actor_id,action,resource_id,created_at) VALUES(?,?,?,?,?)', id(), a.id, 'public_link.disable', p, now()),
    ]);
    return c.json({ data: { enabled: false, url: null } });
  }
  const token = id().replaceAll('-', '') + id().replaceAll('-', '');
  await c.env.DB.batch([
    stmt(c.env.DB, 'INSERT INTO public_links(page_id,digest,created_by,created_at) VALUES(?,?,?,?) ON CONFLICT(page_id) DO UPDATE SET digest=excluded.digest,created_by=excluded.created_by,created_at=excluded.created_at', p, await hash(token), a.id, now()),
    stmt(c.env.DB, 'INSERT INTO audit(id,actor_id,action,resource_id,created_at) VALUES(?,?,?,?,?)', id(), a.id, 'public_link.enable', p, now()),
  ]);
  c.set('publicLinkToken', token);
  return c.json({ data: { enabled: true, url: `${c.env.APP_ORIGIN}/p/${token}` } });
});

export async function publicPage(env: AppContext['Bindings'], token: string) {
  if (!token || token.length > 80) fail(404, 'NOT_FOUND', 'This public page is unavailable.');
  const link = await one<PublicLinkRow>(env.DB, 'SELECT page_id,digest FROM public_links WHERE digest=?', await hash(token));
  if (!link) fail(404, 'NOT_FOUND', 'This public page is unavailable.');
  const page = await one<{ title: string; icon: string | null; updated_at: number; kind: string; deleted_at: number | null; parent_id: string | null }>(env.DB, 'SELECT title,icon,updated_at,kind,deleted_at,parent_id FROM pages WHERE id=?', link.page_id);
  if (!page || page.kind !== 'note' || page.deleted_at) fail(404, 'NOT_FOUND', 'This public page is unavailable.');
  let parent = page.parent_id;
  for (let depth = 0; parent && depth < 21; depth += 1) {
    const ancestor = await one<{ parent_id: string | null; deleted_at: number | null }>(env.DB, 'SELECT parent_id,deleted_at FROM pages WHERE id=?', parent);
    if (!ancestor || ancestor.deleted_at) fail(404, 'NOT_FOUND', 'This public page is unavailable.');
    parent = ancestor.parent_id;
  }
  if (!(await internal(env, link.page_id, '/initialize')).ok) fail(503, 'DEPENDENCY_UNAVAILABLE', 'This public page is unavailable.');
  const snapshot = await documentSnapshot(env, link.page_id);
  const source = snapshot.document as EditorNode;
  return { title: page.title, icon: page.icon, updatedAt: iso(page.updated_at), document: { type: 'doc' as const, content: publicDocument(source).content ?? [] } };
}
