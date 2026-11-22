import { Hono } from 'hono';
import { saveDocumentSchema } from '@renote/contracts';
import { access, requireEdit } from '../../../packages/permissions';
import { validateDocument } from '../../../packages/editor-schema';
import type { AppContext } from './context';
import { documentSnapshot, fail, internal, now, stmt } from './util';

export const documents = new Hono<AppContext>();

documents.get('/pages/:pageId/document', async c => {
  const pageId = c.req.param('pageId');
  const found = await access(c.env, c.get('actor'), pageId);
  if (found.page.kind === 'database') fail(422, 'VALIDATION_ERROR', 'Collections do not have document content.');
  if (!(await internal(c.env, pageId, '/initialize')).ok) fail(503, 'DEPENDENCY_UNAVAILABLE', 'Document is unavailable.');
  return c.json({ data: await documentSnapshot(c.env, pageId) });
});

documents.put('/pages/:pageId/document', async c => {
  const pageId = c.req.param('pageId');
  const found = await access(c.env, c.get('actor'), pageId);
  requireEdit(found.role);
  if (found.page.kind === 'database') fail(422, 'VALIDATION_ERROR', 'Collections do not have document content.');
  const input = saveDocumentSchema.parse(await c.req.json());
  try { validateDocument(input.document); }
  catch { fail(422, 'VALIDATION_ERROR', 'Invalid or oversized document.'); }
  if (!(await internal(c.env, pageId, '/initialize')).ok) fail(503, 'DEPENDENCY_UNAVAILABLE', 'Document is unavailable.');
  const response = await internal(c.env, pageId, '/save', { ...input, actorId: c.get('actor').id });
  if (response.status === 409) fail(409, 'CONFLICT', 'This document changed elsewhere. Your draft has been preserved.');
  if (!response.ok) fail(503, 'DEPENDENCY_UNAVAILABLE', 'Document could not be saved.');
  await stmt(c.env.DB, 'UPDATE pages SET updated_at=? WHERE id=?', now(), pageId).run();
  return c.json({ data: await response.json() });
});
