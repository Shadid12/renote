import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from './context';
import type { Asset } from './assets';
import { access,readable,requireOwner } from '../../../packages/permissions';
import { documentSnapshot,fail,id,internal,now,one,rows,stmt } from './util';
import { createPage,detail } from './pages';
import { queryRows,querySchema,type Property } from './databases';

export const utilities=new Hono<AppContext>();
utilities.get('/search',async c=>{
  const q=c.req.query('q')?.trim()??'';if(!q||q.length>200)return c.json({data:[]});
  const cursor=Number(c.req.query('cursor')??0);if(!Number.isInteger(cursor)||cursor<0||cursor>100000)fail(422,'VALIDATION_ERROR','Invalid cursor.');
  const match=q.split(/\s+/).map(s=>`"${s.replaceAll('"','""')}"`).join(' AND ');
  const result=[];let offset=cursor,finished=false;
  while(result.length<50&&!finished){const candidates=await rows<{page_id:string;body:string}>(c.env.DB,'SELECT page_id,body FROM search WHERE search MATCH ? ORDER BY rank,page_id LIMIT 100 OFFSET ?',match,offset);if(!candidates.length)break;
    for(const candidate of candidates){offset++;if(await readable(c.env,c.get('actor'),candidate.page_id)){const p=await detail(c.env,c.get('actor'),candidate.page_id);result.push({id:p.id,title:p.title,kind:p.kind,breadcrumbs:p.breadcrumbs,snippet:candidate.body.slice(0,240)});if(result.length===50)break;}}
    finished=candidates.length<100;
  }
  return c.json({data:result,meta:{nextCursor:!finished&&result.length===50?String(offset):null}});
});
utilities.get('/pages/:pageId/export',async c=>{
  const p=c.req.param('pageId'),a=c.get('actor');await access(c.env,a,p);
  await internal(c.env,p,'/initialize');const snapshot=await documentSnapshot(c.env,p);await access(c.env,a,p);
  const format=c.req.query('format')??'json';if(!['markdown','json'].includes(format))fail(422,'VALIDATION_ERROR','Unsupported export format.');
  return new Response(format==='markdown'?String(snapshot.markdown):JSON.stringify({format:'renote',version:1,...snapshot},null,2),{headers:{'Content-Type':format==='markdown'?'text/markdown; charset=utf-8':'application/json','Content-Disposition':`attachment; filename="renote.${format==='markdown'?'md':'json'}"`,'Cache-Control':'private, no-store'}});
});
export function csvCell(value:unknown):string {let s=Array.isArray(value)?value.join(', '):String(value??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return `"${s.replaceAll('"','""')}"`;}
const exportSchema=querySchema.extend({propertyIds:z.array(z.string()).max(50).optional()});
utilities.post('/databases/:databaseId/export',async c=>{
  const db=c.req.param('databaseId'),a=c.get('actor'),{propertyIds,...input}=exportSchema.parse(await c.req.json());const found=await access(c.env,a,db);
  if(found.page.kind!=='database')fail(404,'NOT_FOUND','Database unavailable.');
  const live=await rows<Property>(c.env.DB,'SELECT * FROM properties WHERE database_id=? AND deleted_at IS NULL ORDER BY position,id',db);
  const properties=propertyIds?propertyIds.map(id=>live.find(p=>p.id===id)).filter((p):p is Property=>!!p):live;
  const labels=new Map((await rows<{id:string;label:string}>(c.env.DB,'SELECT o.id,o.label FROM options o JOIN properties p ON p.id=o.property_id WHERE p.database_id=?',db)).map(o=>[o.id,o.label]));
  const display=(p:Property,value:unknown)=>['select','status'].includes(p.type)&&typeof value==='string'?labels.get(value)??'':p.type==='multi_select'&&Array.isArray(value)?value.map(v=>labels.get(String(v))??'').filter(Boolean):value;
  const lines=[properties.map(p=>csvCell(p.name)).join(',')];let cursor:string|undefined;let count=0;
  do {const result=await queryRows(c.env,a,db,{...input,limit:100,cursor});for(const r of result.data){if(++count>10000)fail(422,'LIMIT_EXCEEDED','CSV export exceeds 10,000 rows.');lines.push(properties.map(p=>csvCell(p.type==='title'?r.title:p.type==='created_time'?r.createdAt:p.type==='updated_time'?r.updatedAt:display(p,r.cells[p.id]?.value))).join(','));}cursor=result.meta.nextCursor??undefined;}while(cursor);
  const filename=(found.page.title||'database').replace(/[^\w\- ]+/g,'').trim().slice(0,80)||'database';
  await access(c.env,a,db);return new Response(lines.join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${filename}.csv"`,'Cache-Control':'private, no-store'}});
});
utilities.get('/operations/:operationId',async c=>{
  const o=await one<{id:string;actor_id:string;page_id:string|null;result_page_id:string|null;created_at:number}>(c.env.DB,'SELECT * FROM operations WHERE id=? AND actor_id=?',c.req.param('operationId'),c.get('actor').id);if(!o)fail(404,'NOT_FOUND','Operation unavailable.');if(o.page_id)await access(c.env,c.get('actor'),o.page_id,true);
  return c.json({data:{...o,pageId:o.page_id,resultPageId:o.result_page_id,createdAt:new Date(o.created_at).toISOString()}});
});
utilities.post('/pages/:pageId/duplicate',async c=>{
  const a=c.get('actor'),p=c.req.param('pageId'),f=await access(c.env,a,p);requireOwner(f.role);if(f.page.kind!=='note')fail(422,'VALIDATION_ERROR','Only single notes can be duplicated.');
  const op=c.get('operationId')||id(),copyId=`copy_${op}`;
  await internal(c.env,p,'/initialize');const snapshot=await documentSnapshot(c.env,p);
  await createPage(c.env,a,{parentId:f.page.parent_id,kind:'note',title:`${f.page.title} (copy)`.slice(0,200),icon:f.page.icon},copyId);
  const sourceAssets=await rows<Asset>(c.env.DB,"SELECT * FROM assets WHERE page_id=? AND state='ready'",p),map=new Map<string,string>();
  for(const asset of sourceAssets){const copyAssetId=`${copyId}_${asset.id}`,key=`${f.page.workspace_id}/${copyId}/${copyAssetId}`;
    if(!await one(c.env.DB,'SELECT id FROM assets WHERE id=?',copyAssetId)){
      const quota=await one<{quota:number;used:number}>(c.env.DB,"SELECT quota,(SELECT coalesce(sum(size),0) FROM assets WHERE workspace_id=w.id) used FROM workspaces w WHERE id=?",f.page.workspace_id);if(quota!.used+asset.size>quota!.quota)fail(422,'LIMIT_EXCEEDED','Storage quota reached while copying. Retry after freeing space.');
      const object=await c.env.FILES.get(asset.object_key);if(!object)fail(503,'DEPENDENCY_UNAVAILABLE','Source asset unavailable.');await c.env.FILES.put(key,object.body,{httpMetadata:object.httpMetadata});
      await stmt(c.env.DB,"INSERT INTO assets(id,workspace_id,page_id,object_key,filename,media_type,size,state,created_at,expires_at) VALUES(?,?,?,?,?,?,?,'ready',?,?)",copyAssetId,f.page.workspace_id,copyId,key,asset.filename,asset.media_type,asset.size,now(),now()+86400000).run();
    }map.set(asset.id,copyAssetId);
  }
  const document=JSON.parse(JSON.stringify(snapshot.document),(key,value:unknown)=>key==='assetId'&&typeof value==='string'?(map.get(value)??value):value) as unknown;
  const init=await internal(c.env,copyId,'/initialize',{document});if(!init.ok)fail(503,'DEPENDENCY_UNAVAILABLE','Copy initialization pending. Retry the same operation.');
  await stmt(c.env.DB,'UPDATE pages SET initialized=1 WHERE id=?',copyId).run();
  return c.json({data:{operation:{id:op,type:'duplicate',status:'succeeded',pageId:p,resultPageId:copyId,createdAt:new Date().toISOString()},page:await detail(c.env,a,copyId)}});
});
utilities.delete('/pages/:pageId',async c=>{
  const p=c.req.param('pageId'),f=await access(c.env,c.get('actor'),p,true);requireOwner(f.role);if(!f.page.deleted_at)fail(409,'CONFLICT','Trash the page before purging.');
  await purge(c.env,p);return c.json({data:{id:p,status:'succeeded'}});
});
export async function purge(env:AppContext['Bindings'],p:string){
  const descendants=await rows<{id:string;generation:number;depth:number}>(env.DB,'WITH RECURSIVE sub AS (SELECT id,generation,1 depth FROM pages WHERE id=? UNION ALL SELECT p.id,p.generation,s.depth+1 FROM pages p JOIN sub s ON p.parent_id=s.id) SELECT * FROM sub ORDER BY depth DESC',p);
  for(const child of descendants){
    await stmt(env.DB,'INSERT OR IGNORE INTO tombstones(page_id,generation,purged_at) VALUES(?,?,?)',child.id,child.generation,now()).run();
    const r=await internal(env,child.id,'/purge');if(!r.ok&&r.status!==404)fail(503,'DEPENDENCY_UNAVAILABLE','Document purge pending.');
    for(const asset of await rows<{object_key:string}>(env.DB,'SELECT object_key FROM assets WHERE page_id=?',child.id))await env.FILES.delete(asset.object_key);
    await env.DB.batch([stmt(env.DB,'DELETE FROM pages WHERE id=?',child.id),stmt(env.DB,"UPDATE outbox SET completed_at=?,payload='{}' WHERE resource_id=? AND kind!='email'",now(),child.id)]);
  }
}
