/**
 * Invite links. Each invite carries one single-use token, stored hashed, that
 * expires after 7 days. A link only works for the phone number it was sent to:
 * the invitee proves that number with an OTP, then says yes to join.
 */
import { Hono } from 'hono';
import type { InvitePreviewDTO, PendingInviteDTO } from '@shaadi/core';
import { hash, newSecret, requireAuth, type AuthVars } from '../auth';
import { store, type MemberRow, type Tx } from '../store';
import { logActivity } from '../data';
import { ApiError, forbidden, notFound } from '../lib';
import { title } from './weddings';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Gives an invited member a fresh link (a new one replaces any older link). Returns the token, shown once. */
export function issueInviteToken(tx: Tx, memberId: string): { token: string; expiresAt: Date } {
  const secret = newSecret();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  tx.update('members', memberId, { inviteTokenHash: hash(secret), inviteExpiresAt: expiresAt });
  return { token: `${memberId}.${secret}`, expiresAt };
}

export const inviteExpired = (m: Pick<MemberRow, 'inviteExpiresAt'>, now = new Date()) => !m.inviteExpiresAt || m.inviteExpiresAt <= now;

const invitedByName = (m: MemberRow) => (m.invitedBy ? (store.get('members', m.invitedBy)?.name ?? null) : null);

/** Finds the invite a link points to. Unknown, used and revoked links all look the same. */
function memberForToken(token: string): MemberRow {
  const [mid, secret] = token.split('.');
  const m = mid && secret ? store.get('members', mid) : undefined;
  if (!m || m.status !== 'invited' || !m.inviteTokenHash || hash(secret!) !== m.inviteTokenHash) throw notFound('This invite link is not valid any more');
  return m;
}

/** Shared by "accept via link" and "accept from my invitations". Runs inside the caller's tx. */
function accept(tx: Tx, memberId: string, userId: string) {
  // Re-read inside the tx so two taps can't both go through
  const m = store.get('members', memberId);
  const user = store.get('users', userId);
  if (!m || !user || m.status !== 'invited') throw notFound('This invite is not valid any more');
  if (m.phone !== user.phone) throw forbidden('wrong_phone', `This invite is for the number ending ${m.phone.slice(-4)} — log in with that number`);
  if (inviteExpired(m)) {
    const by = invitedByName(m);
    throw new ApiError(410, 'invite_expired', `This invite has expired — ask ${by ?? 'whoever invited you'} to send a new one`);
  }
  tx.update('members', m.id, { userId, status: 'active', inviteTokenHash: null, inviteExpiresAt: null });
  logActivity(tx, { weddingId: m.weddingId, actor: m.id, entity: 'member', entityId: m.id, action: 'join', summary: `${m.name} joined`, meta: { side: m.side } });
  return m.weddingId;
}

export const inviteRoutes = new Hono<{ Variables: AuthVars }>();

/** Public: what the link is for, so the page can say "Priya invited you…" before login. */
inviteRoutes.get('/link/:token', (c) => {
  const m = memberForToken(c.req.param('token'));
  const w = store.get('weddings', m.weddingId);
  if (!w) throw notFound('This invite link is not valid any more');
  const dto: InvitePreviewDTO = {
    weddingTitle: title(w),
    invitedByName: invitedByName(m),
    name: m.name,
    role: m.role,
    side: m.side,
    phoneLast4: m.phone.slice(-4),
    expired: inviteExpired(m),
  };
  return c.json(dto);
});

inviteRoutes.post('/link/:token/accept', requireAuth, async (c) => {
  const token = c.req.param('token');
  const weddingId = await store.tx((tx) => accept(tx, memberForToken(token).id, c.get('userId')));
  return c.json({ weddingId });
});

/** Invitations waiting for the logged-in user's phone number. */
inviteRoutes.get('/', requireAuth, (c) => {
  const user = store.get('users', c.get('userId'));
  if (!user) throw new ApiError(401, 'unauthenticated', 'Please log in');
  const list = store
    .find('members', (m) => m.phone === user.phone && m.status === 'invited' && !inviteExpired(m))
    .flatMap((m): PendingInviteDTO[] => {
      const w = store.get('weddings', m.weddingId);
      if (!w) return [];
      return [{ id: m.id, weddingId: w.id, weddingTitle: title(w), invitedByName: invitedByName(m), role: m.role, side: m.side, expiresAt: m.inviteExpiresAt?.toISOString() ?? null }];
    });
  return c.json(list);
});

inviteRoutes.post('/:mid/accept', requireAuth, async (c) => {
  const weddingId = await store.tx((tx) => accept(tx, c.req.param('mid'), c.get('userId')));
  return c.json({ weddingId });
});

inviteRoutes.post('/:mid/decline', requireAuth, async (c) => {
  await store.tx((tx) => {
    const m = store.get('members', c.req.param('mid'));
    const user = store.get('users', c.get('userId'));
    if (!m || !user || m.status !== 'invited' || m.phone !== user.phone) throw notFound('This invite is not valid any more');
    tx.update('members', m.id, { status: 'removed', inviteTokenHash: null, inviteExpiresAt: null });
    logActivity(tx, { weddingId: m.weddingId, actor: m.id, entity: 'member', entityId: m.id, action: 'decline', summary: `${m.name} declined the invite`, meta: { side: m.side } });
  });
  return c.json({ ok: true });
});
