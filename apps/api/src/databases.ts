import { Hono } from 'hono';
import { z } from 'zod';
import { databaseQuerySchema, editablePropertyTypeSchema, optionColorSchema, viewConfigSchema, type ViewConfig } from '@renote/contracts';
import type { AppContext } from './context';
import type { Actor, Env, PageRow } from './env';
import { access, readable, requireEdit } from '../../../packages/permissions';
import { ApiError, fail, hash, id, iso, now, one, rows, stmt } from './util';
import { createPage, detail } from './pages';

export interface Property { id: string; database_id: string; name: string; type: string; position: number; revision: number; deleted_at: number | null }
interface OptionRow { id: string; property_id: string; label: string; color: string; position: number; deleted_at: number | null }
interface ViewRow { id: string; database_id: string; name: string; config: string; revision: number; is_default: number }
interface CellRow { row_id: string; property_id: string; value: string | null; revision: number }

const DAY = 86400000;
const RETENTION = 30 * DAY;
const MAX_ROWS = 10000;
const SYSTEM_TYPES = ['title', 'created_time', 'updated_time'];
const OPTION_TYPES = ['select', 'multi_select', 'status'];
const TEXT_TYPES = ['text', 'title', 'url', 'email'];
/** Stored JSON values that count as "no value" for emptiness checks and type-change protection. */
const EMPTY_VALUES = "('null','[]','\"\"','false')";
const DEFAULT_STATUS = [['Not started', 'gray'], ['In progress', 'blue'], ['Done', 'green']] as const;

export const querySchema = databaseQuerySchema;

async function database(env: Env, a: Actor, p: string, edit = false) {
  const f = await access(env, a, p);
  if (f.page.kind !== 'database') fail(404, 'NOT_FOUND', 'Database unavailable.');
  if (edit) requireEdit(f.role);
  return f;
}

function toProperty(p: Property, valueCount = 0) {
  return { id: p.id, databaseId: p.database_id, name: p.name, type: p.type, position: p.position, revision: p.revision, deletedAt: p.deleted_at ? iso(p.deleted_at) : null, valueCount };
}
function toOption(o: OptionRow) {
  return { id: o.id, propertyId: o.property_id, label: o.label, color: o.color, position: o.position, deletedAt: o.deleted_at ? iso(o.deleted_at) : null };
}
function toView(v: ViewRow) {
  return { id: v.id, name: v.name, config: JSON.parse(v.config) as ViewConfig, revision: v.revision, isDefault: !!v.is_default };
}
function toRow(p: PageRow, cells: CellRow[]) {
  return { id: p.id, title: p.title, icon: p.icon, revision: p.revision, position: p.position, createdAt: iso(p.created_at), updatedAt: iso(p.updated_at), cells: Object.fromEntries(cells.map(c => [c.property_id, { value: c.value === null ? null : JSON.parse(c.value) as unknown, revision: c.revision }])) };
}

async function valueCounts(env: Env, db: string) {
  const counts = await rows<{ property_id: string; n: number }>(env.DB, `SELECT c.property_id, count(*) n FROM cells c JOIN pages p ON p.id=c.row_id WHERE p.parent_id=? AND c.value IS NOT NULL AND c.value NOT IN ${EMPTY_VALUES} GROUP BY c.property_id`, db);
  return new Map(counts.map(c => [c.property_id, c.n]));
}
async function propertyRow(env: Env, db: string, p: string) {
  const f = await one<Property>(env.DB, 'SELECT * FROM properties WHERE id=? AND database_id=?', p, db);
  if (!f) fail(404, 'NOT_FOUND', 'Property unavailable.');
  return f;
}
async function propertyResponse(env: Env, db: string, p: string) {
  return toProperty(await propertyRow(env, db, p), (await valueCounts(env, db)).get(p) ?? 0);
}
async function cellsFor(env: Env, rowIds: string[]) {
  if (!rowIds.length) return new Map<string, CellRow[]>();
  const found = await rows<CellRow>(env.DB, `SELECT row_id,property_id,value,revision FROM cells WHERE row_id IN (${rowIds.map(() => '?').join(',')})`, ...rowIds);
  const byRow = new Map<string, CellRow[]>();
  for (const c of found) byRow.set(c.row_id, [...(byRow.get(c.row_id) ?? []), c]);
  return byRow;
}
async function rowResponse(env: Env, rowId: string) {
  const p = await one<PageRow>(env.DB, 'SELECT * FROM pages WHERE id=?', rowId);
  if (!p) fail(404, 'NOT_FOUND', 'Row unavailable.');
  return toRow(p, (await cellsFor(env, [rowId])).get(rowId) ?? []);
}
async function liveRow(env: Env, a: Actor, db: string, r: string) {
  const row = (await access(env, a, r)).page;
  if (row.parent_id !== db || row.kind !== 'database_row') fail(404, 'NOT_FOUND', 'Row unavailable.');
  return row;
}
/** Saved views may only reference this database's own properties (live or restorable). */
async function checkViewReferences(env: Env, db: string, config: ViewConfig) {
  const ids = new Set((await rows<{ id: string }>(env.DB, 'SELECT id FROM properties WHERE database_id=?', db)).map(p => p.id));
  for (const ref of [...config.filters ?? [], ...config.sorts ?? [], ...config.columns ?? []]) if (!ids.has(ref.propertyId)) fail(422, 'VALIDATION_ERROR', 'View references an unknown property.');
}

export async function validateValue(env: Env, p: Property, value: unknown): Promise<unknown> {
  if (value === null) return p.type === 'checkbox' ? false : null;
  switch (p.type) {
    case 'text': return z.string().max(10000).parse(value);
    case 'number': return z.number().finite().parse(value);
    case 'checkbox': return z.boolean().parse(value);
    case 'date': { const v = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(value); if (Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) fail(422, 'VALIDATION_ERROR', 'Invalid date.'); return v; }
    case 'url': { const v = z.string().url().max(4096).parse(value); if (!['http:', 'https:'].includes(new URL(v).protocol)) fail(422, 'VALIDATION_ERROR', 'Invalid URL scheme.'); return v; }
    case 'email': return z.string().email().max(320).parse(value);
    case 'select': case 'status': case 'multi_select': {
      const values = p.type === 'multi_select' ? z.array(z.string()).max(100).parse(value) : [z.string().parse(value)];
      if (new Set(values).size !== values.length) fail(422, 'VALIDATION_ERROR', 'Duplicate option.');
      for (const v of values) if (!await one(env.DB, 'SELECT id FROM options WHERE id=? AND property_id=? AND deleted_at IS NULL', v, p.id)) fail(422, 'VALIDATION_ERROR', 'Option unavailable.');
      return p.type === 'multi_select' ? values : values[0];
    }
    default: return fail(422, 'VALIDATION_ERROR', 'System properties are read-only.');
  }
}

export const databases = new Hono<AppContext>();

/** Databases the actor can read, for linked-view pickers. */
databases.get('/databases', async c => {
  const a = c.get('actor'), q = (c.req.query('q') ?? '').trim().toLowerCase().slice(0, 200);
  const candidates = await rows<PageRow>(c.env.DB, `SELECT p.* FROM pages p WHERE p.kind='database' AND p.deleted_at IS NULL AND (p.workspace_id IN (SELECT id FROM workspaces WHERE owner_id=?) OR p.workspace_id IN (SELECT p2.workspace_id FROM grants g JOIN pages p2 ON p2.id=g.page_id WHERE g.user_id=?)) AND (?='' OR instr(lower(p.title),?)>0) ORDER BY p.updated_at DESC LIMIT 100`, a.id, a.id, q, q);
  const result = [];
  for (const p of candidates) {
    if (!await readable(c.env, a, p.id)) continue;
    const views = await rows<ViewRow>(c.env.DB, 'SELECT * FROM views WHERE database_id=? ORDER BY is_default DESC, rowid', p.id);
    result.push({ id: p.id, title: p.title, icon: p.icon, views: views.map(v => ({ id: v.id, name: v.name })) });
    if (result.length >= 50) break;
  }
  return c.json({ data: result });
});

databases.get('/databases/:databaseId', async c => {
  const db = c.req.param('databaseId'); await database(c.env, c.get('actor'), db);
  const counts = await valueCounts(c.env, db);
  const properties = await rows<Property>(c.env.DB, 'SELECT * FROM properties WHERE database_id=? AND (deleted_at IS NULL OR deleted_at>=?) ORDER BY position,id', db, now() - RETENTION);
  const options = await rows<OptionRow>(c.env.DB, 'SELECT o.* FROM options o JOIN properties p ON p.id=o.property_id WHERE p.database_id=? ORDER BY o.position,o.id', db);
  const views = await rows<ViewRow>(c.env.DB, 'SELECT * FROM views WHERE database_id=? ORDER BY is_default DESC, rowid', db);
  return c.json({ data: { page: await detail(c.env, c.get('actor'), db), properties: properties.map(p => toProperty(p, counts.get(p.id) ?? 0)), options: options.map(toOption), views: views.map(toView) } });
});

databases.post('/databases/:databaseId/properties', async c => {
  const db = c.req.param('databaseId'); await database(c.env, c.get('actor'), db, true);
  const b = z.object({ name: z.string().trim().min(1).max(80), type: editablePropertyTypeSchema }).strict().parse(await c.req.json());
  const n = await one<{ n: number; max: number | null }>(c.env.DB, 'SELECT count(*) n, max(position) max FROM properties WHERE database_id=? AND deleted_at IS NULL', db);
  if (n!.n >= 50) fail(422, 'LIMIT_EXCEEDED', 'Maximum 50 properties.');
  const propertyId = id(), queries = [stmt(c.env.DB, 'INSERT INTO properties(id,database_id,name,type,position) VALUES(?,?,?,?,?)', propertyId, db, b.name, b.type, (n!.max ?? 0) + 1)];
  if (b.type === 'status') for (const [i, [label, color]] of DEFAULT_STATUS.entries()) queries.push(stmt(c.env.DB, 'INSERT INTO options(id,property_id,label,color,position) VALUES(?,?,?,?,?)', id(), propertyId, label, color, i));
  await c.env.DB.batch(queries);
  return c.json({ data: await propertyResponse(c.env, db, propertyId) }, 201);
});

for (const method of ['patch', 'delete'] as const) databases[method]('/databases/:databaseId/properties/:propertyId', async c => {
  const db = c.req.param('databaseId'), p = c.req.param('propertyId'); await database(c.env, c.get('actor'), db, true);
  const f = await propertyRow(c.env, db, p);
  const b = z.object({ expectedRevision: z.number().int().min(0), name: z.string().trim().min(1).max(80).optional(), position: z.number().finite().optional(), type: editablePropertyTypeSchema.optional() }).strict().parse(await c.req.json());
  if (f.revision !== b.expectedRevision) throw new ApiError(409, 'CONFLICT', 'Property changed.', { latest: await propertyResponse(c.env, db, p) });
  if (f.deleted_at && method === 'patch') fail(422, 'VALIDATION_ERROR', 'Restore the property first.');
  if (SYSTEM_TYPES.includes(f.type) && (method === 'delete' || b.type)) fail(422, 'VALIDATION_ERROR', 'Protected property.');
  const changingType = method === 'patch' && b.type !== undefined && b.type !== f.type;
  if (changingType && await one(c.env.DB, `SELECT row_id FROM cells WHERE property_id=? AND value IS NOT NULL AND value NOT IN ${EMPTY_VALUES} LIMIT 1`, p)) fail(422, 'VALIDATION_ERROR', 'This property has values. Create a new property to use another type.');
  const queries = [stmt(c.env.DB, 'UPDATE properties SET name=coalesce(?,name),position=coalesce(?,position),type=coalesce(?,type),deleted_at=?,revision=revision+1 WHERE id=? AND revision=?', b.name ?? null, b.position ?? null, b.type ?? null, method === 'delete' ? now() : null, p, b.expectedRevision)];
  // Empty leftovers (false checkboxes, blank strings) would be invalid under the new type.
  if (changingType) queries.push(stmt(c.env.DB, 'DELETE FROM cells WHERE property_id=?', p));
  if (changingType && b.type === 'status' && !await one(c.env.DB, 'SELECT id FROM options WHERE property_id=? AND deleted_at IS NULL LIMIT 1', p)) for (const [i, [label, color]] of DEFAULT_STATUS.entries()) queries.push(stmt(c.env.DB, 'INSERT INTO options(id,property_id,label,color,position) VALUES(?,?,?,?,?)', id(), p, label, color, i));
  await c.env.DB.batch(queries);
  return c.json({ data: await propertyResponse(c.env, db, p) });
});

databases.post('/databases/:databaseId/properties/:propertyId/restore', async c => {
  const db = c.req.param('databaseId'), p = c.req.param('propertyId'); await database(c.env, c.get('actor'), db, true);
  const f = await propertyRow(c.env, db, p);
  if (!f.deleted_at || f.deleted_at < now() - RETENTION) fail(404, 'NOT_FOUND', 'Property unavailable.');
  const count = await one<{ n: number }>(c.env.DB, 'SELECT count(*) n FROM properties WHERE database_id=? AND deleted_at IS NULL', db);
  if (count!.n >= 50) fail(422, 'LIMIT_EXCEEDED', 'Maximum 50 properties.');
  await stmt(c.env.DB, 'UPDATE properties SET deleted_at=NULL,revision=revision+1 WHERE id=?', p).run();
  return c.json({ data: await propertyResponse(c.env, db, p) });
});

databases.post('/databases/:databaseId/properties/:propertyId/options', async c => {
  const db = c.req.param('databaseId'), p = c.req.param('propertyId'); await database(c.env, c.get('actor'), db, true);
  const property = await one<Property>(c.env.DB, 'SELECT * FROM properties WHERE id=? AND database_id=? AND deleted_at IS NULL', p, db);
  if (!property || !OPTION_TYPES.includes(property.type)) fail(422, 'VALIDATION_ERROR', 'Property has no options.');
  const b = z.object({ label: z.string().trim().min(1).max(80), color: optionColorSchema.default('gray') }).strict().parse(await c.req.json());
  const stats = await one<{ n: number; max: number | null }>(c.env.DB, 'SELECT count(*) n, max(position) max FROM options WHERE property_id=? AND deleted_at IS NULL', p);
  if (stats!.n >= 100) fail(422, 'LIMIT_EXCEEDED', 'Maximum 100 options.');
  const oid = id();
  await c.env.DB.batch([stmt(c.env.DB, 'INSERT INTO options(id,property_id,label,color,position) VALUES(?,?,?,?,?)', oid, p, b.label, b.color, (stats!.max ?? -1) + 1), stmt(c.env.DB, 'UPDATE properties SET revision=revision+1 WHERE id=?', p)]);
  return c.json({ data: toOption((await one<OptionRow>(c.env.DB, 'SELECT * FROM options WHERE id=?', oid))!) }, 201);
});

/** Deleting an option keeps cell references intact; clients render them as deleted options. */
for (const method of ['patch', 'delete'] as const) databases[method]('/databases/:databaseId/properties/:propertyId/options/:optionId', async c => {
  const db = c.req.param('databaseId'), p = c.req.param('propertyId'), oid = c.req.param('optionId'); await database(c.env, c.get('actor'), db, true);
  const f = await one<{ revision: number }>(c.env.DB, 'SELECT p.revision FROM properties p JOIN options o ON o.property_id=p.id WHERE p.id=? AND p.database_id=? AND o.id=?', p, db, oid);
  if (!f) fail(404, 'NOT_FOUND', 'Option unavailable.');
  const b = z.object({ expectedRevision: z.number().int(), label: z.string().trim().min(1).max(80).optional(), color: optionColorSchema.optional(), position: z.number().finite().optional() }).strict().parse(await c.req.json());
  if (f.revision !== b.expectedRevision) throw new ApiError(409, 'CONFLICT', 'Property changed.', { latest: await propertyResponse(c.env, db, p) });
  await c.env.DB.batch([
    method === 'delete' ? stmt(c.env.DB, 'UPDATE options SET deleted_at=? WHERE id=?', now(), oid) : stmt(c.env.DB, 'UPDATE options SET label=coalesce(?,label),color=coalesce(?,color),position=coalesce(?,position) WHERE id=?', b.label ?? null, b.color ?? null, b.position ?? null, oid),
    stmt(c.env.DB, 'UPDATE properties SET revision=revision+1 WHERE id=?', p),
  ]);
  return c.json({ data: { property: await propertyResponse(c.env, db, p), option: toOption((await one<OptionRow>(c.env.DB, 'SELECT * FROM options WHERE id=?', oid))!) } });
});

databases.post('/databases/:databaseId/rows', async c => {
  const db = c.req.param('databaseId'); await database(c.env, c.get('actor'), db, true);
  const b = z.object({ title: z.string().max(200).default('') }).strict().parse(await c.req.json());
  const count = await one<{ n: number }>(c.env.DB, "SELECT count(*) n FROM pages WHERE parent_id=? AND kind='database_row'", db);
  if (count!.n >= MAX_ROWS) fail(422, 'LIMIT_EXCEEDED', 'Maximum 10,000 rows per database.');
  const page = await createPage(c.env, c.get('actor'), { parentId: db, kind: 'database_row', title: b.title }, c.get('operationId') || id());
  return c.json({ data: await rowResponse(c.env, page.id) }, 201);
});

databases.get('/databases/:databaseId/deleted-rows', async c => {
  const db = c.req.param('databaseId'); await database(c.env, c.get('actor'), db);
  const found = await rows<PageRow>(c.env.DB, "SELECT * FROM pages WHERE parent_id=? AND kind='database_row' AND deleted_at>=? ORDER BY deleted_at DESC LIMIT 100", db, now() - RETENTION);
  return c.json({ data: found.map(p => ({ id: p.id, title: p.title, icon: p.icon, deletedAt: iso(p.deleted_at!), purgeAt: iso(p.deleted_at! + RETENTION) })) });
});

databases.get('/databases/:databaseId/rows/:rowId', async c => {
  const db = c.req.param('databaseId'), r = c.req.param('rowId'); await database(c.env, c.get('actor'), db);
  await liveRow(c.env, c.get('actor'), db, r);
  return c.json({ data: await rowResponse(c.env, r) });
});

databases.patch('/databases/:databaseId/rows/:rowId/cells/:propertyId', async c => {
  const db = c.req.param('databaseId'), r = c.req.param('rowId'), p = c.req.param('propertyId'), a = c.get('actor'); await database(c.env, a, db, true);
  await liveRow(c.env, a, db, r);
  const prop = await one<Property>(c.env.DB, 'SELECT * FROM properties WHERE id=? AND database_id=? AND deleted_at IS NULL', p, db);
  if (!prop) fail(404, 'NOT_FOUND', 'Property unavailable.');
  const b = z.object({ expectedRevision: z.number().int().min(0), value: z.unknown() }).strict().parse(await c.req.json());
  const value = await validateValue(c.env, prop, b.value);
  const conflict = async () => {
    const old = await one<CellRow>(c.env.DB, 'SELECT * FROM cells WHERE row_id=? AND property_id=?', r, p);
    return new ApiError(409, 'CONFLICT', 'This cell changed elsewhere.', { latest: old ? { value: old.value === null ? null : JSON.parse(old.value) as unknown, revision: old.revision } : { value: null, revision: 0 }, attempted: value });
  };
  const t = now(), next = b.expectedRevision + 1;
  const textValue = typeof value === 'string' ? value : null, numberValue = typeof value === 'number' ? value : typeof value === 'boolean' ? Number(value) : null;
  // The guarded upsert makes the revision check and write a single atomic statement.
  const write = b.expectedRevision === 0
    ? stmt(c.env.DB, 'INSERT OR IGNORE INTO cells(row_id,property_id,value,text_value,number_value,revision,updated_at) VALUES(?,?,?,?,?,1,?)', r, p, JSON.stringify(value), textValue, numberValue, t)
    : stmt(c.env.DB, 'UPDATE cells SET value=?,text_value=?,number_value=?,revision=?,updated_at=? WHERE row_id=? AND property_id=? AND revision=?', JSON.stringify(value), textValue, numberValue, next, t, r, p, b.expectedRevision);
  const result = await write.run();
  if (!result.meta.changes) throw await conflict();
  await c.env.DB.batch([stmt(c.env.DB, 'UPDATE pages SET updated_at=? WHERE id=?', t, r), stmt(c.env.DB, 'INSERT INTO audit(id,actor_id,action,resource_id,created_at) VALUES(?,?,?,?,?)', id(), a.id, 'cell.update', r, t)]);
  return c.json({ data: { value, revision: next } });
});

databases.post('/databases/:databaseId/rows/:rowId/trash', async c => {
  const db = c.req.param('databaseId'), r = c.req.param('rowId'), a = c.get('actor'); const f = await database(c.env, a, db, true);
  await liveRow(c.env, a, db, r);
  await c.env.DB.batch([stmt(c.env.DB, 'UPDATE pages SET deleted_at=?,deletion_batch=?,revision=revision+1 WHERE id=?', now(), id(), r), stmt(c.env.DB, 'UPDATE workspaces SET revision=revision+1 WHERE id=?', f.page.workspace_id)]);
  return c.json({ data: { id: r, status: 'trashed' } });
});

databases.post('/databases/:databaseId/rows/:rowId/restore', async c => {
  const db = c.req.param('databaseId'), r = c.req.param('rowId'); const f = await database(c.env, c.get('actor'), db, true);
  const row = await one<PageRow>(c.env.DB, 'SELECT * FROM pages WHERE id=?', r);
  if (!row || row.parent_id !== db || row.kind !== 'database_row' || !row.deleted_at || row.deleted_at < now() - RETENTION) fail(404, 'NOT_FOUND', 'Row unavailable.');
  await c.env.DB.batch([stmt(c.env.DB, 'UPDATE pages SET deleted_at=NULL,deletion_batch=NULL,revision=revision+1 WHERE id=?', r), stmt(c.env.DB, 'UPDATE workspaces SET revision=revision+1 WHERE id=?', f.page.workspace_id)]);
  return c.json({ data: await rowResponse(c.env, r) });
});

/** Places a row before another live row (or last) in the manual, unsorted order. */
databases.post('/databases/:databaseId/rows/:rowId/reorder', async c => {
  const db = c.req.param('databaseId'), r = c.req.param('rowId'), a = c.get('actor'); await database(c.env, a, db, true);
  await liveRow(c.env, a, db, r);
  const b = z.object({ beforeRowId: z.string().nullable() }).strict().parse(await c.req.json());
  if (b.beforeRowId === r) fail(422, 'VALIDATION_ERROR', 'A row cannot move before itself.');
  const ordered = await rows<{ id: string; position: number }>(c.env.DB, "SELECT id,position FROM pages WHERE parent_id=? AND kind='database_row' AND deleted_at IS NULL AND id<>? ORDER BY position,id", db, r);
  const index = b.beforeRowId === null ? ordered.length : ordered.findIndex(x => x.id === b.beforeRowId);
  if (index < 0) fail(422, 'VALIDATION_ERROR', 'Unknown target row.');
  const prev = ordered[index - 1]?.position, next = ordered[index]?.position;
  let position = prev === undefined ? (next === undefined ? 0 : next - 1) : next === undefined ? prev + 1 : (prev + next) / 2;
  if (prev !== undefined && next !== undefined && (next - prev < 1e-6 || position === prev || position === next)) {
    ordered.splice(index, 0, { id: r, position: 0 });
    await c.env.DB.batch(ordered.map((x, i) => stmt(c.env.DB, 'UPDATE pages SET position=? WHERE id=?', i, x.id)));
    position = index;
  } else await stmt(c.env.DB, 'UPDATE pages SET position=? WHERE id=?', position, r).run();
  await stmt(c.env.DB, 'UPDATE pages SET revision=revision+1 WHERE id=?', r).run();
  return c.json({ data: await rowResponse(c.env, r) });
});

/** Filters may still match deleted options, because cells keep referencing them. */
async function filterOption(env: Env, p: Property, value: unknown) {
  const v = z.string().parse(value);
  if (!await one(env.DB, 'SELECT id FROM options WHERE id=? AND property_id=?', v, p.id)) fail(422, 'VALIDATION_ERROR', 'Option unavailable.');
  return v;
}

function dateStart(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const v = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(value), t = Date.parse(`${v}T00:00:00.000Z`);
  if (Number.isNaN(t)) fail(422, 'VALIDATION_ERROR', 'Invalid date.');
  return t;
}

/**
 * Filters and sorts run in SQL over every live row before pagination.
 * Empty values sort last in both directions; row ID is the final tie-breaker.
 * Unsorted queries follow the manual row order. Cursors are offsets bound to the query signature,
 * so concurrent inserts can shift a page boundary; clients restart from the first page when the query changes.
 */
export async function queryRows(env: Env, a: Actor, db: string, input: z.infer<typeof querySchema>, max = 100) {
  await database(env, a, db);
  const properties = await rows<Property>(env.DB, 'SELECT * FROM properties WHERE database_id=? AND deleted_at IS NULL', db), byId = new Map(properties.map(p => [p.id, p]));
  const joins: string[] = [], args: unknown[] = [], alias = new Map<string, string>();
  function column(p: Property) {
    let name = alias.get(p.id);
    if (!name) { name = `c${alias.size}`; alias.set(p.id, name); joins.push(`LEFT JOIN cells ${name} ON ${name}.row_id=p.id AND ${name}.property_id=?`); args.push(p.id); }
    return name;
  }
  function expression(propertyId: string) {
    const p = byId.get(propertyId); if (!p) return fail(422, 'VALIDATION_ERROR', 'Unknown property in query.');
    if (p.type === 'title') return 'p.title'; if (p.type === 'created_time') return 'p.created_at'; if (p.type === 'updated_time') return 'p.updated_at';
    const name = column(p);
    if (p.type === 'checkbox') return `coalesce(${name}.number_value,0)`;
    return p.type === 'number' ? `${name}.number_value` : p.type === 'multi_select' ? `${name}.value` : `${name}.text_value`;
  }
  const where: string[] = ['p.parent_id=?', "p.kind='database_row'", 'p.deleted_at IS NULL'], values: unknown[] = [db];
  for (const f of input.filters) {
    const e = expression(f.propertyId), p = byId.get(f.propertyId)!;
    if (f.operator === 'empty' || f.operator === 'not_empty') {
      if (p.type === 'checkbox' || p.type === 'created_time' || p.type === 'updated_time') fail(422, 'VALIDATION_ERROR', 'That property is never empty.');
      const empty = `(${e} IS NULL OR ${e}='' OR ${e}='[]' OR ${e}='null')`;
      where.push(f.operator === 'empty' ? empty : `NOT ${empty}`); continue;
    }
    if (f.operator === 'contains') { if (!TEXT_TYPES.includes(p.type)) fail(422, 'VALIDATION_ERROR', 'Contains requires text.'); where.push(`instr(lower(${e}),lower(?))>0`); values.push(z.string().max(10000).parse(f.value)); continue; }
    if (f.operator === 'includes') { if (p.type !== 'multi_select') fail(422, 'VALIDATION_ERROR', 'Includes requires multi-select.'); where.push(`EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(${e}) AND json_type(${e})='array' THEN ${e} ELSE '[]' END) WHERE value=?)`); values.push(await filterOption(env, p, f.value)); continue; }
    if (['gt', 'gte', 'lt', 'lte'].includes(f.operator) && p.type !== 'number') fail(422, 'VALIDATION_ERROR', 'Numeric comparison requires a number.');
    if (['before', 'after'].includes(f.operator)) {
      if (p.type === 'date') { const v = await validateValue(env, p, f.value); where.push(`${e} ${f.operator === 'before' ? '<' : '>'} ?`); values.push(v); continue; }
      if (p.type !== 'created_time' && p.type !== 'updated_time') fail(422, 'VALIDATION_ERROR', 'Date comparison requires a date.');
      // "After" a calendar day means from the start of the following UTC day.
      const start = dateStart(f.value);
      where.push(`${e} ${f.operator === 'before' ? '<' : '>='} ?`); values.push(f.operator === 'before' || typeof f.value === 'number' ? start : start + DAY); continue;
    }
    if (p.type === 'created_time' || p.type === 'updated_time') fail(422, 'VALIDATION_ERROR', 'Use before or after for timestamps.');
    if (p.type === 'multi_select') fail(422, 'VALIDATION_ERROR', 'Use includes for multi-select.');
    const ops: Record<string, string> = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    const v = p.type === 'title' ? z.string().max(200).parse(f.value) : OPTION_TYPES.includes(p.type) && f.value != null ? await filterOption(env, p, f.value) : await validateValue(env, p, f.value ?? null);
    if (v === null) { where.push(`${e} IS ${f.operator === 'ne' ? 'NOT ' : ''}NULL`); continue; }
    // "Is not X" keeps rows where the property is empty.
    where.push(f.operator === 'ne' ? `(${e} IS NULL OR ${e} <> ?)` : `${e} ${ops[f.operator]} ?`);
    values.push(typeof v === 'boolean' ? Number(v) : v);
  }
  const sorts = input.sorts.map(s => {
    const p = byId.get(s.propertyId); let e = expression(s.propertyId);
    if (p?.type === 'multi_select') fail(422, 'VALIDATION_ERROR', 'Multi-select properties cannot be sorted.');
    if (p && (p.type === 'select' || p.type === 'status')) e = `(SELECT position FROM options WHERE id=${e})`;
    const collate = p && TEXT_TYPES.includes(p.type) ? ' COLLATE NOCASE' : '';
    return `(${e} IS NULL OR ${e}='') ASC,${e}${collate} ${s.direction === 'asc' ? 'ASC' : 'DESC'}`;
  });
  const signature = await hash(JSON.stringify({ db, filters: input.filters, sorts: input.sorts }));
  let offset = 0;
  if (input.cursor) {
    try { const cursor = JSON.parse(atob(input.cursor)) as { signature: string; offset: number }; if (cursor.signature !== signature || !Number.isSafeInteger(cursor.offset) || cursor.offset < 0 || cursor.offset > MAX_ROWS) throw new Error(); offset = cursor.offset; }
    catch { fail(422, 'VALIDATION_ERROR', 'This page of results is out of date. Reload the view.'); }
  }
  const limit = Math.min(input.limit, max);
  const found = await rows<PageRow>(env.DB, `SELECT p.* FROM pages p ${joins.join(' ')} WHERE ${where.join(' AND ')} ORDER BY ${sorts.length ? `${sorts.join(',')},` : 'p.position ASC,'}p.id ASC LIMIT ? OFFSET ?`, ...args, ...values, limit + 1, offset);
  const page = found.slice(0, limit), cells = await cellsFor(env, page.map(r => r.id));
  return { data: page.map(r => toRow(r, cells.get(r.id) ?? [])), meta: { nextCursor: found.length > limit ? btoa(JSON.stringify({ signature, offset: offset + limit })) : null } };
}
databases.post('/databases/:databaseId/query', async c => c.json(await queryRows(c.env, c.get('actor'), c.req.param('databaseId'), querySchema.parse(await c.req.json()))));

databases.post('/databases/:databaseId/views', async c => {
  const db = c.req.param('databaseId'); await database(c.env, c.get('actor'), db, true);
  const count = await one<{ n: number }>(c.env.DB, 'SELECT count(*) n FROM views WHERE database_id=?', db);
  if (count!.n >= 20) fail(422, 'LIMIT_EXCEEDED', 'Maximum 20 views.');
  const b = z.object({ name: z.string().trim().min(1).max(80), config: viewConfigSchema.default({}) }).strict().parse(await c.req.json()), v = id();
  await checkViewReferences(c.env, db, b.config);
  await stmt(c.env.DB, 'INSERT INTO views(id,database_id,name,config) VALUES(?,?,?,?)', v, db, b.name, JSON.stringify(b.config)).run();
  return c.json({ data: toView((await one<ViewRow>(c.env.DB, 'SELECT * FROM views WHERE id=?', v))!) }, 201);
});

for (const method of ['patch', 'delete'] as const) databases[method]('/databases/:databaseId/views/:viewId', async c => {
  const db = c.req.param('databaseId'), v = c.req.param('viewId'); await database(c.env, c.get('actor'), db, true);
  const old = await one<ViewRow>(c.env.DB, 'SELECT * FROM views WHERE id=? AND database_id=?', v, db);
  if (!old) fail(404, 'NOT_FOUND', 'View unavailable.');
  const b = z.object({ expectedRevision: z.number().int(), name: z.string().trim().min(1).max(80).optional(), config: viewConfigSchema.optional() }).strict().parse(await c.req.json());
  if (old.revision !== b.expectedRevision) throw new ApiError(409, 'CONFLICT', 'This view changed elsewhere.', { latest: toView(old) });
  if (method === 'delete') {
    const others = await rows<{ id: string }>(c.env.DB, 'SELECT id FROM views WHERE database_id=? AND id<>? ORDER BY is_default DESC, rowid', db, v);
    if (!others.length) fail(422, 'VALIDATION_ERROR', 'Keep at least one view.');
    await c.env.DB.batch([stmt(c.env.DB, 'DELETE FROM views WHERE id=?', v), stmt(c.env.DB, 'UPDATE views SET is_default=CASE WHEN ? THEN 1 ELSE is_default END WHERE id=?', old.is_default, others[0]!.id)]);
    return c.json({ data: { id: v, deleted: true } });
  }
  if (b.config) await checkViewReferences(c.env, db, b.config);
  await stmt(c.env.DB, 'UPDATE views SET name=coalesce(?,name),config=coalesce(?,config),revision=revision+1 WHERE id=? AND revision=?', b.name ?? null, b.config ? JSON.stringify(b.config) : null, v, b.expectedRevision).run();
  return c.json({ data: toView((await one<ViewRow>(c.env.DB, 'SELECT * FROM views WHERE id=?', v))!) });
});
