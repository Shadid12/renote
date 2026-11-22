import { Resend } from 'resend';
import type { Env } from '../api/src/env';
import { hash,now,one,rows,stmt,unseal } from '../api/src/util';

interface Job {id:string;kind:string;resource_id:string;payload:string;created_at:number;attempts:number;completed_at:number|null}
export async function handleQueue(batch:MessageBatch<{id:string}>,env:Env):Promise<void>{
  for(const message of batch.messages){
    const job=await one<Job>(env.DB,'SELECT * FROM outbox WHERE id=?',message.body.id);
    if(!job||job.completed_at){message.ack();continue;}
    try{
      if(job.kind!=='email')throw new Error('Unknown job');
      const delivery=await one<{provider_id:string|null;state:string}>(env.DB,'SELECT * FROM deliveries WHERE id=?',job.id);
      if(delivery?.provider_id){await stmt(env.DB,"UPDATE outbox SET completed_at=?,payload='' WHERE id=?",now(),job.id).run();message.ack();continue;}
      if(now()-job.created_at>23*3600000){await stmt(env.DB,"UPDATE deliveries SET state='uncertain',updated_at=? WHERE id=?",now(),job.id).run();await stmt(env.DB,"UPDATE outbox SET completed_at=?,payload='',error='Delivery window expired; request a fresh email' WHERE id=?",now(),job.id).run();message.ack();continue;}
      const payload=await unseal<{to:string;subject:string;text:string}>(env,job.payload);
      const {data,error}=await new Resend(env.RESEND_API_KEY).emails.send({from:env.RESEND_FROM,to:payload.to,subject:payload.subject,text:payload.text,html:`<div style="font-family:system-ui;white-space:pre-wrap">${escape(payload.text)}</div>`},{idempotencyKey:job.id});
      if(error||!data)throw new Error('Email provider rejected request');
      await env.DB.batch([stmt(env.DB,"UPDATE deliveries SET provider_id=?,state='accepted',updated_at=? WHERE id=?",data.id,now(),job.id),stmt(env.DB,"UPDATE outbox SET completed_at=?,payload='' WHERE id=?",now(),job.id)]);message.ack();
    }catch{
      await stmt(env.DB,"UPDATE outbox SET attempts=attempts+1,error='Delivery failed',available_at=?,lease_until=0 WHERE id=?",now()+Math.min(3600000,2**Math.min(job.attempts,10)*30000),job.id).run();message.retry({delaySeconds:Math.min(3600,2**Math.min(job.attempts,10)*30)});
    }
  }
}
function escape(s:string){return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}
export async function scheduled(_event:ScheduledController,env:Env):Promise<void>{
  const jobs=await rows<Job>(env.DB,'SELECT * FROM outbox WHERE completed_at IS NULL AND available_at<=? AND lease_until<? AND attempts<6 LIMIT 100',now(),now());
  for(const job of jobs){const claim=await stmt(env.DB,'UPDATE outbox SET lease_until=? WHERE id=? AND lease_until<? AND completed_at IS NULL',now()+300000,job.id,now()).run();if(!claim.meta.changes)continue;try{await env.JOBS.send({id:job.id});}catch{await stmt(env.DB,'UPDATE outbox SET lease_until=0 WHERE id=?',job.id).run();}}
  // Cleanup is sent through the control sequencer, keeping lifecycle decisions ordered with writes.
  await env.CONTROL.get(env.CONTROL.idFromName('v1')).fetch('https://control/api/internal/maintenance',{method:'POST',headers:{'authorization':`Bearer ${env.ADMIN_SECRET}`}});
}
export async function webhook(request:Request,env:Env):Promise<Response>{
  try{
    const raw=await request.text();if(raw.length>262144)return new Response('Too large',{status:413});
    const verified=new Resend(env.RESEND_API_KEY).webhooks.verify({payload:raw,headers:{id:request.headers.get('svix-id')??'',timestamp:request.headers.get('svix-timestamp')??'',signature:request.headers.get('svix-signature')??''},webhookSecret:env.RESEND_WEBHOOK_SECRET});
    const eventId=request.headers.get('svix-id')!,event=verified as {type:string;created_at:string;data:{email_id:string}};
    const eventTime=Date.parse(event.created_at);if(!Number.isFinite(eventTime))return new Response('Invalid event',{status:400});
    await env.DB.batch([stmt(env.DB,'INSERT OR IGNORE INTO webhook_events(id,created_at) VALUES(?,?)',eventId,now()),stmt(env.DB,'UPDATE deliveries SET state=?,updated_at=? WHERE provider_id=? AND updated_at<=?',event.type.replace('email.',''),eventTime,event.data.email_id,eventTime)]);
    return Response.json({ok:true});
  }catch{return new Response('Invalid signature',{status:400});}
}
export async function backupD1(env:Env){
  // Portable logical backup. Control-plane writes are serialized by the caller.
  const tables=await rows<{name:string;sql:string}>(env.DB,"SELECT name,sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'search%' ORDER BY name");
  const data:Record<string,unknown>={};for(const t of tables){if(!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(t.name))continue;data[t.name]={sql:t.sql,rows:await rows(env.DB,`SELECT * FROM "${t.name}"`)};}
  const value=JSON.stringify({version:1,createdAt:now(),tables:data}),key=`d1/${new Date().toISOString().slice(0,10)}.json`;
  await env.BACKUPS.put(key,value,{customMetadata:{sha256:await hash(value)}});return key;
}
