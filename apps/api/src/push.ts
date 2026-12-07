/**
 * Push notifications through Expo's push service (Android now; iOS later works the same).
 * Every message is checked against what the recipient may see before it is sent:
 * a notification must never reveal an entry, amount or person they can't open in the app.
 */
import { canSeeEntry, canSeePayments } from '@shaadi/permissions';
import { formatINR } from '@shaadi/core';
import { loadWeddingCtx } from './context';
import { entryCtx } from './data';
import { store, type EntryRow, type MemberRow } from './store';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Where tapping it should go */
  data: { weddingId: string; entryId?: string };
}

export interface PushSender {
  send(messages: PushMessage[]): Promise<Array<{ token: string; ok: boolean; unregistered?: boolean }>>;
}

/** Sends through https://exp.host in batches of 100. EXPO_ACCESS_TOKEN is used if set. */
export class ExpoPushSender implements PushSender {
  async send(messages: PushMessage[]) {
    const results: Array<{ token: string; ok: boolean; unregistered?: boolean }> = [];
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      try {
        const res = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
          },
          body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default', channelId: 'default', priority: 'high' }))),
        });
        const json = (await res.json().catch(() => ({}))) as { data?: Array<{ status: string; details?: { error?: string } }> };
        batch.forEach((m, j) => {
          const t = json.data?.[j];
          results.push({ token: m.to, ok: t?.status === 'ok', unregistered: t?.details?.error === 'DeviceNotRegistered' });
        });
      } catch (e) {
        console.error('Push send failed', e);
        for (const m of batch) results.push({ token: m.to, ok: false });
      }
    }
    return results;
  }
}

/** Keeps messages in memory (tests and local dev). */
export class MemoryPushSender implements PushSender {
  sent: PushMessage[] = [];
  async send(messages: PushMessage[]) {
    this.sent.push(...messages);
    return messages.map((m) => ({ token: m.to, ok: true }));
  }
}

/** PUSH_ENABLED=false or tests → memory. Otherwise Expo. */
export let pushSender: PushSender = process.env.NODE_ENV === 'test' || process.env.PUSH_ENABLED === 'false' ? new MemoryPushSender() : new ExpoPushSender();
export const setPushSender = (s: PushSender) => {
  pushSender = s;
};

const isLiveSession = (sid: string) => {
  const s = store.get('sessions', sid);
  return !!s && !s.revokedAt && s.expiresAt > new Date();
};

/** Tokens of logged-in devices for these members (invited people have no account yet). */
function tokensFor(members: MemberRow[]) {
  const byUser = new Map(members.filter((m) => m.userId).map((m) => [m.userId!, m]));
  return store.find('push_tokens', (t) => byUser.has(t.userId) && isLiveSession(t.sessionId));
}

/** Sends, then forgets tokens Expo says are dead (app uninstalled). Never throws. */
async function deliver(messages: PushMessage[]) {
  if (!messages.length) return;
  try {
    const results = await pushSender.send(messages);
    const dead = results.filter((r) => r.unregistered).map((r) => r.token);
    if (dead.length) {
      const rows = store.find('push_tokens', (t) => dead.includes(t.token));
      await store.tx((tx) => rows.forEach((r) => tx.remove('push_tokens', r.id)));
    }
  } catch (e) {
    console.error('Push delivery failed', e);
  }
}

/** Builds a message per device of each recipient who may see the entry (and money, if needed). */
async function toRecipients(recipients: MemberRow[], e: EntryRow, needsMoney: boolean, make: (m: MemberRow) => { title: string; body: string }) {
  const out: PushMessage[] = [];
  for (const m of recipients) {
    if (!m.userId || m.status !== 'active') continue;
    try {
      const w = await loadWeddingCtx(m.userId, e.weddingId);
      const acc = w.access(e.sectionId);
      if (!canSeeEntry(w.ctx, acc, entryCtx(e))) continue;
      if (needsMoney && !canSeePayments(acc)) continue;
    } catch {
      continue;
    }
    const msg = make(m);
    for (const t of tokensFor([m])) out.push({ to: t.token, ...msg, data: { weddingId: e.weddingId, entryId: e.id } });
  }
  return out;
}

const member = (id: string) => store.get('members', id);
const activeMembers = (ids: string[]) => ids.map(member).filter((m): m is MemberRow => !!m && m.status === 'active');

// ── running in the background ───────────────────────────────────────────────
const pending = new Set<Promise<unknown>>();
/** Fire-and-forget: API responses never wait for Expo. */
export function inBackground(p: Promise<unknown>) {
  const q = p.catch((e) => console.error('Notification failed', e)).finally(() => pending.delete(q));
  pending.add(q);
}
/** Tests: wait until queued notifications are sent. */
export async function flushPush() {
  while (pending.size) await Promise.all([...pending]);
}

// ── the notifications ───────────────────────────────────────────────────────
/** "Priya assigned you: Collect safas" — only to newly added assignees, never to yourself. */
export async function notifyAssigned(e: EntryRow, actorId: string, before: string[] = []) {
  const added = e.assigneeIds.filter((id) => !before.includes(id) && id !== actorId);
  const actor = member(actorId)?.name ?? 'Someone';
  await deliver(await toRecipients(activeMembers(added), e, false, () => ({ title: `${actor} assigned you`, body: e.title })));
}

/** A payment waits for approval: tell everyone who may approve it (not the person who paid). */
export async function notifyApprovalNeeded(e: EntryRow, amount: number, payerId: string) {
  const payer = member(payerId)?.name ?? 'Someone';
  const candidates = store.find('members', (m) => m.weddingId === e.weddingId && m.status === 'active' && m.id !== payerId && (m.role === 'owner' || m.role === 'co_owner' || m.role === 'side_admin'));
  const approvers: MemberRow[] = [];
  for (const m of candidates) {
    if (m.role !== 'side_admin') approvers.push(m);
    else {
      // Side admins approve only in sections they manage
      const w = await loadWeddingCtx(m.userId!, e.weddingId).catch(() => null);
      if (w?.access(e.sectionId).level === 'manage') approvers.push(m);
    }
  }
  await deliver(await toRecipients(approvers, e, true, () => ({ title: 'Payment needs your approval', body: `${payer} recorded ${formatINR(amount)} on ${e.title}` })));
}

/** Tell the payer what happened to their payment. */
export async function notifyDecision(e: EntryRow, payerId: string, decision: 'approve' | 'reject', deciderId: string) {
  if (payerId === deciderId) return;
  const by = member(deciderId)?.name ?? 'Someone';
  await deliver(await toRecipients(activeMembers([payerId]), e, true, () => ({ title: decision === 'approve' ? 'Payment approved' : 'Payment not approved', body: `${by} ${decision === 'approve' ? 'approved' : 'rejected'} your payment on ${e.title}` })));
}

const DONE = new Set(['done', 'paid', 'cancelled']);
/** 'YYYY-MM-DD' of tomorrow in India */
export const tomorrowIST = (now = Date.now()) => new Date(now + 5.5 * 3600_000 + 24 * 3600_000).toISOString().slice(0, 10);

/**
 * Daily: "Due tomorrow: Pay halwai balance" to the assignees (or whoever added it).
 * Each reminder is recorded so a restart the same day doesn't send it twice.
 */
export async function sendDueTomorrow(now = Date.now()) {
  const day = tomorrowIST(now);
  const due = store.find('entries', (e) => !e.deletedAt && e.dueDate === day && !DONE.has(e.status));
  let sent = 0;
  for (const e of due) {
    const s = store.get('sections', e.sectionId);
    if (!s || s.deletedAt || s.archived) continue;
    const who = activeMembers(e.assigneeIds.length ? e.assigneeIds : [e.createdBy]);
    const fresh = who.filter((m) => !store.get('sent_reminders', `due:${e.id}:${day}:${m.id}`));
    if (!fresh.length) continue;
    const messages = await toRecipients(fresh, e, false, () => ({ title: 'Due tomorrow', body: e.title }));
    await store.tx((tx) => fresh.forEach((m) => tx.insert('sent_reminders', { id: `due:${e.id}:${day}:${m.id}` })));
    await deliver(messages);
    sent += messages.length;
  }
  // Old reminder records are only needed for a day or two
  const old = store.find('sent_reminders', (r) => now - r.at.getTime() > 7 * 24 * 3600_000);
  if (old.length) await store.tx((tx) => old.forEach((r) => tx.remove('sent_reminders', r.id)));
  return { sent };
}
