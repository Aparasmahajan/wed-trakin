import { Hono } from 'hono';
import { entryPatchSchema, paymentInputSchema, type Side } from '@shaadi/core';
import { canAddPayments, canCreateEntry, canEditEntry, canSeeEntry, columnAccess } from '@shaadi/permissions';
import { store } from '../store';
import { membersByIds, withWedding, type WVars, type WeddingCtx } from '../context';
import { entryCtx, loadEntries, loadPayments, logActivity, projectEntry, syncExpenseStatus } from '../data';
import { ApiError, forbidden, notFound, parseBody } from '../lib';
import { validateEntryWrite } from './sections';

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
  const members = membersByIds([...new Set([e.createdBy, ...payments.map((p) => p.paidBy)])]);
  return projectEntry(w, acc, e, members, payments);
}

entryRoutes.get('/:eid', (c) => c.json(fullDTO(c.get('w'), c.req.param('eid'))));

entryRoutes.patch('/:eid', async (c) => {
  const w = c.get('w');
  const { e, acc, s } = visibleEntry(w, c.req.param('eid'));
  if (!canEditEntry(w.ctx, acc, entryCtx(e))) throw forbidden('entry_forbidden', `You can only view ${s.name}`);
  const { version, ...body } = await parseBody(c, entryPatchSchema);
  validateEntryWrite(w, s, acc, body);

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
