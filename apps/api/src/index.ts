import { Hono } from 'hono';
import { ZodError } from 'zod';
import { DurableObject } from 'cloudflare:workers';
import { auth, actorFor } from '../../../packages/auth';
import type { Env } from './env';
import type { AppContext } from './context';
import { ApiError, fail, hash, id, internal, now, one, rate, stmt } from './util';
import { pages } from './pages';
import { publicPage, sharing } from './sharing';
import { databases } from './databases';
import { assets } from './assets';
import { utilities } from './utilities';
import { documents } from './documents';
import { agent } from './agent';
import { handleQueue, scheduled } from '../../jobs/index';
export { Document } from '../../collab/document';

const app = new Hono<AppContext>();
app.use('*',async(c,next)=>{
  c.set('requestId',id());
  c.header('Cache-Control','private, no-store');c.header('X-Content-Type-Options','nosniff');
  c.header('X-Request-ID',c.get('requestId'));
  const origin=c.req.header('Origin');
  if(origin&&origin!==c.env.APP_ORIGIN) fail(403,'FORBIDDEN','Origin not allowed.');
  if(!['GET','HEAD','OPTIONS'].includes(c.req.method)&&c.req.header('Sec-Fetch-Site')==='cross-site') fail(403,'FORBIDDEN','Cross-site request denied.');
  if(c.req.path.includes('/content')&&c.req.method==='PUT') { if(Number(c.req.header('Content-Length')||0)>20971520) fail(413,'LIMIT_EXCEEDED','File exceeds 20 MB.'); }
  else if(!['GET','HEAD'].includes(c.req.method)) {
    const data=await c.req.raw.clone().arrayBuffer(); if(data.byteLength>1048576) fail(413,'LIMIT_EXCEEDED','Request too large.');
  }
  await next();
});
app.onError((error,c)=>{
  if(error instanceof ZodError) return c.json({error:{code:'VALIDATION_ERROR',message:'Invalid request.',fieldErrors:error.flatten().fieldErrors,requestId:c.get('requestId')}},422);
  const known=error instanceof ApiError;
  if(!known) console.error(JSON.stringify({event:'request_failed',requestId:c.get('requestId'),name:error.name,...(c.env.ENVIRONMENT==='test'?{message:error.message}:{})}));
  return Response.json({error:{code:known?error.code:'DEPENDENCY_UNAVAILABLE',message:known?error.message:'The service is temporarily unavailable.',details:known?error.details:undefined,requestId:c.get('requestId')}},{status:known?error.status:503,headers:{'Cache-Control':'private, no-store'}});
});
app.get('/',c=>c.redirect(new URL('/',c.env.APP_ORIGIN).href,302));
app.all('/api/auth/*',c=>auth(c.env).handler(c.req.raw));
app.get('/api/v1/public/:token',async c=>{
  await rate(c.env.DB,`public-page:${c.req.header('CF-Connecting-IP')??'unknown'}`,120,60);
  return c.json({data:await publicPage(c.env,c.req.param('token'))});
});
app.get('/api/v1/invitations/lookup',async c=>{ // public: the email link is opened before sign-in. Accept stays authenticated.
  await rate(c.env.DB,`invitation-lookup:${c.req.header('CF-Connecting-IP')??'unknown'}`,60,60);
  const token=c.req.query('token')??'';if(token.length>200)fail(404,'NOT_FOUND','Invitation unavailable.');
  const inv=await one<{id:string;page_id:string;role:string;expires_at:number;inviter_id:string}>(c.env.DB,"SELECT id,page_id,role,expires_at,inviter_id FROM invitations WHERE digest=? AND state='pending' AND expires_at>?",await hash(token),now());
  if(!inv)fail(404,'NOT_FOUND','Invitation unavailable.');
  const a=await (await import('../../../packages/permissions')).access(c.env,{id:inv.inviter_id},inv.page_id);
  if(a.role!=='owner')fail(404,'NOT_FOUND','Invitation unavailable.');
  return c.json({data:{id:inv.id,title:a.page.title,role:inv.role,expiresAt:new Date(inv.expires_at).toISOString()}});
});
app.post('/api/internal/maintenance',async c=>{
  if(!c.env.ADMIN_SECRET||c.req.header('authorization')!==`Bearer ${c.env.ADMIN_SECRET}`)fail(403,'FORBIDDEN','Forbidden.');
  for(const p of await (await import('./util')).rows<{id:string}>(c.env.DB,'SELECT id FROM pages WHERE deleted_at<? LIMIT 10',now()-30*86400000))await (await import('./utilities')).purge(c.env,p.id);
  for(const a of await (await import('./util')).rows<{id:string;object_key:string}>(c.env.DB,"SELECT id,object_key FROM assets WHERE state!='ready' AND expires_at<? LIMIT 100",now())){await c.env.FILES.delete(a.object_key);await stmt(c.env.DB,'DELETE FROM assets WHERE id=?',a.id).run();}
  await c.env.DB.batch([stmt(c.env.DB,'DELETE FROM properties WHERE deleted_at<?',now()-30*86400000),stmt(c.env.DB,'DELETE FROM move_previews WHERE expires_at<?',now()),stmt(c.env.DB,'DELETE FROM rate_limits WHERE bucket<?',Math.floor(now()/86400000)-2),stmt(c.env.DB,"UPDATE outbox SET payload='',completed_at=coalesce(completed_at,?),error=coalesce(error,'Expired') WHERE kind='email' AND created_at<?",now(),now()-86400000)]);
  const day=new Date().toISOString().slice(0,10);
  if(!await c.env.BACKUPS.head(`d1/${day}.json`))await (await import('../../jobs/index')).backupD1(c.env);
  for(const backup of await (await import('./util')).rows<{id:string;object_key:string}>(c.env.DB,'SELECT id,object_key FROM backups WHERE created_at<? LIMIT 100',now()-30*86400000)){await c.env.BACKUPS.delete(backup.object_key);await stmt(c.env.DB,'DELETE FROM backups WHERE id=?',backup.id).run();}
  return c.json({data:{ok:true}});
});
app.get('/api/internal/readiness',async c=>{
  if(!c.env.ADMIN_SECRET||c.req.header('authorization')!==`Bearer ${c.env.ADMIN_SECRET}`)fail(403,'FORBIDDEN','Forbidden.');
  const db=await one(c.env.DB,'SELECT 1 AS ok');
  return c.json({data:{db,queue:!!c.env.JOBS,files:!!c.env.FILES,backups:!!c.env.BACKUPS,auth:!!c.env.BETTER_AUTH_SECRET,email:!!c.env.RESEND_API_KEY,webhook:!!c.env.RESEND_WEBHOOK_SECRET,llm:!!c.env.LLM_API_KEY}});
});
// Compatibility with the existing frontend's provisional auth paths.
app.post('/api/v1/auth/:action',async c=>{
  const b=await c.req.json<Record<string,unknown>>(), action=c.req.param('action');
  const map:Record<string,string>={signup:'sign-up/email','sign-in':'sign-in/email','send-verification':'send-verification-email'};
  if(action==='verify') {
    const url=new URL('/api/auth/verify-email',c.env.APP_ORIGIN);url.searchParams.set('token',String(b.token??''));
    return auth(c.env).handler(new Request(url,{headers:c.req.raw.headers}));
  }
  const target=map[action];if(!target) fail(404,'NOT_FOUND','Unknown auth action.');
  const headers=new Headers(c.req.raw.headers);headers.set('content-type','application/json');
  const response=await auth(c.env).handler(new Request(new URL(`/api/auth/${target}`,c.env.APP_ORIGIN),{method:'POST',headers,body:JSON.stringify({...b,name:b.displayName??b.name,callbackURL:`${c.env.APP_ORIGIN}/verify-email`})}));
  if(!response.ok) { const error=await response.json() as {message?:string;code?:string};return Response.json({error:{message:error.message??'Authentication failed.',code:error.code??'UNAUTHENTICATED'}},{status:response.status,headers:response.headers}); }
  return Response.json({data:{ok:true,message:'If the account can receive that email, instructions have been queued.'}},{headers:response.headers});
});
app.use('/api/v1/*',async(c,next)=>{
  c.set('actor',await actorFor(c.env,c.req.raw));
  await rate(c.env.DB,`api:${c.get('actor').id}`,600,60);
  await next();
});
app.use('/api/v1/*',async(c,next)=>{
  const key=c.req.header('Idempotency-Key');
   if(!key||c.req.method!=='POST'||/\/agent$/.test(c.req.path)) return next();
  if(key.length>128) fail(422,'VALIDATION_ERROR','Idempotency key is too long.');
  const a=c.get('actor'),scoped=`${c.req.path}:${key}`,digest=await hash(await c.req.raw.clone().text());
  const old=await one<{id:string;digest:string;result:string|null;page_id:string|null;created_at:number}>(c.env.DB,'SELECT * FROM operations WHERE actor_id=? AND key=?',a.id,scoped);
  if(old) {
    if(old.digest!==digest) fail(409,'CONFLICT','Idempotency key used with different input.');
    if(old.page_id) await (await import('../../../packages/permissions')).access(c.env,a,old.page_id,true);
    if(old.result) { const result=JSON.parse(old.result) as {body:unknown;status:number};return Response.json(result.body,{status:result.status,headers:{'Cache-Control':'private, no-store'}}); }
  }
  const operationId=old?.id??id();
  if(!old) await stmt(c.env.DB,'INSERT INTO operations(id,actor_id,key,digest,type,created_at) VALUES(?,?,?,?,?,?)',operationId,a.id,scoped,digest,'request',now()).run();
  c.set('operationId',operationId);
  await next();
  if(c.res.ok) {
    const issued=c.get('publicLinkToken');
    if(issued!==undefined) {
      const published=await c.res.clone().json() as {data?:{enabled?:boolean;url?:string|null}};
      if(published.data) published.data.url=issued?`${c.env.APP_ORIGIN}/p/${issued}`:null;
      c.res=Response.json(published,{status:c.res.status,headers:c.res.headers});
    }
    const body=await c.res.clone().json() as {data?:{id?:string;page?:{id:string}}};
    const pathPage=c.req.path.match(/\/pages\/([^/]+)/)?.[1];
    const pageId=pathPage??body.data?.page?.id??(c.req.path==='/api/v1/pages'?body.data?.id:null);
    await stmt(c.env.DB,'UPDATE operations SET result=?,status=?,page_id=? WHERE id=?',JSON.stringify({body,status:c.res.status}),'succeeded',pageId??null,operationId).run();
  }
});
app.route('/api/v1',pages);app.route('/api/v1',documents);app.route('/api/v1',sharing);app.route('/api/v1',databases);app.route('/api/v1',assets);app.route('/api/v1',utilities);app.route('/api/v1',agent);
app.notFound(c=>c.json({error:{code:'NOT_FOUND',message:'Route unavailable.',requestId:c.get('requestId')}},404));

/** Single control-plane sequencer: keeps auth/ACL/hierarchy check+write operations ordered.
 * Document editing remains per-document. Split by workspace only with equivalent session/ACL consistency. */
export class Control extends DurableObject<Env> {
  private tail:Promise<unknown>=Promise.resolve();
  override fetch(request:Request):Promise<Response> {
    const run=this.tail.then(()=>app.fetch(request,this.env));
    this.tail=run.catch(()=>undefined);return run;
  }
}

export default {
  async fetch(request:Request,env:Env):Promise<Response> {
    const url=new URL(request.url);
    if(url.pathname==='/api/health'||url.pathname==='/health') return Response.json({data:{ok:true}});
    if(url.pathname==='/api/webhooks/resend'||url.pathname==='/api/v1/webhooks/resend') return (await import('../../jobs/index')).webhook(request,env);
    if(url.pathname.startsWith('/collab/pages/')) {
      try {
        if(request.headers.get('Origin')!==env.APP_ORIGIN) fail(403,'FORBIDDEN','Origin not allowed.');
        const a=await actorFor(env,request),pageId=decodeURIComponent(url.pathname.slice('/collab/pages/'.length));
        await (await import('../../../packages/permissions')).access(env,a,pageId);
        const init=await internal(env,pageId,'/initialize');if(!init.ok)return init;
        const headers=new Headers(request.headers);headers.set('x-internal-secret',env.INTERNAL_SECRET);headers.set('x-actor-id',a.id);headers.set('x-session-id',a.sessionId);headers.set('x-page-id',pageId);
        return env.DOCUMENTS.get(env.DOCUMENTS.idFromName(pageId)).fetch(new Request(request,{headers}));
      } catch(e) { return Response.json({error:{code:e instanceof ApiError?e.code:'DEPENDENCY_UNAVAILABLE',message:'Unable to connect.'}},{status:e instanceof ApiError?e.status:503}); }
    }
    const headers=new Headers(request.headers);headers.delete('x-operation-id');headers.delete('x-internal-secret');headers.delete('x-actor-id');headers.delete('x-session-id');
    // Read-only and slow (LLM latency): keep it out of the single sequencer so other requests are not queued behind it.
    if(/^\/api\/v1\/pages\/[^/]+\/agent$/.test(url.pathname)) return app.fetch(new Request(request,{headers}),env);
    return env.CONTROL.get(env.CONTROL.idFromName('v1')).fetch(new Request(request,{headers}));
  },
  queue:handleQueue,
  scheduled,
} satisfies ExportedHandler<Env,{id:string}>;
