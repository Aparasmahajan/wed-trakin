import type { AttachmentDTO, EntryDTO, PaymentDTO, SectionDTO } from '@shaadi/core';
import {
  canAddPayments,
  canEditEntry,
  canSeeEntry,
  canSeePayments,
  columnAccess,
  type EntryCtx,
  type SectionAccess,
} from '@shaadi/permissions';
import { store, type AttachmentRow, type EntryRow, type PaymentRow, type Tx } from './store';
import { signedPath } from './files';
import type { MemberRow, SectionRow, WeddingCtx } from './context';

export type { EntryRow };
export type EntryWithPaid = EntryRow & { paid: number };

export const entryCtx = (e: Pick<EntryRow, 'side' | 'createdBy' | 'assigneeIds' | 'functionId'>): EntryCtx => ({
  side: e.side,
  createdBy: e.createdBy,
  assigneeIds: e.assigneeIds,
  functionId: e.functionId,
});

/**
 * Receipts show amounts, so they follow the money: seen by whoever can see this
 * entry's payments, added by whoever can record them.
 */
export const canSeeReceipts = (w: WeddingCtx, acc: SectionAccess, e: EntryCtx) => canSeeEntry(w.ctx, acc, e) && canSeePayments(acc);
export const canAddReceipts = (w: WeddingCtx, acc: SectionAccess, e: EntryCtx) => canEditEntry(w.ctx, acc, e) && canAddPayments(acc);
/** The uploader while they still may add receipts here, or a manager of the section. */
export const canDeleteReceipt = (w: WeddingCtx, acc: SectionAccess, e: EntryCtx, a: Pick<AttachmentRow, 'uploadedBy'>) =>
  (a.uploadedBy === w.member.id && canAddReceipts(w, acc, e)) || (acc.level === 'manage' && canSeeEntry(w.ctx, acc, e));

export function loadAttachments(entryId: string) {
  return store.find('attachments', (a) => a.entryId === entryId && !a.deletedAt).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

const counted = (p: PaymentRow) => !p.deletedAt && (p.approvalStatus === 'auto' || p.approvalStatus === 'approved');

/** Sum of counted (auto/approved) payments for an entry. */
export function paidFor(entryId: string) {
  return store.find('payments', (p) => p.entryId === entryId && counted(p)).reduce((t, p) => t + p.amount, 0);
}

const byNewest = (a: { createdAt: Date }, b: { createdAt: Date }) => b.createdAt.getTime() - a.createdAt.getTime();

/** Entries with the sum of counted (auto/approved) payments, newest first. */
export function loadEntries(weddingId: string, opts: { sectionIds?: string[]; entryId?: string } = {}): EntryWithPaid[] {
  if (opts.sectionIds && !opts.sectionIds.length) return [];
  const sectionIds = opts.sectionIds ? new Set(opts.sectionIds) : null;
  const rows = opts.entryId
    ? [store.get('entries', opts.entryId)].filter((e): e is EntryRow => !!e && e.weddingId === weddingId && !e.deletedAt)
    : store.find('entries', (e) => e.weddingId === weddingId && !e.deletedAt && (!sectionIds || sectionIds.has(e.sectionId)));
  if (!rows.length) return [];
  // One pass over payments instead of one lookup per entry
  const ids = new Set(rows.map((e) => e.id));
  const paid = new Map<string, number>();
  for (const p of store.find('payments', (p) => ids.has(p.entryId) && counted(p))) paid.set(p.entryId, (paid.get(p.entryId) ?? 0) + p.amount);
  return rows.map((e) => ({ ...e, paid: paid.get(e.id) ?? 0 })).sort(byNewest);
}

export function loadPayments(entryIds: string[]) {
  const ids = new Set(entryIds);
  return store
    .find('payments', (p) => ids.has(p.entryId) && !p.deletedAt)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || byNewest(a, b));
}

const committedOf = (e: EntryRow) => e.finalAmount ?? e.estimated ?? 0;

/**
 * Builds the DTO a specific viewer may see. Hidden columns are left out entirely,
 * so they never leave the server.
 */
export function projectEntry(
  w: WeddingCtx,
  acc: SectionAccess,
  e: EntryWithPaid,
  members: Map<string, MemberRow>,
  payments?: PaymentRow[],
  attachments?: AttachmentRow[],
): EntryDTO {
  const see = (k: string) => columnAccess(acc, k) !== 'hidden';
  const dto: EntryDTO = {
    id: e.id,
    sectionId: e.sectionId,
    version: e.version,
    createdBy: e.createdBy,
    createdByName: members.get(e.createdBy)?.name ?? null,
    createdAt: e.createdAt.toISOString(),
    data: {},
    canEdit: canEditEntry(w.ctx, acc, entryCtx(e)),
  };
  if (see('title')) dto.title = e.title;
  if (see('function_id')) dto.functionId = e.functionId;
  if (see('side')) {
    dto.side = e.side;
    dto.splitBridePct = e.splitBridePct;
  }
  if (see('estimated')) dto.estimated = e.estimated;
  if (see('final_amount')) dto.finalAmount = e.finalAmount;
  if (see('paid')) dto.paid = e.paid;
  if (see('balance')) dto.balance = e.finalAmount != null ? e.finalAmount - e.paid : null;
  if (see('due_date')) dto.dueDate = e.dueDate;
  if (see('status')) dto.status = e.status;
  if (see('assignee_ids')) dto.assigneeIds = e.assigneeIds;
  if (see('notes')) dto.notes = e.notes;
  for (const [k, v] of Object.entries(e.data ?? {})) if (!k.startsWith('_') && see(k)) dto.data[k] = v;
  if (payments && canSeePayments(acc)) {
    dto.payments = payments
      .filter((p) => p.entryId === e.id)
      .map(
        (p): PaymentDTO => ({
          id: p.id,
          amount: p.amount,
          paidOn: p.paidOn,
          mode: p.mode as PaymentDTO['mode'],
          fromSide: p.fromSide,
          paidByName: members.get(p.paidBy)?.name ?? null,
          approvalStatus: p.approvalStatus as PaymentDTO['approvalStatus'],
          note: p.note,
        }),
      );
  }
  if (attachments && canSeeReceipts(w, acc, entryCtx(e))) {
    dto.canAttach = canAddReceipts(w, acc, entryCtx(e));
    dto.attachments = attachments.map(
      (a): AttachmentDTO => ({
        id: a.id,
        fileName: a.fileName,
        mimeType: a.mimeType,
        size: a.size,
        paymentId: a.paymentId,
        uploadedByName: members.get(a.uploadedBy)?.name ?? null,
        createdAt: a.createdAt.toISOString(),
        url: `/v1${signedPath(a.id)}`,
        canDelete: canDeleteReceipt(w, acc, entryCtx(e), a),
      }),
    );
  }
  return dto;
}

export function visibleEntries(w: WeddingCtx, entries: EntryWithPaid[]) {
  return entries.filter((e) => canSeeEntry(w.ctx, w.access(e.sectionId), entryCtx(e)));
}

export function sectionDTO(w: WeddingCtx, s: SectionRow, sectionEntries: EntryWithPaid[]): SectionDTO {
  const acc = w.access(s.id);
  const visible = sectionEntries.filter((e) => canSeeEntry(w.ctx, acc, entryCtx(e)));
  const moneyVisible = columnAccess(acc, 'final_amount') !== 'hidden' && columnAccess(acc, 'estimated') !== 'hidden';
  const paidVisible = columnAccess(acc, 'paid') !== 'hidden';
  return {
    id: s.id,
    key: s.key,
    name: s.name,
    type: s.type as SectionDTO['type'],
    icon: s.icon,
    color: s.color,
    isDefault: s.isDefault,
    isPrivate: s.isPrivate,
    position: s.position,
    archived: s.archived,
    budget: moneyVisible ? s.budget : null,
    access: { level: acc.level, scope: acc.scope, canAddPayments: canAddPayments(acc) },
    totals: {
      estimated: moneyVisible ? visible.reduce((t, e) => t + (e.estimated ?? 0), 0) : null,
      committed: moneyVisible ? visible.reduce((t, e) => t + committedOf(e), 0) : null,
      paid: paidVisible ? visible.reduce((t, e) => t + e.paid, 0) : null,
      count: visible.length,
    },
  };
}

/** Recompute expense status from payments (never touches cancelled / task statuses). */
export function syncExpenseStatus(tx: Tx, entryId: string) {
  const e = store.get('entries', entryId);
  if (!e || e.status === 'cancelled' || !['planned', 'booked', 'partly_paid', 'paid'].includes(e.status)) return e;
  const paid = paidFor(entryId);
  let status = e.status;
  if (e.finalAmount != null && e.finalAmount > 0 && paid >= e.finalAmount) status = 'paid';
  else if (paid > 0) status = 'partly_paid';
  else if (status === 'paid' || status === 'partly_paid') status = 'booked';
  if (status !== e.status) return tx.update('entries', entryId, { status, updatedAt: new Date() });
  return e;
}

export function logActivity(
  tx: Tx,
  a: {
    weddingId: string;
    actor: string;
    entity: 'entry' | 'payment' | 'attachment' | 'section' | 'column' | 'member' | 'grant' | 'function' | 'wedding';
    entityId: string;
    sectionId?: string | null;
    action: string;
    summary: string;
    meta?: Record<string, unknown>;
    diff?: Record<string, unknown>;
  },
) {
  tx.insert('activity', {
    weddingId: a.weddingId,
    actorMemberId: a.actor,
    entity: a.entity,
    entityId: a.entityId,
    sectionId: a.sectionId ?? null,
    action: a.action,
    summary: a.summary,
    meta: a.meta ?? {},
    // Keep the audit row within one sheet cell; very large diffs keep only their keys
    diff: a.diff && JSON.stringify(a.diff).length > 20_000 ? { truncated: true, keys: Object.keys(a.diff) } : (a.diff ?? null),
  });
}
