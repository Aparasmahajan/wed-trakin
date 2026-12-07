/**
 * Archived and deleted things, and getting them back. Deleted sections and entries
 * stay restorable for 30 days; after that purgeExpired() removes them for good.
 */
import { Hono } from 'hono';
import type { TrashDTO } from '@shaadi/core';
import { canEditEntry, canSeeEntry } from '@shaadi/permissions';
import { store, type EntryRow } from '../store';
import { withWedding, type WVars, type WeddingCtx } from '../context';
import { entryCtx, logActivity } from '../data';
import { files } from '../files';
import { ApiError, forbidden, notFound } from '../lib';

export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const purgeAt = (d: Date) => new Date(d.getTime() + TRASH_DAYS * DAY);
const inWindow = (d: Date | null, now = Date.now()): d is Date => !!d && now - d.getTime() < TRASH_DAYS * DAY;

/** Who deleted it, from the activity log */
function deletedBy(entity: 'entry' | 'section', id: string) {
  const a = store.find('activity', (x) => x.entity === entity && x.entityId === id && x.action === 'delete').sort((x, y) => y.at.getTime() - x.at.getTime())[0];
  return a ? { memberId: a.actorMemberId, name: store.get('members', a.actorMemberId)?.name ?? null } : null;
}

/** Managers of the section, or the person who deleted it while they can still edit it. */
function canRestoreEntry(w: WeddingCtx, e: EntryRow) {
  const s = w.sections.find((x) => x.id === e.sectionId);
  if (!s) return false;
  const acc = w.access(s.id);
  const ctx = entryCtx(e);
  if (acc.level === 'manage' && canSeeEntry(w.ctx, acc, ctx)) return true;
  return deletedBy('entry', e.id)?.memberId === w.member.id && canEditEntry(w.ctx, acc, ctx);
}

export const trashRoutes = new Hono<{ Variables: WVars }>();
trashRoutes.use('*', withWedding);

trashRoutes.get('/', (c) => {
  const w = c.get('w');
  const dto: TrashDTO = {
    days: TRASH_DAYS,
    archivedSections: w.sections
      .filter((s) => s.archived && w.access(s.id).level !== 'none')
      .map((s) => ({ id: s.id, name: s.name, icon: s.icon, color: s.color, canRestore: w.isOwnerish })),
    deletedSections: w.isOwnerish
      ? store
          .find('sections', (s) => s.weddingId === w.wedding.id && inWindow(s.deletedAt))
          .map((s) => ({ id: s.id, name: s.name, icon: s.icon, color: s.color, deletedAt: s.deletedAt!.toISOString(), purgeAt: purgeAt(s.deletedAt!).toISOString(), deletedByName: deletedBy('section', s.id)?.name ?? null }))
      : [],
    deletedEntries: store
      .find('entries', (e) => e.weddingId === w.wedding.id && inWindow(e.deletedAt))
      .filter((e) => canRestoreEntry(w, e))
      .sort((a, b) => b.deletedAt!.getTime() - a.deletedAt!.getTime())
      .map((e) => {
        const s = w.section(e.sectionId);
        return { id: e.id, sectionId: s.id, sectionName: s.name, title: e.title, deletedAt: e.deletedAt!.toISOString(), purgeAt: purgeAt(e.deletedAt!).toISOString(), deletedByName: deletedBy('entry', e.id)?.name ?? null };
      }),
  };
  return c.json(dto);
});

trashRoutes.post('/entries/:eid/restore', async (c) => {
  const w = c.get('w');
  const e = store.get('entries', c.req.param('eid'));
  if (!e || e.weddingId !== w.wedding.id || !inWindow(e.deletedAt) || !canRestoreEntry(w, e)) throw notFound('Nothing to restore');
  const s = w.section(e.sectionId);
  if (s.archived) throw new ApiError(409, 'section_archived', `${s.name} is archived — restore the section first`);
  await store.tx((tx) => {
    if (!store.get('entries', e.id)?.deletedAt) throw notFound('Nothing to restore');
    tx.update('entries', e.id, { deletedAt: null, updatedAt: new Date() });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'entry', entityId: e.id, sectionId: s.id, action: 'restore', summary: `${w.member.name} restored "${e.title}" in ${s.name}`, meta: entryCtx(e) as unknown as Record<string, unknown> });
  });
  return c.json({ ok: true, sectionId: s.id });
});

trashRoutes.post('/sections/:sid/restore', async (c) => {
  const w = c.get('w');
  if (!w.isOwnerish) throw forbidden('owner_only', 'Only the owner can restore deleted sections');
  const s = store.get('sections', c.req.param('sid'));
  if (!s || s.weddingId !== w.wedding.id || !inWindow(s.deletedAt)) throw notFound('Nothing to restore');
  await store.tx((tx) => {
    if (!store.get('sections', s.id)?.deletedAt) throw notFound('Nothing to restore');
    tx.update('sections', s.id, { deletedAt: null });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'section', entityId: s.id, sectionId: s.id, action: 'restore', summary: `${w.member.name} restored the ${s.name} section` });
  });
  return c.json({ ok: true });
});

/**
 * Permanently removes what has been in the trash for more than 30 days: sections
 * (with their columns, grants and entries), entries (with payments and receipts),
 * deleted payments and receipt rows. The activity log is kept.
 */
export async function purgeExpired(now = Date.now()) {
  const expired = (d: Date | null) => !!d && now - d.getTime() >= TRASH_DAYS * DAY;
  const sections = new Set(store.find('sections', (s) => expired(s.deletedAt)).map((s) => s.id));
  const entries = new Set(store.find('entries', (e) => expired(e.deletedAt) || sections.has(e.sectionId)).map((e) => e.id));
  const payments = store.find('payments', (p) => entries.has(p.entryId) || expired(p.deletedAt));
  const attachments = store.find('attachments', (a) => entries.has(a.entryId) || expired(a.deletedAt));
  const columns = store.find('columns', (x) => sections.has(x.sectionId));
  const grants = store.find('grants', (g) => sections.has(g.sectionId));
  // Housekeeping: saved answers for offline retries are only needed for a week
  const keys = store.find('idempotency_keys', (k) => now - k.createdAt.getTime() > 7 * DAY);
  const total = sections.size + entries.size + payments.length + attachments.length;
  if (keys.length) await store.tx((tx) => keys.forEach((k) => tx.remove('idempotency_keys', k.id)));
  if (!total) return { removed: 0 };
  await store.tx((tx) => {
    for (const a of attachments) tx.remove('attachments', a.id);
    for (const p of payments) tx.remove('payments', p.id);
    for (const id of entries) tx.remove('entries', id);
    for (const x of columns) tx.remove('columns', x.id);
    for (const g of grants) tx.remove('grants', g.id);
    for (const id of sections) tx.remove('sections', id);
  });
  // Bytes last: a failed tx above leaves everything restorable
  for (const a of attachments) await files.remove(a.id).catch(() => {});
  return { removed: total };
}
