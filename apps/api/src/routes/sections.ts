import { Hono } from 'hono';
import { z } from 'zod';
import {
  columnInputSchema,
  entryCreateSchema,
  entryInputSchema,
  sectionInputSchema,
  sectionPatchSchema,
  type ColumnDTO,
  type ColumnType,
  type EntryDTO,
  type Page,
  type SectionDetailDTO,
  type Side,
} from '@shaadi/core';
import {
  atLeast,
  canConfigureSection,
  canCreateEntry,
  canCreateSection,
  columnAccess,
  forbiddenColumnWrites,
  isOwnerish,
  isSideLocked,
  type SectionAccess,
} from '@shaadi/permissions';
import { store, type ColumnRow } from '../store';
import { membersByIds, withWedding, type SectionRow, type WVars, type WeddingCtx } from '../context';
import { entryCtx, loadEntries, logActivity, projectEntry, sectionDTO, visibleEntries } from '../data';
import { ApiError, byKeyDesc, forbidden, notFound, paginate, parseBody, type PageKey } from '../lib';
import { columnRows } from '../seed';
import { inBackground, notifyAssigned } from '../push';

/** Values of deleted columns live under this prefix; column keys always start with a letter. */
export const ARCHIVED_PREFIX = '_deleted_';

export const sectionRoutes = new Hono<{ Variables: WVars }>();
sectionRoutes.use('*', withWedding);

export function requireLevel(w: WeddingCtx, sectionId: string, need: SectionAccess['level']) {
  const s = w.section(sectionId);
  const acc = w.access(s.id);
  // Don't reveal sections the member can't see at all
  if (acc.level === 'none') throw notFound('Section not found');
  if (!atLeast(acc.level, need)) throw forbidden('section_forbidden', `You can only view ${s.name}`);
  return { s, acc };
}

function sectionColumns(sectionId: string) {
  return store.find('columns', (c) => c.sectionId === sectionId).sort((a, b) => a.position - b.position);
}

function columnDTOs(acc: SectionAccess, cols: ColumnRow[]): ColumnDTO[] {
  return cols
    .map((c) => ({
      id: c.id,
      key: c.key,
      label: c.label,
      type: c.type as ColumnType,
      isSystem: c.isSystem,
      required: c.required,
      options: c.options,
      position: c.position,
      access: columnAccess(acc, c.key),
    }))
    .filter((c) => c.access !== 'hidden');
}

// ── sections ────────────────────────────────────────────────────────────────
sectionRoutes.get('/', async (c) => {
  const w = c.get('w');
  const includeArchived = c.req.query('archived') === 'true';
  const visible = w.sections.filter((s) => w.access(s.id).level !== 'none' && (includeArchived || !s.archived));
  const entries = loadEntries(w.wedding.id, { sectionIds: visible.map((s) => s.id) });
  return c.json(visible.map((s) => sectionDTO(w, s, entries.filter((e) => e.sectionId === s.id))));
});

sectionRoutes.post('/', async (c) => {
  const w = c.get('w');
  if (!canCreateSection(w.ctx)) throw forbidden('cannot_create_sections', 'Ask the owner to let you create sections');
  const body = await parseBody(c, sectionInputSchema);
  const keys = new Set<string>();
  const custom = body.columns.map((col) => {
    const key = uniqueKey(col.key ?? slug(col.label), keys);
    keys.add(key);
    return { ...col, key };
  });
  const id = await store.tx((tx) => {
    const all = store.find('sections', (x) => x.weddingId === w.wedding.id);
    const s = tx.insert('sections', {
      weddingId: w.wedding.id,
      name: body.name,
      type: body.type,
      icon: body.icon,
      color: body.color,
      isPrivate: body.isPrivate,
      budget: body.budget ?? null,
      position: Math.max(-1, ...all.map((x) => x.position)) + 1,
      createdBy: w.member.id,
    });
    for (const col of columnRows(s.id, s.type, custom)) tx.insert('columns', col);
    // Creators manage what they create
    if (!w.isOwnerish) {
      tx.insert('grants', { memberId: w.member.id, sectionId: s.id, level: 'manage', scope: 'all', grantedBy: w.member.id });
    }
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'section', entityId: s.id, sectionId: s.id, action: 'create', summary: `${w.member.name} added the ${s.name} section` });
    return s.id;
  });
  return c.json({ id }, 201);
});

sectionRoutes.get('/:sid', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  const cols = sectionColumns(s.id);
  const entries = loadEntries(w.wedding.id, { sectionIds: [s.id] });
  const dto: SectionDetailDTO = { ...sectionDTO(w, s, entries), columns: columnDTOs(acc, cols) };
  return c.json(dto);
});

sectionRoutes.patch('/:sid', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  if (!canConfigureSection(acc)) throw forbidden('section_forbidden', `You can't change ${s.name}`);
  const body = await parseBody(c, sectionPatchSchema);
  if (body.archived === false && !w.isOwnerish) throw forbidden('owner_only', 'Only the owner can restore archived sections');
  if (body.budget !== undefined && columnAccess(acc, 'final_amount') !== 'write') throw forbidden('column_forbidden', "You can't change this budget");
  await store.tx((tx) => {
    tx.update('sections', s.id, body);
    if (body.archived !== undefined) {
      logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'section', entityId: s.id, sectionId: s.id, action: body.archived ? 'archive' : 'restore', summary: `${w.member.name} ${body.archived ? 'archived' : 'restored'} ${s.name}` });
    }
  });
  return c.json({ ok: true });
});

/** Soft delete. Default sections that hold data must be archived instead. */
sectionRoutes.delete('/:sid', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  if (!canConfigureSection(acc)) throw forbidden('section_forbidden', `You can't delete ${s.name}`);
  if (s.isDefault && !w.isOwnerish) throw forbidden('owner_only', `Only the owner can delete ${s.name} — archive it instead`);
  await store.tx((tx) => {
    if (s.isDefault && store.findOne('entries', (e) => e.sectionId === s.id && !e.deletedAt)) {
      throw new ApiError(409, 'archive_instead', `${s.name} has entries — archive it instead`);
    }
    tx.update('sections', s.id, { deletedAt: new Date() });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'section', entityId: s.id, sectionId: s.id, action: 'delete', summary: `${w.member.name} deleted the ${s.name} section` });
  });
  return c.json({ ok: true });
});

// ── columns ─────────────────────────────────────────────────────────────────
const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'c_$1')
    .slice(0, 40) || 'column';

const uniqueKey = (base: string, taken: Set<string>) => {
  let k = base;
  for (let i = 2; taken.has(k); i++) k = `${base}_${i}`;
  return k;
};

sectionRoutes.post('/:sid/columns', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  if (!canConfigureSection(acc)) throw forbidden('section_forbidden', `You can't change columns in ${s.name}`);
  const body = await parseBody(c, columnInputSchema);
  const col = await store.tx((tx) => {
    const cols = sectionColumns(s.id);
    const key = uniqueKey(body.key ?? slug(body.label), new Set(cols.map((x) => x.key)));
    const col = tx.insert('columns', { sectionId: s.id, key, label: body.label, type: body.type, required: !!body.required, options: body.options ?? null, position: cols.length });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'column', entityId: col.id, sectionId: s.id, action: 'create', summary: `${w.member.name} added column "${col.label}" to ${s.name}` });
    return col;
  });
  // A new currency column follows the creator's money access straight away
  const accNow = col.type === 'currency' ? { ...acc, currencyKeys: [...(acc.currencyKeys ?? []), col.key] } : acc;
  return c.json(columnDTOs(accNow, [col])[0], 201);
});

const columnPatchSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  options: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  required: z.boolean().optional(),
  position: z.number().int().optional(),
});

sectionRoutes.patch('/:sid/columns/:cid', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  if (!canConfigureSection(acc)) throw forbidden('section_forbidden', `You can't change columns in ${s.name}`);
  const body = await parseBody(c, columnPatchSchema);
  const col = store.get('columns', c.req.param('cid'));
  if (!col || col.sectionId !== s.id) throw notFound('Column not found');
  // System columns: only rename / reorder, so totals keep working
  const set = col.isSystem ? { label: body.label, position: body.position } : body;
  await store.tx((tx) => tx.update('columns', col.id, set));
  return c.json({ ok: true });
});

sectionRoutes.delete('/:sid/columns/:cid', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  if (!canConfigureSection(acc)) throw forbidden('section_forbidden', `You can't change columns in ${s.name}`);
  const col = store.get('columns', c.req.param('cid'));
  if (!col || col.sectionId !== s.id) throw notFound('Column not found');
  if (col.isSystem) throw new ApiError(409, 'system_column', `"${col.label}" is needed for totals — it can be hidden, not deleted`);
  await store.tx((tx) => {
    tx.remove('columns', col.id);
    // Park the old values under a key no column can ever take, so a new column
    // with the same name starts empty instead of reviving them
    for (const e of store.find('entries', (x) => x.sectionId === s.id && x.data && col.key in x.data)) {
      const { [col.key]: value, ...rest } = e.data;
      tx.update('entries', e.id, { data: { ...rest, [`${ARCHIVED_PREFIX}${col.id}`]: value } });
    }
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'column', entityId: col.id, sectionId: s.id, action: 'delete', summary: `${w.member.name} removed column "${col.label}" from ${s.name}` });
  });
  return c.json({ ok: true });
});

// ── entries ─────────────────────────────────────────────────────────────────
sectionRoutes.get('/:sid/entries', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'read');
  const q = c.req.query();
  let rows = visibleEntries(w, loadEntries(w.wedding.id, { sectionIds: [s.id] }));
  // Filters only on columns the viewer can see, so they can't probe hidden values
  if (q.function && columnAccess(acc, 'function_id') !== 'hidden') rows = rows.filter((e) => e.functionId === q.function);
  if (q.side && columnAccess(acc, 'side') !== 'hidden') rows = rows.filter((e) => e.side === q.side);
  if (q.status && columnAccess(acc, 'status') !== 'hidden') rows = rows.filter((e) => e.status === q.status);
  const key = (e: { createdAt: Date; id: string }): PageKey => ({ ms: e.createdAt.getTime(), id: e.id });
  const page = paginate(rows.sort((a, b) => byKeyDesc(key(a), key(b))), key, { cursor: q.cursor, limit: q.limit });
  const members = membersByIds([...new Set(page.items.map((e) => e.createdBy))]);
  const dto: Page<EntryDTO> = { items: page.items.map((e) => projectEntry(w, acc, e, members)), nextCursor: page.nextCursor };
  return c.json(dto);
});

/** Maps API field names to column keys for permission checks. */
export const FIELD_TO_COLUMN: Record<string, string> = {
  title: 'title',
  functionId: 'function_id',
  side: 'side',
  splitBridePct: 'side',
  estimated: 'estimated',
  finalAmount: 'final_amount',
  dueDate: 'due_date',
  status: 'status',
  assigneeIds: 'assignee_ids',
  notes: 'notes',
};

const STATUS_BY_TYPE: Record<string, string[]> = {
  expense: ['planned', 'booked', 'partly_paid', 'paid', 'cancelled'],
  task: ['todo', 'doing', 'done'],
};
export const defaultStatus = (type: string) => (type === 'task' ? 'todo' : type === 'expense' ? 'planned' : 'active');

/** Shared validation for create + update. Returns the column keys being written. */
export function validateEntryWrite(
  w: WeddingCtx,
  s: SectionRow,
  acc: SectionAccess,
  body: Partial<z.infer<typeof entryInputSchema>>,
  /** The entry's current custom values when editing; absent when creating */
  current?: Record<string, unknown>,
) {
  const keys = Object.entries(FIELD_TO_COLUMN)
    .filter(([f]) => (body as Record<string, unknown>)[f] !== undefined)
    .map(([, k]) => k);
  const cols = sectionColumns(s.id);
  const custom = new Map(cols.filter((x) => !x.isSystem).map((x) => [x.key, x]));
  for (const k of Object.keys(body.data ?? {})) {
    if (!custom.has(k)) throw new ApiError(422, 'unknown_column', `Unknown column "${k}"`);
    keys.push(k);
  }
  const denied = forbiddenColumnWrites(acc, [...new Set(keys)]);
  if (denied.length) throw forbidden('column_forbidden', `You can't edit: ${denied.join(', ')}`, { columns: denied });

  if (body.status !== undefined) {
    const allowed = STATUS_BY_TYPE[s.type];
    if (allowed && !allowed.includes(body.status)) throw new ApiError(422, 'bad_status', `Status must be one of ${allowed.join(', ')}`);
  }
  if (body.functionId) {
    const f = store.get('functions', body.functionId);
    if (!f || f.weddingId !== w.wedding.id) throw new ApiError(422, 'bad_function', 'Function not found');
  }
  if (body.assigneeIds?.length) {
    const ids = new Set(body.assigneeIds);
    const ms = store.find('members', (m) => ids.has(m.id) && m.weddingId === w.wedding.id && m.status !== 'removed');
    if (ms.length !== new Set(body.assigneeIds).size) throw new ApiError(422, 'bad_assignee', 'Assignee not found');
    // Side-locked people can't see the other side's people, so they can't assign to them either
    if (isSideLocked(w.ctx) && ms.some((m) => m.side !== w.member.side && m.side !== 'shared' && !isOwnerish(m))) {
      throw new ApiError(422, 'bad_assignee', 'Assignee not found');
    }
  }
  // Required columns must end up filled — but only those this person can write,
  // so nobody is blocked by a column they can't even see
  const empty = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  const after = { ...(current ?? {}), ...(body.data ?? {}) };
  const missing = [...custom.values()].filter(
    (col) => col.required && columnAccess(acc, col.key) === 'write' && empty(after[col.key]) && (!current || (body.data !== undefined && col.key in body.data)),
  );
  if (missing.length) throw new ApiError(422, 'required_missing', `Please fill in: ${missing.map((m) => m.label).join(', ')}`, { columns: missing.map((m) => m.key) });

  for (const [k, v] of Object.entries(body.data ?? {})) {
    const col = custom.get(k)!;
    if (v === null) continue;
    if ((col.type === 'number' || col.type === 'currency') && (typeof v !== 'number' || !Number.isFinite(v))) throw new ApiError(422, 'bad_value', `${col.label} must be a number`);
    if (col.type === 'checkbox' && typeof v !== 'boolean') throw new ApiError(422, 'bad_value', `${col.label} must be yes/no`);
    if (col.type === 'select' && col.options && !col.options.includes(String(v))) throw new ApiError(422, 'bad_value', `${col.label} must be one of ${col.options.join(', ')}`);
    if (['text', 'long_text', 'phone', 'link', 'date'].includes(col.type) && (typeof v !== 'string' || v.length > 4000)) throw new ApiError(422, 'bad_value', `${col.label} must be text`);
  }
}

sectionRoutes.post('/:sid/entries', async (c) => {
  const w = c.get('w');
  const { s, acc } = requireLevel(w, c.req.param('sid'), 'write');
  const body = await parseBody(c, entryCreateSchema);
  const side: Side = body.side ?? (s.key === 'bridal_wear' ? 'bride' : s.key === 'groom_wear' ? 'groom' : w.member.side);
  const ctx = { side, assigneeIds: body.assigneeIds ?? [], functionId: body.functionId ?? null };
  if (!canCreateEntry(w.ctx, acc, ctx)) throw forbidden('scope_forbidden', 'You can only add entries for your side or functions');
  validateEntryWrite(w, s, acc, body);

  const created = await store.tx((tx) => {
    if (body.id && store.get('entries', body.id)) throw new ApiError(409, 'duplicate_id', 'An entry with this id already exists');
    const e = tx.insert('entries', {
      ...(body.id && { id: body.id }),
      weddingId: w.wedding.id,
      sectionId: s.id,
      functionId: ctx.functionId,
      side,
      splitBridePct: body.splitBridePct ?? 50,
      title: body.title,
      estimated: body.estimated ?? null,
      finalAmount: body.finalAmount ?? null,
      dueDate: body.dueDate ?? null,
      status: body.status ?? defaultStatus(s.type),
      assigneeIds: ctx.assigneeIds,
      notes: body.notes ?? null,
      data: body.data ?? {},
      createdBy: w.member.id,
    });
    logActivity(tx, {
      weddingId: w.wedding.id,
      actor: w.member.id,
      entity: 'entry',
      entityId: e.id,
      sectionId: s.id,
      action: 'create',
      summary: `${w.member.name} added "${e.title}" to ${s.name}`,
      meta: entryCtx(e) as unknown as Record<string, unknown>,
    });
    return e;
  });
  const members = membersByIds([w.member.id]);
  if (created.assigneeIds.length) inBackground(notifyAssigned(created, w.member.id));
  return c.json(projectEntry(w, acc, { ...created, paid: 0 }, members, []), 201);
});
