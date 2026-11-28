import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import { Miniflare, createFetchMock } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import * as Y from 'yjs';
import { prosemirrorJSONToYDoc } from 'y-prosemirror';
import { schema } from '../../../packages/editor-schema';
let mf:Miniflare,db:D1Database;
let options:ConstructorParameters<typeof Miniflare>[0];
const origin='http://localhost:5173';
const cookies:Record<string,string>={};
async function request(path:string,method='GET',body?:unknown,who='owner',headers:Record<string,string>={}){
  return mf.dispatchFetch(`http://localhost${path}`,{method,headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookies[who]??'',...headers},body:body===undefined?undefined:JSON.stringify(body)});
}
async function json(path:string,method='GET',body?:unknown,who='owner',headers:Record<string,string>={}){
  const r=await request(path,method,body,who,headers),data=await r.json() as {data:Record<string,unknown>;error?:unknown};
  if(!r.ok)throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(data)}`);return data.data;
}
beforeAll(async()=>{
  options={modules:[{type:'ESModule',path:'dist/index.js'}],compatibilityDate:'2025-11-21',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['FILES','BACKUPS'],durableObjects:{CONTROL:{className:'Control',useSQLite:true},DOCUMENTS:{className:'Document',useSQLite:true}},bindings:{APP_ORIGIN:origin,ENVIRONMENT:'test',BETTER_AUTH_SECRET:'test-secret-at-least-32-characters-long',INTERNAL_SECRET:'internal-test-secret',ADMIN_SECRET:'admin-test-secret',PAYLOAD_KEY:Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64'),RESEND_FROM:'Renote <onboarding@resend.dev>',RESEND_API_KEY:'test'}};
  mf=new Miniflare(options);
  db=await mf.getD1Database('DB') as unknown as D1Database;
  for(const f of ['0001_initial.sql','0002_auth_rate_limit.sql','0003_agent_usage.sql','0004_public_links.sql']){const sql=await readFile(new URL(`../../../packages/db/migrations/${f}`,import.meta.url),'utf8');
    // SQL parser keeps trigger BEGIN...END statements intact.
    const statements=sql.match(/\s*CREATE TRIGGER[\s\S]*?END;|[^;]+;/g)??[];
    for(const s of statements)await db.prepare(s.trim()).run();
  }
  for(const who of ['owner','editor','viewer','outsider']){
    const r=await request('/api/auth/sign-up/email','POST',{name:who,email:`${who}@example.com`,password:'safe test password 123',callbackURL:`${origin}/verify-email`},who);
    expect(r.status,await r.clone().text()).toBe(200);
    await db.prepare('UPDATE user SET emailVerified=1 WHERE email=?').bind(`${who}@example.com`).run();
    const sign=await request('/api/auth/sign-in/email','POST',{email:`${who}@example.com`,password:'safe test password 123'},who);
    expect(sign.status,await sign.clone().text()).toBe(200);
    cookies[who]=sign.headers.get('set-cookie')!.split(';')[0]!;
  }
});
afterAll(async()=>{await mf?.dispose();});
describe('real Workers/D1/R2/DO service integration',()=>{
  let pageId:string,childId:string,databaseId:string,propertyId:string,rowId:string;
  it('provisions one workspace and rejects untrusted origins',async()=>{
    const first=await json('/api/v1/me'),second=await json('/api/v1/me');expect(first.workspace).toEqual(second.workspace);
    const r=await request('/api/v1/me','GET',undefined,'owner',{Origin:'https://evil.example'});expect(r.status).toBe(403);
    expect((await request('/api/v1/me','GET',undefined,'anonymous')).status).toBe(401);
  });
  it('creates idempotently and enforces title revisions',async()=>{
    const input={parentId:null,kind:'note',title:'Research'},headers={'Idempotency-Key':'create-research'};
    const p=await json('/api/v1/pages','POST',input,'owner',headers);pageId=p.id as string;
    expect((await json('/api/v1/pages','POST',input,'owner',headers)).id).toBe(pageId);
    expect((await request('/api/v1/pages','POST',{...input,title:'Other'},'owner',headers)).status).toBe(409);
    await json(`/api/v1/pages/${pageId}`,'PATCH',{expectedRevision:0,title:'Research updated'});
    expect((await request(`/api/v1/pages/${pageId}`,'PATCH',{expectedRevision:0,title:'stale'})).status).toBe(409);
    childId=(await json('/api/v1/pages','POST',{parentId:pageId,kind:'note',title:'Child'})).id as string;
  });
  it('enforces inherited access and editor limits',async()=>{
    for(const role of ['editor','viewer']){const u=await db.prepare('SELECT id FROM user WHERE email=?').bind(`${role}@example.com`).first<{id:string}>();await db.prepare('INSERT INTO grants(page_id,user_id,role) VALUES(?,?,?)').bind(pageId,u!.id,role).run();}
    expect((await request(`/api/v1/pages/${childId}`,'GET',undefined,'viewer')).status).toBe(200);
    expect((await request(`/api/v1/pages/${childId}`,'PATCH',{expectedRevision:0,title:'bad'},'viewer')).status).toBe(403);
    expect((await request(`/api/v1/pages/${childId}/trash`,'POST',{},'editor')).status).toBe(403);
    expect((await request(`/api/v1/pages/${pageId}`,'GET',undefined,'outsider')).status).toBe(404);
  });
  it('hides trashed ancestors and restores without granting outsiders',async()=>{
    await json(`/api/v1/pages/${pageId}/trash`,'POST',{});
    expect((await request(`/api/v1/pages/${childId}`,'GET',undefined,'viewer')).status).toBe(404);
    await json(`/api/v1/pages/${pageId}/restore`,'POST',{});
    expect((await request(`/api/v1/pages/${childId}`,'GET',undefined,'viewer')).status).toBe(200);
  });
  it('prevents move cycles and stale previews',async()=>{
    expect((await request(`/api/v1/pages/${pageId}/move-preview`,'POST',{destinationParentId:childId})).status).toBe(422);
    const preview=await json(`/api/v1/pages/${childId}/move-preview`,'POST',{destinationParentId:null});
    await json('/api/v1/pages','POST',{parentId:null,kind:'note',title:'bump hierarchy'});
    expect((await request(`/api/v1/pages/${childId}/move`,'POST',{destinationParentId:null,previewToken:preview.previewToken})).status).toBe(409);
  });
  it('creates typed databases and detects conflicting cells',async()=>{
    databaseId=(await json('/api/v1/pages','POST',{parentId:pageId,kind:'database',title:'Tracker'})).id as string;
    propertyId=(await json(`/api/v1/databases/${databaseId}/properties`,'POST',{name:'Score',type:'number'})).id as string;
    rowId=(await json(`/api/v1/databases/${databaseId}/rows`,'POST',{title:'One'})).id as string;
    const cell=`/api/v1/databases/${databaseId}/rows/${rowId}/cells/${propertyId}`;
    expect((await json(cell,'PATCH',{expectedRevision:0,value:0})).value).toBe(0);
    expect((await request(cell,'PATCH',{expectedRevision:0,value:3})).status).toBe(409);
    expect((await request(cell,'PATCH',{expectedRevision:1,value:'invalid'})).status).toBe(422);
    const result=await request(`/api/v1/databases/${databaseId}/query`,'POST',{filters:[{propertyId,operator:'eq',value:0}]});
    expect(result.status).toBe(200);const data=await result.json() as {data:unknown[]};expect(data.data).toHaveLength(1);
  });
  it('validates uploads and keeps files private',async()=>{
    const asset=await json(`/api/v1/pages/${pageId}/assets`,'POST',{filename:'test.html',mediaType:'text/html',size:5});
    const url=`/api/v1/assets/${asset.id}`;
    const upload=await mf.dispatchFetch(`http://localhost${url}/content`,{method:'PUT',headers:{Origin:origin,Cookie:cookies.owner!},body:'hello'});expect(upload.status).toBe(200);
    await json(`${url}/finalize`,'POST',{});await json(`${url}/finalize`,'POST',{});
    const file=await request(`${url}/content`);expect(file.status).toBe(200);expect(file.headers.get('Content-Disposition')).toContain('attachment');
    expect((await request(`${url}/content`,'GET',undefined,'outsider')).status).toBe(404);
  });
  it('stores private recordings, persists audio blocks, and supports seeking',async()=>{
    const p=await json('/api/v1/pages','POST',{parentId:pageId,kind:'note',title:'Recorded note'});
    const bytes=new Uint8Array([0x1a,0x45,0xdf,0xa3,...new TextEncoder().encode('webm recorded audio')]);
    const asset=await json(`/api/v1/pages/${p.id}/assets`,'POST',{filename:'Recording.webm',mediaType:'audio/webm',size:bytes.length},'editor');
    const url=`/api/v1/assets/${asset.id}`;
    expect((await request(`${url}/content`,'GET',undefined,'viewer')).status).toBe(404);
    const put=await mf.dispatchFetch(`http://localhost${url}/content`,{method:'PUT',headers:{Origin:origin,Cookie:cookies.editor!},body:bytes});
    expect(put.status).toBe(200);
    expect((await json(`${url}/finalize`,'POST',{},'editor')).mediaType).toBe('audio/webm');
    const file=await request(`${url}/content`,'GET',undefined,'viewer');
    expect(file.status).toBe(200);expect(file.headers.get('Content-Type')).toBe('audio/webm');
    expect(file.headers.get('Content-Disposition')).toContain('inline');
    expect(file.headers.get('Accept-Ranges')).toBe('bytes');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
    const range=await request(`${url}/content`,'GET',undefined,'viewer',{Range:'bytes=4-7'});
    expect(range.status).toBe(206);expect(range.headers.get('Content-Range')).toBe(`bytes 4-7/${bytes.length}`);
    expect(range.headers.get('Content-Length')).toBe('4');expect(await range.text()).toBe('webm');
    const suffix=await request(`${url}/content`,'GET',undefined,'viewer',{Range:'bytes=-5'});
    expect(suffix.status).toBe(206);expect(await suffix.text()).toBe('audio');
    expect((await request(`${url}/content`,'GET',undefined,'viewer',{Range:'bytes=9999-'})).status).toBe(416);
    expect((await request(`${url}/content`,'GET',undefined,'outsider',{Range:'bytes=4-7'})).status).toBe(404);
    expect((await request(`${url}/content`,'GET',undefined,'anonymous')).status).toBe(401);
    expect((await request(`/api/v1/pages/${p.id}/assets`,'POST',{filename:'bad.webm',mediaType:'audio/webm',size:10},'viewer')).status).toBe(403);
    const path=`/api/v1/pages/${p.id}/document`,initial=await json(path);
    const document={type:'doc',content:[{type:'audio',attrs:{assetId:asset.id,title:'Audio recording',duration:12}}]};
    await json(path,'PUT',{document,generation:initial.generation,expectedSequence:0,operationId:'recorded-audio-save'},'editor');
    expect((await json(path,'GET',undefined,'viewer')).document).toEqual(document);
    const copy=await json(`/api/v1/pages/${p.id}/duplicate`,'POST');
    const copied=(await json(`/api/v1/pages/${(copy.page as {id:string}).id}/document`)).document as typeof document;
    const copiedAsset=copied.content[0]!.attrs.assetId;
    expect(copiedAsset).not.toBe(asset.id);
    expect((await request(`/api/v1/assets/${copiedAsset}/content`)).headers.get('Content-Type')).toBe('audio/webm');
    await json(`/api/v1/pages/${p.id}/trash`,'POST',{});
    expect((await request(`${url}/content`,'GET',undefined,'viewer')).status).toBe(404);
  });
  it('rejects files pretending to be audio',async()=>{
    const asset=await json(`/api/v1/pages/${pageId}/assets`,'POST',{filename:'fake.webm',mediaType:'audio/webm',size:5});
    const url=`/api/v1/assets/${asset.id}`;
    const put=await mf.dispatchFetch(`http://localhost${url}/content`,{method:'PUT',headers:{Origin:origin,Cookie:cookies.owner!},body:'hello'});
    expect(put.status).toBe(422);
    expect((await request(`${url}/finalize`,'POST',{})).status).toBe(409);
    await json(url,'DELETE');
  });
  it('requires correct invitation recipient and explicit acceptance',async()=>{
    const inv=await json(`/api/v1/pages/${pageId}/invitations`,'POST',{email:'outsider@example.com',role:'viewer'});
    const row=await db.prepare('SELECT digest FROM invitations WHERE id=?').bind(inv.id).first();expect(row).toBeTruthy();
    const token='test-accept-token',digest=Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');await db.prepare('UPDATE invitations SET digest=? WHERE id=?').bind(digest,inv.id).run();
    expect((await request('/api/v1/invitations/accept','POST',{token},'viewer')).status).toBe(404);
    expect((await request(`/api/v1/pages/${pageId}`,'GET',undefined,'outsider')).status).toBe(404);
    await json('/api/v1/invitations/accept','POST',{token},'outsider');
    expect((await request(`/api/v1/pages/${pageId}`,'GET',undefined,'outsider')).status).toBe(200);
  });
  it('publishes a note to anyone with the link and hides it again',async()=>{
    const path=`/api/v1/pages/${pageId}/public-link`;
    expect((await request(path,'GET',undefined,'editor')).status).toBe(403);
    expect((await json(path)).enabled).toBe(false);
    const published=await json(path,'PUT',{enabled:true});
    const token=String(published.url).split('/p/')[1]!;
    expect(token.length).toBeGreaterThan(20);
    const open=await request(`/api/v1/public/${token}`,'GET',undefined,'anonymous');
    expect(open.status).toBe(200);
    const body=await open.json() as {data:{title:string;document:{content:{type:string;text?:string}[]}}};
    expect(body.data.title).toBe('Research updated');
    expect(JSON.stringify(body.data.document)).not.toContain('assetId');
    expect((await request(`/api/v1/public/${token}`,'GET',undefined,'anonymous')).status).toBe(200);
    expect((await request(`/api/v1/pages/${childId}/public-link`,'PUT',{enabled:true},'editor')).status).toBe(403);
    expect((await request(`/api/v1/pages/${databaseId}/public-link`,'PUT',{enabled:true})).status).toBe(422);
    await json(path,'PUT',{enabled:false});
    expect((await request(`/api/v1/public/${token}`,'GET',undefined,'anonymous')).status).toBe(404);
    const again=await json(path,'PUT',{enabled:true});
    expect(String(again.url).split('/p/')[1]).not.toBe(token);
  });
  it('persists Yjs with durable ACK and rejects viewer mutations',async()=>{
    async function socket(who:string){const r=await mf.dispatchFetch(`http://localhost/collab/pages/${pageId}`,{headers:{Origin:origin,Cookie:cookies[who]!,Upgrade:'websocket'}});expect(r.status,r.status===101?'WebSocket upgrade':await r.text()).toBe(101);const ws=r.webSocket!;ws.accept();return ws;}
    const editor=await socket('owner'),viewer=await socket('viewer');
    const source=prosemirrorJSONToYDoc(schema,{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Durable text'}]}]},'body');
    const update=Buffer.from(Y.encodeStateAsUpdate(source)).toString('base64');
    const message={type:'update',protocol:1,schemaVersion:1,generation:1,operationId:'edit-1',update};
    const received=(ws:typeof editor,type:string)=>new Promise<Record<string,unknown>>((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(`Missing ${type}`)),5000);ws.addEventListener('message',event=>{const data=JSON.parse(String(event.data)) as Record<string,unknown>;if(data.type===type){clearTimeout(timer);resolve(data);}});});
    const denied=received(viewer,'error');viewer.send(JSON.stringify(message));expect((await denied).code).toBe('FORBIDDEN');
    const ack=received(editor,'ack');editor.send(JSON.stringify(message));expect((await ack).sequence).toBe(1);
    const response=await request(`/api/v1/pages/${pageId}/export?format=json`);expect(response.status).toBe(200);expect(await response.text()).toContain('Durable text');
    const bad=received(editor,'error');editor.send(JSON.stringify({...message,type:'sync-reply',operationId:'bad'}));expect((await bad).code).toBe('FORBIDDEN');editor.close();viewer.close();source.destroy();
  });
  it('exports all queried data and denies row grants',async()=>{
    const csv=await request(`/api/v1/databases/${databaseId}/export`,'POST',{});expect(csv.status).toBe(200);expect(await csv.text()).toContain('One');
    expect((await request(`/api/v1/pages/${rowId}/invitations`,'POST',{email:'viewer@example.com',role:'viewer'})).status).toBe(422);
  });
  it('guards the writing agent by edit access and configuration',async()=>{
    const path=`/api/v1/pages/${pageId}/agent`,body={prompt:'Proofread this.',document:'<p>Helo</p>'};
    expect((await request(path,'POST',body,'anonymous')).status).toBe(401);
    expect((await request(path,'POST',body,'viewer')).status).toBe(403);
    expect((await request(`/api/v1/pages/${databaseId}/agent`,'POST',body)).status).toBe(422);
    const r=await request(path,'POST',body,'editor');expect(r.status).toBe(503);
    expect(((await r.json()) as {error:{message:string}}).error.message).toContain('not configured');
  });
  it('meters both calls, refuses unsupported tasks, caps generation, and atomically reserves daily budget',async()=>{
    const fetchMock=createFetchMock();fetchMock.disableNetConnect();
    const pool=fetchMock.get('https://llm.test');
    const llmOptions={...options,fetchMock,bindings:{...options.bindings,LLM_API_KEY:'test',LLM_BASE_URL:'https://llm.test/v1',LLM_MODEL:'gcli/grok-4.7'}};
    await mf.setOptions(llmOptions);
    db=await mf.getD1Database('DB') as unknown as D1Database;
    const path=`/api/v1/pages/${pageId}/agent`;
    const body={prompt:'Summarize this note.',action:'summarize',document:'We visited Lisbon.'};
    const owner=(await db.prepare("SELECT id FROM user WHERE email='owner@example.com'").first<{id:string}>())!.id;
    const day=new Date().toISOString().slice(0,10);
    const mock=(content:string,tokens:number,finish='stop')=>pool.intercept({path:'/v1/chat/completions',method:'POST'}).reply(200,JSON.stringify({choices:[{message:{content},finish_reason:finish}],usage:{prompt_tokens:tokens-10,completion_tokens:10,total_tokens:tokens}}),{headers:{'content-type':'application/json'}});
    expect((await request(path,'POST',{...body,action:'table'})).status).toBe(422);
    expect((await request(path,'POST',{...body,document:'😀'.repeat(5000)})).status).toBe(422);
    expect((await request(`${path}/usage`,'GET',undefined,'viewer')).status).toBe(403);
    mock('{"allowed":true}',100);
    pool.intercept({path:'/v1/chat/completions',method:'POST'}).reply(200,JSON.stringify({choices:[{message:{content:'{"reply":"Summary ready.","mode":"insert","content":"<p>A trip to Lisbon.</p>"}'},finish_reason:'stop'}],usage:{prompt_tokens:180,completion_tokens:20,total_tokens:200}}));
    const result=await json(path,'POST',body);expect(result.mode).toBe('insert');
    expect(result.budget).toMatchObject({used:300,remaining:99700});
    mock('{"allowed":false}',100);
    expect((await json(path,'POST',{...body,prompt:'Write code.'})).mode).toBe('none');
    expect((await json(`${path}/usage`)).used).toBe(400);
    mock('{"allowed":true}',100);mock('',10,'in_progress');
    expect((await request(path,'POST',body)).status).toBe(503);
    expect((await json(`${path}/usage`)).used).toBeGreaterThan(400);
    // Concurrent near-limit requests cannot both reserve the same remaining budget.
    await db.prepare('UPDATE agent_usage SET tokens=90000 WHERE user_id=? AND day=?').bind(owner,day).run();
    mock('{"allowed":false}',9000);
    const responses=await Promise.all([request(path,'POST',body),request(path,'POST',body)]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,429]);
    expect((await json(`${path}/usage`)).used).toBe(99000);
    await db.prepare('DELETE FROM agent_usage WHERE user_id=?').bind(owner).run();
    fetchMock.assertNoPendingInterceptors();
    await mf.setOptions(options);
    db=await mf.getD1Database('DB') as unknown as D1Database;
  });
  it('saves formatted documents durably, detects conflicts, and preserves permissions',async()=>{
    const p=await json('/api/v1/pages','POST',{parentId:pageId,kind:'note',title:'Database saved document'}),path=`/api/v1/pages/${p.id}/document`;
    const initial=await json(path);expect(initial.sequence).toBe(0);
    const document={type:'doc',content:[{type:'paragraph',attrs:{textAlign:'center'},content:[{type:'text',text:'Saved in SQLite',marks:[{type:'textStyle',attrs:{fontSize:'24px',fontFamily:'Georgia',color:'#123456'}},{type:'highlight',attrs:{color:null}},{type:'link',attrs:{href:'https://example.com',target:'_blank',rel:'noopener noreferrer nofollow',class:null}}]}]}]};
    const input={document,generation:initial.generation,expectedSequence:0,operationId:'save-document-1'};
    expect((await request(path,'PUT',input,'viewer')).status).toBe(403);
    expect((await request(path,'GET',undefined,'anonymous')).status).toBe(401);
    // outsider acquired viewer access to the parent in the invitation test.
    const saved=await json(path,'PUT',input,'editor');expect(saved.sequence).toBe(1);
    expect((await json(path,'PUT',input,'editor')).sequence).toBe(1);
    const loaded=(await json(path,'GET',undefined,'viewer')).document as typeof document;
    expect(loaded.content[0]!.attrs).toEqual({textAlign:'center'});
    expect(loaded.content[0]!.content[0]!.text).toBe('Saved in SQLite');
    expect(loaded.content[0]!.content[0]!.marks).toEqual(expect.arrayContaining(document.content[0]!.content[0]!.marks));
    expect((await request(path,'PUT',{...input,operationId:'stale-save'},'editor')).status).toBe(409);
    expect((await request(path,'PUT',{...input,document:{type:'doc',content:[{type:'invalid'}]},operationId:'bad-save'})).status).toBe(422);
    const second={...input,expectedSequence:1,operationId:'save-document-2',document:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Second saved version'}]}]}};
    expect((await json(path,'PUT',second)).sequence).toBe(2);
    expect((await json(path)).document).toEqual(second.document);
    expect(await (await request(`/api/v1/pages/${p.id}/export?format=json`)).text()).toContain('Second saved version');
    const copy=await json(`/api/v1/pages/${p.id}/duplicate`,'POST');
    expect((await json(`/api/v1/pages/${(copy.page as {id:string}).id}/document`)).document).toEqual(second.document);
    expect((await request(`/api/v1/pages/${databaseId}/document`)).status).toBe(422);
    await json(`/api/v1/pages/${p.id}/trash`,'POST');
    expect((await request(path)).status).toBe(404);
    expect((await request(path,'PUT',second)).status).toBe(404);
  });
  it('recovers saved content after the Workers runtime restarts',async()=>{
    const p=await json('/api/v1/pages','POST',{parentId:null,kind:'note',title:'Restart persistence test'}),path=`/api/v1/pages/${p.id}/document`;
    const initial=await json(path);
    const document={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Survives a runtime restart'}]}]};
    await json(path,'PUT',{document,generation:initial.generation,expectedSequence:0,operationId:'restart-save'});
    await mf.setOptions(options);
    const loaded=await json(path);
    expect(loaded.sequence).toBe(1);expect(loaded.document).toEqual(document);
  });
});
