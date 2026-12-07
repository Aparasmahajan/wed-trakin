import { Hono } from 'hono';
import {
  createWeddingSchema,
  updateWeddingSchema,
  type ActivityDTO,
  type Page,
  type DashboardDTO,
  type MemberDTO,
  type Side,
  type WeddingDTO,
  type WeddingSummaryDTO,
  type WeddingTemplate,
} from '@shaadi/core';
import { canManageMember, canSeeEntry, columnAccess, isOwnerish, isSideLocked } from '@shaadi/permissions';
import type { AuthVars } from '../auth';
import { store, type TableName } from '../store';
import { membersByIds, withWedding, type MemberRow, type WVars, type WeddingCtx, type WeddingRow } from '../context';
import { canSeeReceipts, entryCtx, loadEntries, logActivity, projectEntry, visibleEntries } from '../data';
import { byKeyDesc, forbidden, paginate, parseBody, type PageKey } from '../lib';
import { seedWedding } from '../seed';

export const title = (w: Pick<WeddingRow, 'brideName' | 'groomName'>) => `${w.brideName} weds ${w.groomName}`;

export function memberDTO(m: MemberRow, viewer?: WeddingCtx): MemberDTO {
  const showPhone = !viewer || viewer.member.id === m.id || canManageMember(viewer.ctx, m) || viewer.isOwnerish;
  return {
    id: m.id,
    userId: m.userId ?? '',
    name: m.name,
    phone: showPhone ? m.phone : null,
    role: m.role,
    side: m.side,
    status: m.status,
    canCreateSections: m.canCreateSections,
    adminSections: m.adminAllSections ? 'all' : m.adminSectionIds,
    ...(m.status === 'invited' && showPhone && { inviteExpiresAt: m.inviteExpiresAt?.toISOString() ?? null }),
  };
}

export function weddingDTO(w: WeddingCtx): WeddingDTO {
  const wd = w.wedding;
  return {
    id: wd.id,
    title: title(wd),
    brideName: wd.brideName,
    groomName: wd.groomName,
    date: wd.date,
    city: wd.city,
    template: wd.template as WeddingTemplate,
    totalBudget: w.isOwnerish ? wd.totalBudget : null,
    approvalThreshold: wd.approvalThreshold,
    myRole: w.member.role,
    mySide: w.member.side,
    me: memberDTO(w.member, w),
  };
}

export const weddingRoutes = new Hono<{ Variables: AuthVars }>();

weddingRoutes.get('/', async (c) => {
  const rows = store
    .find('members', (m) => m.userId === c.get('userId') && m.status === 'active')
    .map((m) => ({ m, w: store.get('weddings', m.weddingId) }))
    .filter((r): r is { m: typeof r.m; w: NonNullable<typeof r.w> } => !!r.w)
    .sort((a, b) => b.w.createdAt.getTime() - a.w.createdAt.getTime());
  return c.json(
    rows.map(
      ({ w, m }): WeddingSummaryDTO => ({
        id: w.id,
        title: title(w),
        brideName: w.brideName,
        groomName: w.groomName,
        date: w.date,
        city: w.city,
        myRole: m.role,
        mySide: m.side,
      }),
    ),
  );
});

weddingRoutes.post('/', async (c) => {
  const body = await parseBody(c, createWeddingSchema);
  const userId = c.get('userId');
  const user = store.get('users', userId);
  if (!user) throw forbidden('unauthenticated', 'Please log in');
  const id = await store.tx((tx) => {
    const w = tx.insert('weddings', {
      brideName: body.brideName,
      groomName: body.groomName,
      date: body.date ?? null,
      city: body.city ?? null,
      template: body.template,
      totalBudget: body.totalBudget ?? null,
      ownerUserId: userId,
    });
    const owner = tx.insert('members', { weddingId: w.id, userId, name: user.name, phone: user.phone, role: 'owner', side: body.mySide, status: 'active', canCreateSections: true });
    seedWedding(tx, w.id, body.template, owner.id);
    logActivity(tx, { weddingId: w.id, actor: owner.id, entity: 'wedding', entityId: w.id, action: 'create', summary: `${user.name} created ${title(w)}` });
    return w.id;
  });
  return c.json({ id }, 201);
});

// ── wedding-scoped ──────────────────────────────────────────────────────────
export const weddingScoped = new Hono<{ Variables: WVars }>();
weddingScoped.use('*', withWedding);

weddingScoped.get('/', (c) => c.json(weddingDTO(c.get('w'))));

weddingScoped.patch('/', async (c) => {
  const w = c.get('w');
  w.requireOwnerish();
  const body = await parseBody(c, updateWeddingSchema);
  await store.tx((tx) => tx.update('weddings', w.wedding.id, body));
  return c.json({ ok: true });
});

weddingScoped.delete('/', async (c) => {
  const w = c.get('w');
  if (w.member.role !== 'owner') throw forbidden('owner_only', 'Only the owner can delete the wedding');
  const wid = w.wedding.id;
  await store.tx((tx) => {
    // Blank every row of this wedding in every tab
    const sectionIds = new Set(store.find('sections', (s) => s.weddingId === wid).map((s) => s.id));
    const memberIds = new Set(store.find('members', (m) => m.weddingId === wid).map((m) => m.id));
    for (const col of store.find('columns', (x) => sectionIds.has(x.sectionId))) tx.remove('columns', col.id);
    for (const g of store.find('grants', (x) => memberIds.has(x.memberId))) tx.remove('grants', g.id);
    for (const t of ['activity', 'payments', 'entries', 'sections', 'functions', 'members'] as const satisfies readonly TableName[]) {
      for (const r of store.find(t, (x: { weddingId: string }) => x.weddingId === wid)) tx.remove(t, r.id);
    }
    tx.remove('weddings', wid);
  });
  return c.json({ ok: true });
});

weddingScoped.get('/dashboard', async (c) => {
  const w = c.get('w');
  const expenseSections = w.sections.filter((s) => s.type === 'expense' && !s.archived);
  const all = loadEntries(w.wedding.id, { sectionIds: expenseSections.map((s) => s.id) });
  const fns = store.find('functions', (f) => f.weddingId === w.wedding.id);

  const dash: DashboardDTO = {
    totalBudget: w.isOwnerish ? w.wedding.totalBudget : null,
    committed: 0,
    paid: 0,
    bySide: { bride: { committed: 0, paid: 0 }, groom: { committed: 0, paid: 0 }, shared: { committed: 0, paid: 0 } },
    byFunction: [],
    upcomingDues: [],
    myOpenTasks: 0,
  };
  const byFn = new Map<string | null, { committed: number; paid: number }>();
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

  for (const e of visibleEntries(w, all)) {
    if (e.status === 'cancelled') continue;
    const acc = w.access(e.sectionId);
    // Only count money the viewer is allowed to see
    const seeCommitted = columnAccess(acc, 'final_amount') !== 'hidden' && columnAccess(acc, 'estimated') !== 'hidden';
    const seePaid = columnAccess(acc, 'paid') !== 'hidden';
    const committed = seeCommitted ? (e.finalAmount ?? e.estimated ?? 0) : 0;
    const paid = seePaid ? e.paid : 0;
    dash.committed += committed;
    dash.paid += paid;
    if (columnAccess(acc, 'side') !== 'hidden') {
      dash.bySide[e.side as Side].committed += committed;
      dash.bySide[e.side as Side].paid += paid;
    }
    const fk = columnAccess(acc, 'function_id') !== 'hidden' ? e.functionId : null;
    const f = byFn.get(fk) ?? { committed: 0, paid: 0 };
    f.committed += committed;
    f.paid += paid;
    byFn.set(fk, f);
    if (e.dueDate && e.dueDate <= in30 && columnAccess(acc, 'balance') !== 'hidden' && columnAccess(acc, 'due_date') !== 'hidden') {
      const balance = (e.finalAmount ?? 0) - e.paid;
      if (balance > 0) dash.upcomingDues.push({ entryId: e.id, sectionId: e.sectionId, title: e.title, dueDate: e.dueDate, balance });
    }
  }
  dash.upcomingDues.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).splice(10);
  dash.byFunction = [...byFn.entries()]
    .map(([functionId, v]) => ({ functionId, name: fns.find((f) => f.id === functionId)?.name ?? 'General', ...v }))
    .filter((f) => f.committed || f.paid)
    .sort((a, b) => b.committed - a.committed);

  const taskSections = w.sections.filter((s) => s.type === 'task').map((s) => s.id);
  const tasks = loadEntries(w.wedding.id, { sectionIds: taskSections });
  dash.myOpenTasks = tasks.filter((t) => t.status !== 'done' && t.assigneeIds.includes(w.member.id)).length;
  return c.json(dash);
});

weddingScoped.get('/my-tasks', async (c) => {
  const w = c.get('w');
  const taskSections = w.sections.filter((s) => s.type === 'task');
  const tasks = loadEntries(w.wedding.id, { sectionIds: taskSections.map((s) => s.id) }).filter(
    (t) => t.assigneeIds.includes(w.member.id) || (t.createdBy === w.member.id && !t.assigneeIds.length),
  );
  const members = membersByIds([...new Set(tasks.map((t) => t.createdBy))]);
  return c.json(
    visibleEntries(w, tasks)
      .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
      .map((t) => projectEntry(w, w.access(t.sectionId), t, members)),
  );
});

weddingScoped.get('/activity', async (c) => {
  const w = c.get('w');
  const rows = store.find('activity', (a) => a.weddingId === w.wedding.id).sort((x, y) => byKeyDesc(activityKey(x), activityKey(y)));

  const visible = (a: (typeof rows)[number]) => {
    if (a.entity === 'entry' || a.entity === 'payment' || a.entity === 'attachment') {
      if (!a.sectionId) return false;
      const e = a.meta as { side?: Side; createdBy?: string; assigneeIds?: string[]; functionId?: string | null };
      const acc = w.access(a.sectionId);
      const ctx = entryCtx({ side: e.side ?? 'shared', createdBy: e.createdBy ?? '', assigneeIds: e.assigneeIds ?? [], functionId: e.functionId ?? null });
      // Receipt news only for those who can see receipts
      return a.entity === 'attachment' ? canSeeReceipts(w, acc, ctx) : canSeeEntry(w.ctx, acc, ctx);
    }
    if (a.entity === 'section' || a.entity === 'column') return !!a.sectionId && w.access(a.sectionId).level !== 'none';
    if (a.entity === 'member' || a.entity === 'grant') {
      if (w.isOwnerish || a.entityId === w.member.id) return true;
      if (w.member.role !== 'side_admin') return false;
      // Side admins only follow people changes on their own side (older rows without a side stay hidden)
      const m = a.meta as { side?: Side; prevSide?: Side };
      return m.side === w.member.side && (m.prevSide === undefined || m.prevSide === w.member.side);
    }
    return true;
  };
  const page = paginate(rows, activityKey, { cursor: c.req.query('cursor'), limit: c.req.query('limit') }, visible);
  const dto: Page<ActivityDTO> = {
    items: page.items.map((a): ActivityDTO => ({ id: a.id, actorName: store.get('members', a.actorMemberId)?.name ?? 'Someone', action: a.action, entity: a.entity, summary: a.summary, at: a.at.toISOString() })),
    nextCursor: page.nextCursor,
  };
  return c.json(dto);
});

const activityKey = (a: { at: Date; id: string }): PageKey => ({ ms: a.at.getTime(), id: a.id });

/**
 * Member list (names for pickers). Phones only for people you manage.
 * Bride/groom-side people see their own side, shared people and the owners — never the other side.
 */
weddingScoped.get('/members', async (c) => {
  const w = c.get('w');
  const rows = store
    .find('members', (m) => m.weddingId === w.wedding.id && m.status !== 'removed')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const locked = isSideLocked(w.ctx);
  const visible = rows.filter((m) => !locked || m.side === w.member.side || m.side === 'shared' || isOwnerish(m));
  return c.json(visible.map((m) => memberDTO(m, w)));
});

