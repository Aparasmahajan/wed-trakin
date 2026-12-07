import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { entryPatchSchema, formatINR, paymentInputSchema, type EntryHistoryDTO, type Side } from '@shaadi/core';
import { canAddPayments, canCreateEntry, canEditEntry, canSeeEntry, canSeePayments, columnAccess } from '@shaadi/permissions';
import { store } from '../store';
import { membersByIds, withWedding, type WVars, type WeddingCtx } from '../context';
import { canAddReceipts, canDeleteReceipt, canSeeReceipts, entryCtx, loadAttachments, loadEntries, loadPayments, logActivity, projectEntry, syncExpenseStatus } from '../data';
import { files, MAX_FILE_BYTES, sniffType } from '../files';
import { inBackground, notifyApprovalNeeded, notifyAssigned, notifyDecision } from '../push';
import { ApiError, forbidden, notFound, parseBody } from '../lib';
import { FIELD_TO_COLUMN, validateEntryWrite } from './sections';

export const entryRoutes = new Hono<{ Variables: WVars }>();
entryRoutes.use('*', withWedding);

/** Loads an entry the viewer can see, or 404s (never reveals hidden entries). */
function visibleEntry(w: WeddingCtx, entryId: string) {
  const [e] = loadEntries(w.wedding.id, { entryId });
  if (!e) throw notFound('Entry not found');
  const acc = w.access(e.sectionId);
  if (!canSeeEntry(w.ctx, acc, entryCtx(e))) throw notFound('Entry not found');
  return { e, acc, s: w.section(e.sectionId) };
}

function fullDTO(w: WeddingCtx, entryId: string) {
  const { e, acc } = visibleEntry(w, entryId);
  const payments = loadPayments([e.id]);
  const attachments = loadAttachments(e.id);
  const members = membersByIds([...new Set([e.createdBy, ...payments.map((p) => p.paidBy), ...attachments.map((a) => a.uploadedBy)])]);
  return projectEntry(w, acc, e, members, payments, attachments);
}

entryRoutes.get('/:eid', (c) => c.json(fullDTO(c.get('w'), c.req.param('eid'))));

entryRoutes.patch('/:eid', async (c) => {
  const w = c.get('w');
  const { e, acc, s } = visibleEntry(w, c.req.param('eid'));
  if (!canEditEntry(w.ctx, acc, entryCtx(e))) throw forbidden('entry_forbidden', `You can only view ${s.name}`);
  const { version, ...body } = await parseBody(c, entryPatchSchema);
  validateEntryWrite(w, s, acc, body, e.data ?? {});

  // The entry must stay inside the editor's scope after the change
  const next = { side: body.side ?? e.side, assigneeIds: body.assigneeIds ?? e.assigneeIds, functionId: body.functionId !== undefined ? body.functionId : e.functionId };
  if ((body.side || body.functionId !== undefined) && !canCreateEntry(w.ctx, acc, next)) {
    throw forbidden('scope_forbidden', "That would move the entry outside what you're allowed to manage");
  }

  const updated = await store.tx((tx) => {
    // Version check inside the tx: nobody can slip a change in between check and write
    const cur = store.get('entries', e.id);
    if (!cur || cur.deletedAt) throw notFound('Entry not found');
    if (cur.version !== version) throw new ApiError(409, 'version_conflict', 'Someone else just changed this — refresh and try again');
    const row = tx.update('entries', e.id, {
      title: body.title,
      functionId: body.functionId,
      side: body.side,
      splitBridePct: body.splitBridePct,
      estimated: body.estimated,
      finalAmount: body.finalAmount,
      dueDate: body.dueDate,
      status: body.status,
      assigneeIds: body.assigneeIds,
      notes: body.notes,
      // Merge custom values so a partial edit doesn't wipe columns the editor can't see
      ...(body.data !== undefined && { data: { ...cur.data, ...body.data } }),
      version: cur.version + 1,
      updatedAt: new Date(),
    });
    if (body.finalAmount !== undefined) syncExpenseStatus(tx, e.id);
    const changed = Object.keys(body).filter((k) => k !== 'data').concat(Object.keys(body.data ?? {}));
    logActivity(tx, {
      weddingId: w.wedding.id,
      actor: w.member.id,
      entity: 'entry',
      entityId: e.id,
      sectionId: s.id,
      action: 'update',
      summary: `${w.member.name} updated "${row.title}" in ${s.name}`,
      meta: entryCtx(row) as unknown as Record<string, unknown>,
      diff: Object.fromEntries(changed.map((k) => [k, { from: (e as unknown as Record<string, unknown>)[k] ?? e.data?.[k] ?? null, to: (body as Record<string, unknown>)[k] ?? body.data?.[k] ?? null }])),
    });
    return row;
  });
  if (body.assigneeIds) inBackground(notifyAssigned(updated, w.member.id, e.assigneeIds));
  return c.json(fullDTO(w, updated.id));
});

entryRoutes.delete('/:eid', async (c) => {
  const w = c.get('w');
  const { e, acc, s } = visibleEntry(w, c.req.param('eid'));
  if (!canEditEntry(w.ctx, acc, entryCtx(e))) throw forbidden('entry_forbidden', `You can only view ${s.name}`);
  await store.tx((tx) => {
    tx.update('entries', e.id, { deletedAt: new Date() });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'entry', entityId: e.id, sectionId: s.id, action: 'delete', summary: `${w.member.name} deleted "${e.title}" from ${s.name}`, meta: entryCtx(e) as unknown as Record<string, unknown> });
  });
  return c.json({ ok: true });
});

// ── payments ────────────────────────────────────────────────────────────────
entryRoutes.post('/:eid/payments', async (c) => {
  const w = c.get('w');
  const { e, acc, s } = visibleEntry(w, c.req.param('eid'));
  if (s.type !== 'expense') throw new ApiError(422, 'not_expense', 'Payments can only be added to expenses');
  if (!canAddPayments(acc) || !canEditEntry(w.ctx, acc, entryCtx(e))) throw forbidden('payment_forbidden', `You can't record payments in ${s.name}`);
  const body = await parseBody(c, paymentInputSchema);

  const threshold = w.wedding.approvalThreshold;
  const needsApproval = threshold != null && body.amount > threshold && w.member.role === 'member';
  const fromSide: Side = body.fromSide ?? (e.side !== 'shared' ? e.side : w.member.side);

  const result = await store.tx((tx) => {
    if (!store.get('entries', e.id) || store.get('entries', e.id)!.deletedAt) throw notFound('Entry not found');
    const p = tx.insert('payments', { weddingId: w.wedding.id, entryId: e.id, amount: body.amount, paidOn: body.paidOn, mode: body.mode, fromSide, paidBy: w.member.id, note: body.note ?? null, approvalStatus: needsApproval ? 'pending' : 'auto' });
    const after = syncExpenseStatus(tx, e.id);
    logActivity(tx, {
      weddingId: w.wedding.id,
      actor: w.member.id,
      entity: 'payment',
      entityId: p.id,
      sectionId: s.id,
      action: needsApproval ? 'request' : 'create',
      summary: needsApproval ? `${w.member.name} asked to record a payment on "${e.title}"` : `${w.member.name} recorded a payment on "${e.title}"`,
      meta: { ...entryCtx(e), entryId: e.id },
      diff: { amount: body.amount },
    });
    return { paymentId: p.id, status: after?.status ?? e.status };
  });
  if (needsApproval) inBackground(notifyApprovalNeeded(e, body.amount, w.member.id));
  return c.json({ ...result, pending: needsApproval, entry: fullDTO(w, e.id) }, 201);
});

function paymentFor(w: WeddingCtx, pid: string) {
  const p = store.get('payments', pid);
  if (!p || p.weddingId !== w.wedding.id || p.deletedAt) throw notFound('Payment not found');
  const ctx = visibleEntry(w, p.entryId);
  if (columnAccess(ctx.acc, 'paid') === 'hidden') throw notFound('Payment not found');
  return { p, ...ctx };
}

/** Owners, and side admins who manage the section, decide on pending payments. */
for (const decision of ['approve', 'reject'] as const) {
  entryRoutes.post(`/payments/:pid/${decision}`, async (c) => {
    const w = c.get('w');
    const { p, acc, e, s } = paymentFor(w, c.req.param('pid'));
    if (!(w.isOwnerish || (w.member.role === 'side_admin' && acc.level === 'manage'))) throw forbidden('approver_only', 'Only the owner or a side admin can approve payments');
    if (p.paidBy === w.member.id && !w.isOwnerish) throw forbidden('self_approval', "You can't approve your own payment");
    await store.tx((tx) => {
      // Checked inside the tx so two approvers can't both decide
      if (store.get('payments', p.id)?.approvalStatus !== 'pending') throw new ApiError(409, 'not_pending', 'This payment is not waiting for approval');
      tx.update('payments', p.id, { approvalStatus: decision === 'approve' ? 'approved' : 'rejected', approvedBy: w.member.id });
      syncExpenseStatus(tx, e.id);
      logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'payment', entityId: p.id, sectionId: s.id, action: decision, summary: `${w.member.name} ${decision === 'approve' ? 'approved' : 'rejected'} a payment on "${e.title}"`, meta: { ...entryCtx(e), entryId: e.id } });
    });
    inBackground(notifyDecision(e, p.paidBy, decision, w.member.id));
    return c.json(fullDTO(w, e.id));
  });
}

entryRoutes.delete('/payments/:pid', async (c) => {
  const w = c.get('w');
  const { p, acc, e, s } = paymentFor(w, c.req.param('pid'));
  // Recording it isn't enough: the recorder must still be allowed to record payments on this entry
  const ownAndStillAllowed = p.paidBy === w.member.id && canAddPayments(acc) && canEditEntry(w.ctx, acc, entryCtx(e));
  if (!(ownAndStillAllowed || acc.level === 'manage')) throw forbidden('payment_forbidden', 'Only the person who recorded it or a manager can delete this');
  await store.tx((tx) => {
    if (store.get('payments', p.id)?.deletedAt) throw notFound('Payment not found');
    tx.update('payments', p.id, { deletedAt: new Date() });
    syncExpenseStatus(tx, e.id);
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'payment', entityId: p.id, sectionId: s.id, action: 'delete', summary: `${w.member.name} removed a payment from "${e.title}"`, meta: { ...entryCtx(e), entryId: e.id } });
  });
  return c.json(fullDTO(w, e.id));
});

// ── receipts ────────────────────────────────────────────────────────────────
const MAX_PER_ENTRY = 20;

/** Keeps a readable name for display; never used as a path. */
function cleanName(raw: unknown, ext: string) {
  const base = typeof raw === 'string' ? raw.split(/[\\/]/).pop()! : '';
  // eslint-disable-next-line no-control-regex
  const name = base.replace(/[\u0000-\u001f\u007f"<>]/g, '').trim().slice(0, 100);
  return name || `receipt.${ext}`;
}

/** multipart/form-data: `file` (photo or PDF, up to 10 MB), optional `paymentId`. */
entryRoutes.post(
  '/:eid/attachments',
  bodyLimit({ maxSize: MAX_FILE_BYTES + 64 * 1024, onError: () => { throw new ApiError(413, 'file_too_large', 'That file is too big — the limit is 10 MB'); } }),
  async (c) => {
    const w = c.get('w');
    const { e, acc, s } = visibleEntry(w, c.req.param('eid'));
    if (!canAddReceipts(w, acc, entryCtx(e))) throw forbidden('receipt_forbidden', `You can't add receipts in ${s.name}`);

    const form = await c.req.parseBody().catch(() => null);
    const file = form?.file;
    if (!(file instanceof File)) throw new ApiError(422, 'no_file', 'Choose a photo or PDF to upload');
    if (file.size > MAX_FILE_BYTES) throw new ApiError(413, 'file_too_large', 'That file is too big — the limit is 10 MB');
    if (file.size === 0) throw new ApiError(422, 'empty_file', 'That file is empty');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffType(bytes);
    if (!type) throw new ApiError(415, 'unsupported_file', 'Only photos (JPG, PNG, WebP, HEIC) and PDFs can be uploaded');

    const paymentId = typeof form?.paymentId === 'string' && form.paymentId ? form.paymentId : null;
    if (paymentId) {
      const p = store.get('payments', paymentId);
      if (!p || p.entryId !== e.id || p.deletedAt) throw new ApiError(422, 'bad_payment', 'Payment not found');
    }

    const row = await store.tx((tx) => {
      // Counted inside the tx so parallel uploads can't go past the limit
      if (loadAttachments(e.id).length >= MAX_PER_ENTRY) throw new ApiError(409, 'too_many_files', `An entry can have up to ${MAX_PER_ENTRY} receipts`);
      const a = tx.insert('attachments', { weddingId: w.wedding.id, entryId: e.id, paymentId, fileName: cleanName(file.name, type.ext), mimeType: type.mime, size: bytes.length, uploadedBy: w.member.id });
      logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'attachment', entityId: a.id, sectionId: s.id, action: 'create', summary: `${w.member.name} added a receipt to "${e.title}"`, meta: { ...entryCtx(e), entryId: e.id } });
      return a;
    });
    try {
      await files.put(row.id, bytes);
    } catch (err) {
      // No file, no row: don't leave a receipt that can't be opened
      await store.tx((tx) => tx.remove('attachments', row.id)).catch(() => {});
      throw err;
    }
    return c.json(fullDTO(w, e.id), 201);
  },
);

entryRoutes.delete('/attachments/:aid', async (c) => {
  const w = c.get('w');
  const a = store.get('attachments', c.req.param('aid'));
  if (!a || a.weddingId !== w.wedding.id || a.deletedAt) throw notFound('Receipt not found');
  const { e, acc, s } = visibleEntry(w, a.entryId);
  if (!canSeeReceipts(w, acc, entryCtx(e))) throw notFound('Receipt not found');
  if (!canDeleteReceipt(w, acc, entryCtx(e), a)) throw forbidden('receipt_forbidden', 'Only the person who added it or a manager can delete this');
  await store.tx((tx) => {
    if (store.get('attachments', a.id)?.deletedAt) throw notFound('Receipt not found');
    tx.update('attachments', a.id, { deletedAt: new Date() });
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'attachment', entityId: a.id, sectionId: s.id, action: 'delete', summary: `${w.member.name} removed a receipt from "${e.title}"`, meta: { ...entryCtx(e), entryId: e.id } });
  });
  // The row stays for the activity log; the file itself is gone
  await files.remove(a.id);
  return c.json(fullDTO(w, e.id));
});

// ── history ─────────────────────────────────────────────────────────────────
const SIDE_TEXT: Record<string, string> = { bride: 'Bride side', groom: 'Groom side', shared: 'Shared' };
const humanize = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ');

/** Who did what to this entry, newest first, cut down to what the viewer may see. */
entryRoutes.get('/:eid/history', (c) => {
  const w = c.get('w');
  const { e, acc } = visibleEntry(w, c.req.param('eid'));
  const cols = new Map(store.find('columns', (x) => x.sectionId === e.sectionId).map((x) => [x.key, x]));
  const seePayments = canSeePayments(acc);
  const seeReceipts = canSeeReceipts(w, acc, entryCtx(e));

  const show = (key: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    const type = cols.get(key)?.type;
    if (key === 'side') return SIDE_TEXT[String(v)] ?? String(v);
    if (key === 'function_id') return store.get('functions', String(v))?.name ?? 'A function';
    if (key === 'assignee_ids') return Array.isArray(v) && v.length ? v.map((id) => store.get('members', String(id))?.name ?? 'Someone').join(', ') : 'Nobody';
    if (key === 'status') return humanize(String(v));
    if (type === 'currency' && typeof v === 'number') return formatINR(v);
    if (type === 'checkbox') return v ? 'Yes' : 'No';
    return String(v);
  };

  const rows = store
    .find('activity', (a) => a.weddingId === w.wedding.id && ((a.entity === 'entry' && a.entityId === e.id) || ((a.entity === 'payment' || a.entity === 'attachment') && (a.meta as { entryId?: string }).entryId === e.id)))
    // Newest first; reverse() first so same-millisecond events keep their order
    .reverse()
    .sort((x, y) => y.at.getTime() - x.at.getTime());

  const out: EntryHistoryDTO[] = [];
  for (const a of rows) {
    if (a.entity === 'payment' && !seePayments) continue;
    if (a.entity === 'attachment' && !seeReceipts) continue;
    const item: EntryHistoryDTO = { id: a.id, at: a.at.toISOString(), actorName: store.get('members', a.actorMemberId)?.name ?? 'Someone', action: a.action, entity: a.entity, summary: a.summary };
    if (a.entity === 'entry' && a.action === 'update' && a.diff) {
      const changes = Object.entries(a.diff as Record<string, { from: unknown; to: unknown }>)
        .map(([field, d]) => {
          // splitBridePct travels with the side column
          const key = FIELD_TO_COLUMN[field] ?? field;
          if (columnAccess(acc, key) === 'hidden' || (!FIELD_TO_COLUMN[field] && !cols.has(key))) return null;
          const label = field === 'splitBridePct' ? "Bride's share" : (cols.get(key)?.label ?? humanize(field));
          const fmt = (v: unknown) => (field === 'splitBridePct' && typeof v === 'number' ? `${v}%` : show(key, v));
          return { field, label, from: fmt(d?.from), to: fmt(d?.to) };
        })
        .filter((x): x is NonNullable<typeof x> => !!x && x.from !== x.to);
      // Every change was to something they can't see: leave the event out altogether
      if (!changes.length) continue;
      item.changes = changes;
    }
    out.push(item);
  }
  return c.json(out);
});
