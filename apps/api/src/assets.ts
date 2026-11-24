import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from './context';
import { access,requireEdit,requireOwner } from '../../../packages/permissions';
import { fail,id,now,one,stmt } from './util';
import { audioRange,recordingMediaType } from './audio';
export interface Asset {id:string;workspace_id:string;page_id:string;object_key:string;filename:string;media_type:string;size:number;state:string;expires_at:number}
export const assets=new Hono<AppContext>();
assets.post('/pages/:pageId/assets',async c=>{
  const p=c.req.param('pageId'),f=await access(c.env,c.get('actor'),p);requireEdit(f.role);
  const b=z.object({filename:z.string().min(1).max(255),mediaType:z.string().max(100),size:z.number().int().min(1).max(20971520)}).strict().parse(await c.req.json());
  const quota=await one<{quota:number;used:number}>(c.env.DB,"SELECT w.quota,(SELECT coalesce(sum(size),0) FROM assets WHERE workspace_id=w.id AND state!='deleted') used FROM workspaces w WHERE w.id=?",f.page.workspace_id);
  if(quota!.used+b.size>quota!.quota)fail(422,'LIMIT_EXCEEDED','Workspace storage quota exceeded.');
  const assetId=c.get('operationId')||id(),key=`${f.page.workspace_id}/${p}/${assetId}`;
  const filename=Array.from(b.filename).map(ch=>ch.charCodeAt(0)<32||ch.charCodeAt(0)===127||ch==='/'||ch==='\\'?'_':ch).join('');
  await stmt(c.env.DB,'INSERT OR IGNORE INTO assets(id,workspace_id,page_id,object_key,filename,media_type,size,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?)',assetId,f.page.workspace_id,p,key,filename,b.mediaType,b.size,now(),now()+86400000).run();
  return c.json({data:{id:assetId,uploadUrl:`/api/v1/assets/${assetId}/content`,state:'reserved'}},201);
});
assets.put('/assets/:assetId/content',async c=>{
  const f=await one<Asset>(c.env.DB,'SELECT * FROM assets WHERE id=?',c.req.param('assetId'));if(!f)fail(404,'NOT_FOUND','Asset unavailable.');requireEdit((await access(c.env,c.get('actor'),f.page_id)).role);
  if(f.state==='ready')fail(409,'CONFLICT','Asset already finalized.');if(f.expires_at<now())fail(409,'CONFLICT','Upload reservation expired.');
  const reader=c.req.raw.body?.getReader();if(!reader)fail(422,'VALIDATION_ERROR','File body required.');
  const chunks:Uint8Array[]=[];let length=0;
  while(true){const part=await reader.read();if(part.done)break;length+=part.value.byteLength;if(length>f.size||length>20971520){await reader.cancel();fail(413,'LIMIT_EXCEEDED','File exceeds reserved size.');}chunks.push(part.value);}
  if(length!==f.size)fail(422,'VALIDATION_ERROR','File size does not match reservation.');
  const data=new Uint8Array(length);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
  const sig=Array.from(data.slice(0,12)),ascii=new TextDecoder().decode(data.slice(0,12));
  let type='application/octet-stream';
  if(sig[0]===137&&ascii.slice(1,4)==='PNG'&&sig[4]===13&&sig[5]===10)type='image/png';
  else if(sig[0]===255&&sig[1]===216&&sig[2]===255)type='image/jpeg';
  else if(ascii.startsWith('GIF87a')||ascii.startsWith('GIF89a'))type='image/gif';
  else if(ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP')type='image/webp';
  if(f.media_type.startsWith('audio/')) {
    const audioType=recordingMediaType(data,f.media_type);
    if(!audioType)fail(422,'VALIDATION_ERROR','Unsupported or invalid audio recording.');
    type=audioType;
  }
  await c.env.FILES.put(f.object_key,data,{httpMetadata:{contentType:type}});
  await stmt(c.env.DB,"UPDATE assets SET state='uploaded',media_type=? WHERE id=?",type,f.id).run();
  return c.json({data:{id:f.id,state:'uploaded'}});
});
assets.post('/assets/:assetId/finalize',async c=>{
  const f=await one<Asset>(c.env.DB,'SELECT * FROM assets WHERE id=?',c.req.param('assetId'));if(!f)fail(404,'NOT_FOUND','Asset unavailable.');requireEdit((await access(c.env,c.get('actor'),f.page_id)).role);
  if(f.state!=='ready'){if(f.state!=='uploaded'||f.expires_at<now())fail(409,'CONFLICT','Upload not ready.');const object=await c.env.FILES.head(f.object_key);if(!object||object.size!==f.size)fail(409,'CONFLICT','Upload is incomplete.');await stmt(c.env.DB,"UPDATE assets SET state='ready' WHERE id=?",f.id).run();}
  return c.json({data:{id:f.id,state:'ready',mediaType:f.media_type,size:f.size}});
});
assets.get('/assets/:assetId/content',async c=>{
  const f=await one<Asset>(c.env.DB,"SELECT * FROM assets WHERE id=? AND state='ready'",c.req.param('assetId'));if(!f)fail(404,'NOT_FOUND','Asset unavailable.');await access(c.env,c.get('actor'),f.page_id);
  const audio=f.media_type.startsWith('audio/'),requested=audio?c.req.header('Range'):undefined;
  const range=requested?audioRange(requested,f.size):undefined;
  if(requested&&!range)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${f.size}`,'Cache-Control':'private, no-store'}});
  const object=await c.env.FILES.get(f.object_key,range?{range}:undefined);if(!object)fail(404,'NOT_FOUND','Asset unavailable.');
  const headers=new Headers({'Content-Type':f.media_type,'Content-Length':String(range?range.length:object.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':`${f.media_type.startsWith('image/')||audio?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(f.filename)}`});
  if(audio)headers.set('Accept-Ranges','bytes');
  if(range)headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${object.size}`);
  return new Response(object.body,{status:range?206:200,headers});
});
assets.delete('/assets/:assetId',async c=>{
  const f=await one<Asset>(c.env.DB,'SELECT * FROM assets WHERE id=?',c.req.param('assetId'));if(!f)fail(404,'NOT_FOUND','Asset unavailable.');const a=await access(c.env,c.get('actor'),f.page_id);requireEdit(a.role);
  if(f.state==='ready'){requireOwner(a.role);fail(409,'CONFLICT','Finalized assets are retained until their owning page is purged. Removing a block does not delete a shared reference.');}
  await c.env.FILES.delete(f.object_key);await stmt(c.env.DB,'DELETE FROM assets WHERE id=?',f.id).run();return c.json({data:{ok:true}});
});
