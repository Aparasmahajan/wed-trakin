import { Hono } from 'hono';
import { functionPatchSchema, functionSchema, type FunctionDTO } from '@shaadi/core';
import { store, type FunctionRow } from '../store';
import { withWedding, type WVars } from '../context';
import { logActivity } from '../data';
import { notFound, parseBody } from '../lib';

const toDTO = (f: FunctionRow): FunctionDTO => ({
  id: f.id,
  name: f.name,
  startsAt: f.startsAt?.toISOString() ?? null,
  venue: f.venue,
  hostSide: f.hostSide,
  budget: f.budget,
  notes: f.notes,
  position: f.position,
});

export const functionRoutes = new Hono<{ Variables: WVars }>();
functionRoutes.use('*', withWedding);

/** Every member can see the schedule; budgets only owners. */
functionRoutes.get('/', async (c) => {
  const w = c.get('w');
  const rows = store.find('functions', (f) => f.weddingId === w.wedding.id && !f.archived).sort((a, b) => a.position - b.position);
  return c.json(rows.map((f) => ({ ...toDTO(f), budget: w.isOwnerish ? f.budget : null })));
});

functionRoutes.post('/', async (c) => {
  const w = c.get('w');
  w.requireOwnerish();
  const body = await parseBody(c, functionSchema);
  const f = await store.tx((tx) => {
    const existing = store.find('functions', (x) => x.weddingId === w.wedding.id);
    const f = tx.insert('functions', {
      weddingId: w.wedding.id,
      name: body.name,
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      venue: body.venue ?? null,
      hostSide: body.hostSide,
      budget: body.budget ?? null,
      notes: body.notes ?? null,
      position: Math.max(-1, ...existing.map((e) => e.position)) + 1,
    });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'function', entityId: f.id, action: 'create', summary: `${w.member.name} added ${f.name}` });
    return f;
  });
  return c.json(toDTO(f), 201);
});

functionRoutes.patch('/:fid', async (c) => {
  const w = c.get('w');
  w.requireOwnerish();
  const { startsAt, ...rest } = await parseBody(c, functionPatchSchema);
  const set = { ...rest, ...(startsAt !== undefined && { startsAt: startsAt ? new Date(startsAt) : null }) };
  if (!Object.keys(set).length) return c.json({ ok: true });
  const f = await store.tx((tx) => {
    const cur = store.get('functions', c.req.param('fid'));
    if (!cur || cur.weddingId !== w.wedding.id) throw notFound('Function not found');
    return tx.update('functions', cur.id, set);
  });
  return c.json(toDTO(f));
});

/** Archive (keeps entries tagged to it). */
functionRoutes.delete('/:fid', async (c) => {
  const w = c.get('w');
  w.requireOwnerish();
  await store.tx((tx) => {
    const cur = store.get('functions', c.req.param('fid'));
    if (!cur || cur.weddingId !== w.wedding.id) throw notFound('Function not found');
    tx.update('functions', cur.id, { archived: true });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'function', entityId: cur.id, action: 'archive', summary: `${w.member.name} removed ${cur.name}` });
  });
  return c.json({ ok: true });
});
