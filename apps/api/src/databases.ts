import { Hono } from 'hono';
import { z } from 'zod';
import type { AppContext } from './context';
import type { Actor, Env } from './env';
import { access, requireEdit } from '../../../packages/permissions';
import { ApiError, fail, id, now, one, rows, stmt } from './util';
import { createPage, detail } from './pages';

export interface Property {id:string;database_id:string;name:string;type:string;position:number;revision:number;deleted_at:number|null}
const types=z.enum(['text','number','checkbox','date','select','multi_select','status','url','email']);
const filterSchema=z.object({propertyId:z.string(),operator:z.enum(['eq','ne','contains','empty','not_empty','gt','gte','lt','lte','before','after','includes']),value:z.unknown().optional()}).strict();
export const querySchema=z.object({filters:z.array(filterSchema).max(10).default([]),sorts:z.array(z.object({propertyId:z.string(),direction:z.enum(['asc','desc'])})).max(3).default([]),cursor:z.string().optional(),limit:z.number().int().min(1).max(100).default(50)});
const viewConfig=z.object({filters:z.array(filterSchema).max(10).optional(),sorts:z.array(z.object({propertyId:z.string(),direction:z.enum(['asc','desc'])})).max(3).optional(),columns:z.array(z.object({propertyId:z.string(),width:z.number().min(50).max(2000).optional(),hidden:z.boolean().optional()})).max(50).optional()}).strict();
async function database(env:Env,a:Actor,p:string,edit=false){const f=await access(env,a,p);if(f.page.kind!=='database')fail(404,'NOT_FOUND','Database unavailable.');if(edit)requireEdit(f.role);return f;}
export async function validateValue(env:Env,p:Property,value:unknown):Promise<unknown>{
  if(value===null)return p.type==='checkbox'?false:null;
  switch(p.type){
    case 'text':return z.string().max(10000).parse(value);
    case 'number':return z.number().finite().parse(value);
    case 'checkbox':return z.boolean().parse(value);
    case 'date':{const v=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(value);if(Number.isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(422,'VALIDATION_ERROR','Invalid date.');return v;}
    case 'url':{const v=z.string().url().max(4096).parse(value);if(!['http:','https:'].includes(new URL(v).protocol))fail(422,'VALIDATION_ERROR','Invalid URL scheme.');return v;}
    case 'email':return z.string().email().max(320).parse(value);
    case 'select':case 'status':case 'multi_select':{
      const values=p.type==='multi_select'?z.array(z.string()).max(100).parse(value):[z.string().parse(value)];
      if(new Set(values).size!==values.length)fail(422,'VALIDATION_ERROR','Duplicate option.');
      for(const v of values)if(!await one(env.DB,'SELECT id FROM options WHERE id=? AND property_id=? AND deleted_at IS NULL',v,p.id))fail(422,'VALIDATION_ERROR','Option unavailable.');
      return p.type==='multi_select'?values:values[0];
    }
    default:return fail(422,'VALIDATION_ERROR','System properties are read-only.');
  }
}
export const databases=new Hono<AppContext>();
databases.get('/databases/:databaseId',async c=>{
  const p=c.req.param('databaseId');await database(c.env,c.get('actor'),p);
  return c.json({data:{page:await detail(c.env,c.get('actor'),p),properties:await rows(c.env.DB,'SELECT * FROM properties WHERE database_id=? ORDER BY position,id',p),options:await rows(c.env.DB,'SELECT o.* FROM options o JOIN properties p ON p.id=o.property_id WHERE p.database_id=?',p),views:(await rows<{config:string}>(c.env.DB,'SELECT * FROM views WHERE database_id=?',p)).map(v=>({...v,config:JSON.parse(v.config)}))}});
});
databases.post('/databases/:databaseId/properties',async c=>{
  const p=c.req.param('databaseId');await database(c.env,c.get('actor'),p,true);
  const b=z.object({name:z.string().trim().min(1).max(80),type:types}).strict().parse(await c.req.json()),n=await one<{n:number}>(c.env.DB,'SELECT count(*) n FROM properties WHERE database_id=? AND deleted_at IS NULL',p);
  if(n!.n>=50)fail(422,'LIMIT_EXCEEDED','Maximum 50 properties.');
  const propertyId=id();await stmt(c.env.DB,'INSERT INTO properties(id,database_id,name,type,position) VALUES(?,?,?,?,?)',propertyId,p,b.name,b.type,now()).run();
  if(b.type==='status')for(const [i,label] of ['Not started','In progress','Done'].entries())await stmt(c.env.DB,'INSERT INTO options(id,property_id,label,position) VALUES(?,?,?,?)',id(),propertyId,label,i).run();
  return c.json({data:await one(c.env.DB,'SELECT * FROM properties WHERE id=?',propertyId)},201);
});
for(const method of ['patch','delete'] as const)databases[method]('/databases/:databaseId/properties/:propertyId',async c=>{
  const db=c.req.param('databaseId'),p=c.req.param('propertyId');await database(c.env,c.get('actor'),db,true);
  const f=await one<Property>(c.env.DB,'SELECT * FROM properties WHERE id=? AND database_id=?',p,db);if(!f)fail(404,'NOT_FOUND','Property unavailable.');
  const b=z.object({expectedRevision:z.number().int().min(0),name:z.string().trim().min(1).max(80).optional(),position:z.number().finite().optional(),type:types.optional()}).strict().parse(await c.req.json());
  if(f.revision!==b.expectedRevision)throw new ApiError(409,'CONFLICT','Property changed.',{latest:f});
  if(['title','created_time','updated_time'].includes(f.type)&&(method==='delete'||b.type))fail(422,'VALIDATION_ERROR','Protected property.');
  if(b.type&&b.type!==f.type&&await one(c.env.DB,"SELECT row_id FROM cells WHERE property_id=? AND value IS NOT NULL AND value!='null' LIMIT 1",p))fail(422,'VALIDATION_ERROR','Create a new property to change type.');
  await stmt(c.env.DB,'UPDATE properties SET name=coalesce(?,name),position=coalesce(?,position),type=coalesce(?,type),deleted_at=?,revision=revision+1 WHERE id=?',b.name??null,b.position??null,b.type??null,method==='delete'?now():f.deleted_at,p).run();
  return c.json({data:await one(c.env.DB,'SELECT * FROM properties WHERE id=?',p)});
});
databases.post('/databases/:databaseId/properties/:propertyId/restore',async c=>{
  const db=c.req.param('databaseId'),p=c.req.param('propertyId');await database(c.env,c.get('actor'),db,true);
  const f=await one<Property>(c.env.DB,'SELECT * FROM properties WHERE id=? AND database_id=?',p,db);if(!f||!f.deleted_at||f.deleted_at<now()-30*86400000)fail(404,'NOT_FOUND','Property unavailable.');
  const count=await one<{n:number}>(c.env.DB,'SELECT count(*) n FROM properties WHERE database_id=? AND deleted_at IS NULL',db);if(count!.n>=50)fail(422,'LIMIT_EXCEEDED','Maximum 50 properties.');
  await stmt(c.env.DB,'UPDATE properties SET deleted_at=NULL,revision=revision+1 WHERE id=?',p).run();return c.json({data:await one(c.env.DB,'SELECT * FROM properties WHERE id=?',p)});
});
databases.post('/databases/:databaseId/properties/:propertyId/options',async c=>{
  const db=c.req.param('databaseId'),p=c.req.param('propertyId');await database(c.env,c.get('actor'),db,true);
  const property=await one<Property>(c.env.DB,'SELECT * FROM properties WHERE id=? AND database_id=? AND deleted_at IS NULL',p,db);
  if(!property||!['select','multi_select','status'].includes(property.type))fail(422,'VALIDATION_ERROR','Property has no options.');
  const b=z.object({label:z.string().trim().min(1).max(80),color:z.string().max(32).default('gray')}).strict().parse(await c.req.json()),oid=id();
  await c.env.DB.batch([stmt(c.env.DB,'INSERT INTO options(id,property_id,label,color,position) VALUES(?,?,?,?,?)',oid,p,b.label,b.color,now()),stmt(c.env.DB,'UPDATE properties SET revision=revision+1 WHERE id=?',p)]);
  return c.json({data:await one(c.env.DB,'SELECT * FROM options WHERE id=?',oid)},201);
});
for(const method of ['patch','delete'] as const)databases[method]('/databases/:databaseId/properties/:propertyId/options/:optionId',async c=>{
  const db=c.req.param('databaseId'),p=c.req.param('propertyId'),oid=c.req.param('optionId');await database(c.env,c.get('actor'),db,true);
  const f=await one<{revision:number}>(c.env.DB,'SELECT p.revision FROM properties p JOIN options o ON o.property_id=p.id WHERE p.id=? AND p.database_id=? AND o.id=?',p,db,oid);if(!f)fail(404,'NOT_FOUND','Option unavailable.');
  const b=z.object({expectedRevision:z.number().int(),label:z.string().trim().min(1).max(80).optional(),color:z.string().max(32).optional(),position:z.number().finite().optional()}).strict().parse(await c.req.json());
  if(f.revision!==b.expectedRevision)fail(409,'CONFLICT','Property changed.');
  await c.env.DB.batch([stmt(c.env.DB,'UPDATE options SET label=coalesce(?,label),color=coalesce(?,color),position=coalesce(?,position),deleted_at=? WHERE id=?',b.label??null,b.color??null,b.position??null,method==='delete'?now():null,oid),stmt(c.env.DB,'UPDATE properties SET revision=revision+1 WHERE id=?',p)]);
  return c.json({data:{ok:true}});
});
databases.post('/databases/:databaseId/rows',async c=>{
  const db=c.req.param('databaseId');await database(c.env,c.get('actor'),db,true);
  const b=z.object({title:z.string().max(200).default('')}).strict().parse(await c.req.json());
  return c.json({data:await createPage(c.env,c.get('actor'),{parentId:db,kind:'database_row',title:b.title},c.get('operationId')||id())},201);
});
databases.patch('/databases/:databaseId/rows/:rowId/cells/:propertyId',async c=>{
  const db=c.req.param('databaseId'),r=c.req.param('rowId'),p=c.req.param('propertyId');await database(c.env,c.get('actor'),db,true);
  const row=(await access(c.env,c.get('actor'),r)).page;if(row.parent_id!==db||row.kind!=='database_row')fail(404,'NOT_FOUND','Row unavailable.');
  const prop=await one<Property>(c.env.DB,'SELECT * FROM properties WHERE id=? AND database_id=? AND deleted_at IS NULL',p,db);if(!prop)fail(404,'NOT_FOUND','Property unavailable.');
  const b=z.object({expectedRevision:z.number().int().min(0),value:z.unknown()}).strict().parse(await c.req.json()),value=await validateValue(c.env,prop,b.value);
  const old=await one<{revision:number;value:string}>(c.env.DB,'SELECT * FROM cells WHERE row_id=? AND property_id=?',r,p);
  if((old?.revision??0)!==b.expectedRevision)throw new ApiError(409,'CONFLICT','Cell changed.',{latest:old?{value:JSON.parse(old.value),revision:old.revision}:{value:null,revision:0},attempted:value});
  await c.env.DB.batch([stmt(c.env.DB,'INSERT INTO cells(row_id,property_id,value,text_value,number_value,revision,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(row_id,property_id) DO UPDATE SET value=excluded.value,text_value=excluded.text_value,number_value=excluded.number_value,revision=excluded.revision,updated_at=excluded.updated_at',r,p,JSON.stringify(value),typeof value==='string'?value:null,typeof value==='number'?value:typeof value==='boolean'?Number(value):null,b.expectedRevision+1,now()),stmt(c.env.DB,'UPDATE pages SET updated_at=? WHERE id=?',now(),r)]);
  return c.json({data:{value,revision:b.expectedRevision+1}});
});
for(const action of ['trash','restore','reorder'] as const)databases.post(`/databases/:databaseId/rows/:rowId/${action}`,async c=>{
  const db=c.req.param('databaseId'),r=c.req.param('rowId');await database(c.env,c.get('actor'),db,true);
  const row=await one<{parent_id:string;kind:string;deleted_at:number|null}>(c.env.DB,'SELECT * FROM pages WHERE id=?',r);if(!row||row.parent_id!==db||row.kind!=='database_row')fail(404,'NOT_FOUND','Row unavailable.');
  if(action==='reorder'){const b=z.object({position:z.number().finite()}).parse(await c.req.json());await stmt(c.env.DB,'UPDATE pages SET position=?,revision=revision+1 WHERE id=?',b.position,r).run();}
  else {if(action==='restore'&&row.deleted_at&&row.deleted_at<now()-30*86400000)fail(404,'NOT_FOUND','Row expired.');await stmt(c.env.DB,'UPDATE pages SET deleted_at=?,deletion_batch=?,revision=revision+1 WHERE id=?',action==='trash'?now():null,action==='trash'?id():null,r).run();}
  return c.json({data:{ok:true}});
});

export async function queryRows(env:Env,a:Actor,db:string,input:z.infer<typeof querySchema>,max=100){
  await database(env,a,db);
  const properties=await rows<Property>(env.DB,'SELECT * FROM properties WHERE database_id=? AND deleted_at IS NULL',db),byId=new Map(properties.map(p=>[p.id,p]));
  const joins:string[]=[],args:unknown[]=[],alias=new Map<string,string>();
  function expression(propertyId:string){
    const p=byId.get(propertyId);if(!p) return fail(422,'VALIDATION_ERROR','Unknown property in query.');
    if(p.type==='title')return 'p.title';if(p.type==='created_time')return 'p.created_at';if(p.type==='updated_time')return 'p.updated_at';
    let name=alias.get(p.id);if(!name){name=`c${alias.size}`;alias.set(p.id,name);joins.push(`LEFT JOIN cells ${name} ON ${name}.row_id=p.id AND ${name}.property_id=?`);args.push(p.id);}
    return ['number','checkbox'].includes(p.type)?`${name}.number_value`:p.type==='multi_select'?`${name}.value`:`${name}.text_value`;
  }
  const where:string[]=['p.parent_id=?',"p.kind='database_row'",'p.deleted_at IS NULL'],values:unknown[]=[db];
  for(const f of input.filters){const e=expression(f.propertyId),p=byId.get(f.propertyId)!;
    if(f.operator==='empty'){where.push(`(${e} IS NULL OR ${e}='' OR ${e}='[]')`);continue;}
    if(f.operator==='not_empty'){where.push(`(${e} IS NOT NULL AND ${e}<>'' AND ${e}<>'[]')`);continue;}
    if(f.operator==='contains'){if(!['text','title','url','email'].includes(p.type))fail(422,'VALIDATION_ERROR','Contains requires text.');where.push(`instr(lower(${e}),lower(?))>0`);values.push(z.string().max(10000).parse(f.value));continue;}
    if(f.operator==='includes'){if(p.type!=='multi_select')fail(422,'VALIDATION_ERROR','Includes requires multi-select.');where.push(`EXISTS(SELECT 1 FROM json_each(${e}) WHERE value=?)`);values.push(z.string().parse(f.value));continue;}
    const ops:Record<string,string>={eq:'=',ne:'<>',gt:'>',gte:'>=',lt:'<',lte:'<=',before:'<',after:'>'};
    if(['gt','gte','lt','lte'].includes(f.operator)&&!['number','created_time','updated_time'].includes(p.type))fail(422,'VALIDATION_ERROR','Numeric comparison requires a number.');
    if(['before','after'].includes(f.operator)&&!['date','created_time','updated_time'].includes(p.type))fail(422,'VALIDATION_ERROR','Date comparison requires a date.');
    const v=p.type==='title'?z.string().parse(f.value):['created_time','updated_time'].includes(p.type)?z.number().finite().parse(f.value):await validateValue(env,p,f.value);
    where.push(v===null?`${e} IS ${f.operator==='ne'?'NOT ':''}NULL`:`${e} ${ops[f.operator]} ?`);if(v!==null)values.push(typeof v==='boolean'?Number(v):v);
  }
  const sorts=input.sorts.map(s=>{const e=expression(s.propertyId);return `(${e} IS NULL) ASC,${e} ${s.direction==='asc'?'ASC':'DESC'}`;});
  const signature=await (await import('./util')).hash(JSON.stringify({db,filters:input.filters,sorts:input.sorts}));let offset=0;
  if(input.cursor){try{const cursor=JSON.parse(atob(input.cursor)) as {signature:string;offset:number};if(cursor.signature!==signature||!Number.isSafeInteger(cursor.offset)||cursor.offset<0||cursor.offset>10000)throw new Error();offset=cursor.offset;}catch{fail(422,'VALIDATION_ERROR','Invalid cursor.');}}
  const limit=Math.min(input.limit,max);
  const found=await rows<{id:string;title:string;created_at:number;updated_at:number}>(env.DB,`SELECT p.* FROM pages p ${joins.join(' ')} WHERE ${where.join(' AND ')} ORDER BY ${sorts.length?sorts.join(','):'p.position ASC'},p.id ASC LIMIT ? OFFSET ?`,...args,...values,limit+1,offset);
  const result=[];
  for(const r of found.slice(0,limit)){const cells=await rows<{property_id:string;value:string;revision:number}>(env.DB,'SELECT property_id,value,revision FROM cells WHERE row_id=?',r.id);result.push({...r,cells:Object.fromEntries(cells.map(x=>[x.property_id,{value:JSON.parse(x.value),revision:x.revision}]))});}
  return {data:result,meta:{nextCursor:found.length>limit?btoa(JSON.stringify({signature,offset:offset+limit})):null}};
}
databases.post('/databases/:databaseId/query',async c=>c.json(await queryRows(c.env,c.get('actor'),c.req.param('databaseId'),querySchema.parse(await c.req.json()))));
databases.post('/databases/:databaseId/views',async c=>{
  const db=c.req.param('databaseId');await database(c.env,c.get('actor'),db,true);
  const count=await one<{n:number}>(c.env.DB,'SELECT count(*) n FROM views WHERE database_id=?',db);if(count!.n>=20)fail(422,'LIMIT_EXCEEDED','Maximum 20 views.');
  const b=z.object({name:z.string().trim().min(1).max(80),config:viewConfig.default({})}).strict().parse(await c.req.json()),v=id();
  await stmt(c.env.DB,'INSERT INTO views(id,database_id,name,config) VALUES(?,?,?,?)',v,db,b.name,JSON.stringify(b.config)).run();return c.json({data:{id:v,...b,revision:0}},201);
});
for(const method of ['patch','delete'] as const)databases[method]('/databases/:databaseId/views/:viewId',async c=>{
  const db=c.req.param('databaseId'),v=c.req.param('viewId');await database(c.env,c.get('actor'),db,true);
  const old=await one<{revision:number;is_default:number}>(c.env.DB,'SELECT * FROM views WHERE id=? AND database_id=?',v,db);if(!old)fail(404,'NOT_FOUND','View unavailable.');
  const b=z.object({expectedRevision:z.number().int(),name:z.string().trim().min(1).max(80).optional(),config:viewConfig.optional()}).strict().parse(await c.req.json());if(old.revision!==b.expectedRevision)throw new ApiError(409,'CONFLICT','View changed.',{latest:old});
  if(method==='delete'){const others=await rows<{id:string}>(c.env.DB,'SELECT id FROM views WHERE database_id=? AND id<>?',db,v);if(!others.length)fail(422,'VALIDATION_ERROR','Keep at least one view.');await c.env.DB.batch([stmt(c.env.DB,'DELETE FROM views WHERE id=?',v),stmt(c.env.DB,'UPDATE views SET is_default=CASE WHEN ? THEN 1 ELSE is_default END WHERE id=?',old.is_default,others[0]!.id)]);}
  else await stmt(c.env.DB,'UPDATE views SET name=coalesce(?,name),config=coalesce(?,config),revision=revision+1 WHERE id=?',b.name??null,b.config?JSON.stringify(b.config):null,v).run();
  return c.json({data:{ok:true}});
});
