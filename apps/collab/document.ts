import { DurableObject } from 'cloudflare:workers';
import * as Y from 'yjs';
import { prosemirrorJSONToYDoc,prosemirrorJSONToYXmlFragment,yDocToProsemirrorJSON } from 'y-prosemirror';
import type { Env } from '../api/src/env';
import { base64,bytes,hash,now,one,stmt } from '../api/src/util';
import { access } from '../../packages/permissions';
import { EMPTY_DOCUMENT,markdown,plainText,schema,validateDocument,type EditorNode } from '../../packages/editor-schema';

interface Connection {actorId:string;sessionId:string;pageId:string;messages:number;window:number}
interface State {pageId:string;sequence:number;generation:number;schemaVersion:number;deleted:boolean;dirty:boolean}
export class Document extends DurableObject<Env> {
  private doc=new Y.Doc();private state:State|null=null;private ready:Promise<void>;private tail:Promise<unknown>=Promise.resolve();
  constructor(ctx:DurableObjectState,env:Env){super(ctx,env);this.ready=ctx.blockConcurrencyWhile(async()=>{
    this.state=await ctx.storage.get<State>('state')??null;const checkpoint=await ctx.storage.get<Uint8Array>('checkpoint');if(checkpoint)Y.applyUpdate(this.doc,checkpoint);
    for(const update of (await ctx.storage.list<Uint8Array>({prefix:'update:'})).values())Y.applyUpdate(this.doc,update);
  });}
  private serial<T>(fn:()=>Promise<T>):Promise<T>{const run=this.tail.then(fn);this.tail=run.catch(()=>undefined);return run;}
  override fetch(request:Request):Promise<Response>{return this.serial(async()=>{
    await this.ready;if(!this.env.INTERNAL_SECRET||request.headers.get('x-internal-secret')!==this.env.INTERNAL_SECRET)return new Response('Forbidden',{status:403});
    const path=new URL(request.url).pathname;
    if(request.headers.get('Upgrade')?.toLowerCase()==='websocket'){
      if(!this.state||this.state.deleted)return new Response('Unavailable',{status:404});
      const connection:Connection={actorId:request.headers.get('x-actor-id')??'',sessionId:request.headers.get('x-session-id')??'',pageId:this.state.pageId,messages:0,window:now()};
      if(!await this.authority(connection))return new Response('Forbidden',{status:403});
      const pair=new WebSocketPair(),client=pair[0],server=pair[1];this.ctx.acceptWebSocket(server);server.serializeAttachment(connection);
      await this.sync(server);await this.ctx.storage.setAlarm(now()+2000);
      return new Response(null,{status:101,webSocket:client});
    }
    const body=await request.json() as {pageId:string;document?:EditorNode;update?:string;generation?:number;expectedSequence?:number;operationId?:string;actorId?:string};
    if(path==='/initialize'){
      if(this.state?.deleted)return new Response('Purged',{status:410});
      const page=await one<{generation:number;schema_version:number}>(this.env.DB,'SELECT generation,schema_version FROM pages WHERE id=?',body.pageId);
      if(!page||await one(this.env.DB,'SELECT page_id FROM tombstones WHERE page_id=?',body.pageId))return new Response('Unavailable',{status:404});
      if(!this.state){this.doc=prosemirrorJSONToYDoc(schema,validateDocument(body.document??EMPTY_DOCUMENT),'body');this.state={pageId:body.pageId,sequence:0,generation:page.generation,schemaVersion:page.schema_version,deleted:false,dirty:true};await this.ctx.storage.put({state:this.state,checkpoint:Y.encodeStateAsUpdate(this.doc)});await this.ctx.storage.setAlarm(now()+1000);}
      return Response.json({ok:true});
    }
    if(!this.state||this.state.pageId!==body.pageId)return new Response('Unavailable',{status:404});
    if(path==='/purge'){this.state.deleted=true;for(const ws of this.ctx.getWebSockets())ws.close(4404,'Page deleted');await this.ctx.storage.deleteAll();await this.ctx.storage.put('state',this.state);this.doc.destroy();this.doc=new Y.Doc();return Response.json({ok:true});}
    if(this.state.deleted)return new Response('Purged',{status:410});
    if(path==='/snapshot')return Response.json(this.snapshot());
    if(path==='/save'){
      const document=validateDocument(body.document);
      const digest=await hash(JSON.stringify(document));
      const opkey=`save:${await hash(`${body.actorId}:${body.operationId}`)}`;
      const previous=await this.ctx.storage.get<{digest:string;sequence:number;generation:number}>(opkey);
      if(previous){
        if(previous.digest!==digest)return new Response('Operation payload mismatch',{status:409});
        return Response.json({document,generation:previous.generation,sequence:previous.sequence});
      }
      if(body.generation!==this.state.generation||body.expectedSequence!==this.state.sequence)return new Response('Document changed',{status:409});
      const candidate=new Y.Doc();
      try{
        Y.applyUpdate(candidate,Y.encodeStateAsUpdate(this.doc));
        const vector=Y.encodeStateVector(candidate);
        prosemirrorJSONToYXmlFragment(schema,document,candidate.getXmlFragment('body'));
        const update=Y.encodeStateAsUpdate(candidate,vector),checkpoint=Y.encodeStateAsUpdate(candidate);
        const state={...this.state,sequence:this.state.sequence+1,dirty:true};
        // Keep CRDT history intact and acknowledge only after the SQLite write commits.
        await this.ctx.storage.transaction(async tx=>{
          await tx.put({state,checkpoint,[opkey]:{digest,sequence:state.sequence,generation:state.generation}});
          for(const key of (await tx.list({prefix:'update:'})).keys())await tx.delete(key);
          await tx.setAlarm(now()+1000);
        });
        this.doc.destroy();this.doc=candidate;this.state=state;
        for(const peer of this.ctx.getWebSockets()){
          if(await this.authority(peer.deserializeAttachment() as Connection))peer.send(JSON.stringify({type:'update',update:base64(update),sequence:state.sequence,generation:state.generation}));
          else peer.close(4403,'Access lost');
        }
        return Response.json({document,generation:state.generation,sequence:state.sequence});
      }finally{if(candidate!==this.doc)candidate.destroy();}
    }
    if(path==='/restore'){
      if(this.ctx.getWebSockets().length)return new Response('Disconnect clients before restore',{status:409});
      const next=new Y.Doc();Y.applyUpdate(next,bytes(body.update??''));validateDocument(yDocToProsemirrorJSON(next,'body'));await this.ctx.storage.deleteAll();this.doc.destroy();this.doc=next;this.state.generation=body.generation??this.state.generation+1;this.state.sequence=0;this.state.dirty=true;await this.ctx.storage.put({state:this.state,checkpoint:Y.encodeStateAsUpdate(next)});await this.ctx.storage.setAlarm(now()+1000);return Response.json({ok:true});
    }
    return new Response('Not found',{status:404});
  });}
  private snapshot(){const document=validateDocument(yDocToProsemirrorJSON(this.doc,'body'));return {...this.state,document,text:plainText(document),markdown:markdown(document),update:base64(Y.encodeStateAsUpdate(this.doc))};}
  private async authority(c:Connection){
    const session=await one<{userId:string;expiresAt:number}>(this.env.DB,'SELECT userId,expiresAt FROM session WHERE id=?',c.sessionId);
    if(!session||session.userId!==c.actorId||session.expiresAt<=now())return null;
    try{return await access(this.env,{id:c.actorId},c.pageId);}catch{return null;}
  }
  private async sync(ws:WebSocket){
    if(!await this.authority(ws.deserializeAttachment() as Connection)){ws.close(4403,'Access lost');return;}
    const update=Y.encodeStateAsUpdate(this.doc),chunkSize=120000,parts=Math.max(1,Math.ceil(update.length/chunkSize));
    for(let i=0;i<parts;i++)ws.send(JSON.stringify({type:'sync',protocol:1,generation:this.state!.generation,schemaVersion:this.state!.schemaVersion,sequence:this.state!.sequence,part:i,parts,update:base64(update.slice(i*chunkSize,(i+1)*chunkSize))}));
  }
  override webSocketMessage(ws:WebSocket,message:string|ArrayBuffer):Promise<void>{return this.serial(async()=>{
    await this.ready;const c=ws.deserializeAttachment() as Connection;
    try{
      if(typeof message!=='string'||new TextEncoder().encode(message).length>262144)throw new Error('Frame exceeds limit');
      if(now()-c.window>1000){c.messages=0;c.window=now();}if(++c.messages>60)throw new Error('Rate exceeded');ws.serializeAttachment(c);
      const a=await this.authority(c);if(!a||this.state?.deleted){ws.close(4403,'Access lost');return;}
      const m=JSON.parse(message) as {type:string;protocol:number;schemaVersion:number;generation:number;operationId:string;update:string;cursor:unknown};
      if(m.type==='sync-request'){await this.sync(ws);return;}
      if(m.type==='awareness'){
        const data=JSON.stringify({type:'awareness',userId:c.actorId,cursor:m.cursor});if(data.length>4096)throw new Error('Awareness too large');
        for(const peer of this.ctx.getWebSockets())if(peer!==ws&&await this.authority(peer.deserializeAttachment() as Connection))peer.send(data);return;
      }
      if(m.type!=='update'||a.role==='viewer'){ws.send(JSON.stringify({type:'error',code:'FORBIDDEN'}));return;}
      if(m.protocol!==1||m.schemaVersion!==1||m.generation!==this.state!.generation){ws.send(JSON.stringify({type:'error',code:'SCHEMA_UNSUPPORTED'}));return;}
      if(typeof m.operationId!=='string'||m.operationId.length>128||!m.operationId)throw new Error('Invalid operation');
      const opkey=`op:${await hash(`${c.actorId}:${m.operationId}`)}`,digest=await hash(m.update),existing=await this.ctx.storage.get<{sequence:number;digest:string}>(opkey);
      if(existing){if(existing.digest!==digest)throw new Error('Operation payload mismatch');ws.send(JSON.stringify({type:'ack',operationId:m.operationId,sequence:existing.sequence,generation:this.state!.generation}));return;}
      const update=bytes(m.update),candidate=new Y.Doc();
      try{
        Y.applyUpdate(candidate,Y.encodeStateAsUpdate(this.doc));Y.applyUpdate(candidate,update);
        // Unresolved dependencies must be resubmitted after a full resync; never ACK dropped structs.
        if(candidate.store.pendingStructs||candidate.store.pendingDs){ws.send(JSON.stringify({type:'error',code:'RESYNC_REQUIRED',operationId:m.operationId}));await this.sync(ws);return;}
        if([...candidate.share.keys()].some(k=>k!=='body'))throw new Error('Unknown shared root');
        validateDocument(yDocToProsemirrorJSON(candidate,'body'));
        const compact=Y.encodeStateAsUpdate(candidate);if(compact.length>5242880)throw new Error('Document too large');
        const sequence=this.state!.sequence+1,state={...this.state!,sequence,dirty:true};
        await this.ctx.storage.transaction(async tx=>{
          await tx.put({state,[`update:${String(sequence).padStart(16,'0')}`]:update,[opkey]:{sequence,digest}});
          if(sequence%100===0||update.length>1048576){await tx.put('checkpoint',compact);for(const key of (await tx.list({prefix:'update:'})).keys())await tx.delete(key);}
        });
        this.state=state;this.doc.destroy();this.doc=candidate;
        ws.send(JSON.stringify({type:'ack',operationId:m.operationId,sequence,generation:state.generation}));
        for(const peer of this.ctx.getWebSockets())if(peer!==ws){if(await this.authority(peer.deserializeAttachment() as Connection))peer.send(JSON.stringify({type:'update',update:m.update,sequence,generation:state.generation}));else peer.close(4403,'Access lost');}
        await this.ctx.storage.setAlarm(now()+1000);
      }finally{if(candidate!==this.doc)candidate.destroy();}
    }catch{ws.send(JSON.stringify({type:'error',code:'INVALID_UPDATE'}));}
  });}
  override webSocketClose(ws:WebSocket,code:number):void{ws.close(code>=1000&&code<5000&&![1004,1005,1006,1015].includes(code)?code:1000);}
  override alarm():Promise<void>{return this.serial(async()=>{
    await this.ready;if(!this.state||this.state.deleted)return;
    try{
      for(const ws of this.ctx.getWebSockets()){try{const a=await this.authority(ws.deserializeAttachment() as Connection);if(!a)ws.close(4403,'Access lost');else ws.send(JSON.stringify({type:'access',role:a.role}));}catch{ws.close(1011,'Authority unavailable');}}
      if(this.state.dirty){
        const s=this.snapshot();
        await stmt(this.env.DB,'INSERT INTO projections(page_id,generation,sequence,title,body) SELECT id,?,?,title,? FROM pages WHERE id=? ON CONFLICT(page_id) DO UPDATE SET generation=excluded.generation,sequence=excluded.sequence,body=excluded.body WHERE excluded.generation>projections.generation OR (excluded.generation=projections.generation AND excluded.sequence>=projections.sequence)',s.generation,s.sequence,s.text,s.pageId).run();
        const last=await this.ctx.storage.get<number>('lastBackup')??0;
        if(now()-last>=600000){const data=JSON.stringify(s),key=`documents/${s.pageId}/${s.generation}/${s.sequence}.json`,checksum=await hash(data);await this.env.BACKUPS.put(key,data);await stmt(this.env.DB,'INSERT OR IGNORE INTO backups(id,page_id,generation,sequence,object_key,checksum,created_at) VALUES(?,?,?,?,?,?,?)',`${s.pageId}:${s.generation}:${s.sequence}`,s.pageId,s.generation,s.sequence,key,checksum,now()).run();await this.ctx.storage.put('lastBackup',now());this.state.dirty=false;await this.ctx.storage.put('state',this.state);}
      }
    }finally{if(this.ctx.getWebSockets().length||this.state.dirty)await this.ctx.storage.setAlarm(now()+(this.ctx.getWebSockets().length?2000:30000));}
  });}
}
