import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { SignJWT, jwtVerify } from 'jose';
import { pushTokenSchema, refreshSchema, requestOtpSchema, verifyOtpSchema, type AuthTokensDTO, type SessionDTO, type UserDTO } from '@shaadi/core';
import { store, type SessionRow, type Tx } from './store';
import { ApiError, notFound, parseBody } from './lib';

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? '');
if (secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

const DEV = process.env.OTP_DEV_MODE === 'true';
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
/** OTP sends allowed per phone per window (stops SMS bombing and code-cycling). */
const SENDS_PER_WINDOW = 5;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const sends = new Map<string, number[]>();

/** Access tokens are short; a stolen one is only good for minutes. */
const ACCESS_TTL_S = 15 * 60;
/** A session ends after this long without use… */
const IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** …and after this long no matter what. */
const ABSOLUTE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** Two tabs refreshing at once both present the same token; the slower one gets a retry, not a revoke. */
const REFRESH_RACE_MS = 60 * 1000;

export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const sameHash = (a: string, b: string | null) => !!b && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** URL-safe random secret */
export const newSecret = () => randomBytes(32).toString('base64url');
/** Normalise Indian numbers: 9876543210 → +919876543210 */
export const normalisePhone = (p: string) => (p.startsWith('+') ? p : p.length === 10 ? `+91${p}` : `+${p}`);

export type AuthVars = { userId: string; sessionId: string };

const isLive = (s: SessionRow | undefined, now = new Date()): s is SessionRow => !!s && !s.revokedAt && s.expiresAt > now;

export const requireAuth: MiddlewareHandler<{ Variables: AuthVars }> = async (c, next) => {
  const header = c.req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'unauthenticated', 'Please log in');
  let sub: string, sid: string;
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') throw new Error('bad claims');
    sub = payload.sub;
    sid = payload.sid;
  } catch {
    // The app refreshes on this code and retries
    throw new ApiError(401, 'token_expired', 'Your session has expired, please log in again');
  }
  // Logging out (here or from another device) takes effect at once, not when the token runs out
  const session = store.get('sessions', sid);
  if (!isLive(session) || session.userId !== sub) throw new ApiError(401, 'session_ended', 'You were logged out, please log in again');
  c.set('userId', sub);
  c.set('sessionId', sid);
  await next();
};

async function accessToken(userId: string, sessionId: string) {
  return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime(`${ACCESS_TTL_S}s`).sign(secret);
}

const nextExpiry = (s: Pick<SessionRow, 'createdAt'>, now: Date) => new Date(Math.min(now.getTime() + IDLE_TTL_MS, s.createdAt.getTime() + ABSOLUTE_TTL_MS));

/** Starts a session for a freshly verified login. */
function startSession(tx: Tx, userId: string, device: string | undefined) {
  const now = new Date();
  // Housekeeping: drop this user's dead sessions so the table doesn't grow forever
  for (const old of store.find('sessions', (x) => x.userId === userId && !isLive(x, now))) tx.remove('sessions', old.id);
  const secretPart = newSecret();
  const row = tx.insert('sessions', { userId, refreshHash: hash(secretPart), device: device || 'Unknown device', expiresAt: new Date(now.getTime() + IDLE_TTL_MS) });
  return { session: row, refreshToken: `${row.id}.${secretPart}` };
}

async function tokens(userId: string, sessionId: string, refreshToken: string): Promise<AuthTokensDTO> {
  return { token: await accessToken(userId, sessionId), refreshToken, expiresIn: ACCESS_TTL_S };
}

export const authRoutes = new Hono<{ Variables: AuthVars }>();

authRoutes.post('/otp', async (c) => {
  const { phone: raw } = await parseBody(c, requestOtpSchema);
  const phone = normalisePhone(raw);
  const now = Date.now();
  const recent = (sends.get(phone) ?? []).filter((t) => now - t < SEND_WINDOW_MS);
  if (recent.length >= SENDS_PER_WINDOW) throw new ApiError(429, 'otp_rate_limited', 'Too many codes requested — please wait a while and try again');
  sends.set(phone, [...recent, now]);
  if (sends.size > 50_000) for (const [k, v] of sends) if (now - v[v.length - 1]! > SEND_WINDOW_MS) sends.delete(k);

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const row = { codeHash: hash(code), expiresAt: new Date(now + OTP_TTL_MS), attempts: 0 };
  // One row per phone (id = phone), reused for every code
  await store.tx((tx) => (store.get('otp_codes', phone) ? tx.update('otp_codes', phone, row) : tx.insert('otp_codes', { id: phone, ...row })));

  if (DEV) {
    console.log(`[otp] ${phone} → ${code}`);
    return c.json({ sent: true, devCode: code });
  }
  // TODO: send via SMS provider (MSG91 / Firebase) in production.
  return c.json({ sent: true });
});

authRoutes.post('/verify', async (c) => {
  const body = await parseBody(c, verifyOtpSchema);
  const phone = normalisePhone(body.phone);
  // Check and use the code inside one tx, so two parallel guesses can't both pass
  const { user, isNew, refreshToken, sessionId } = await store.tx((tx) => {
    const otp = store.get('otp_codes', phone);
    if (!otp || !otp.codeHash || otp.expiresAt < new Date()) throw new ApiError(400, 'otp_expired', 'Code expired, please request a new one');
    if (otp.attempts >= MAX_ATTEMPTS) throw new ApiError(429, 'otp_locked', 'Too many tries, please request a new code');

    const ok = timingSafeEqual(Buffer.from(hash(body.code)), Buffer.from(otp.codeHash));
    if (!ok) {
      tx.update('otp_codes', phone, { attempts: otp.attempts + 1 });
      return { user: null, isNew: false, refreshToken: null, sessionId: null };
    }
    tx.update('otp_codes', phone, { codeHash: '', attempts: 0 }); // used up

    let user = store.findOne('users', (u) => u.phone === phone);
    const isNew = !user;
    if (!user) {
      // Use the name an inviter gave them, if any
      const invite = store.findOne('members', (m) => m.phone === phone);
      user = tx.insert('users', { phone, name: body.name ?? invite?.name ?? 'Friend' });
    } else if (body.name && body.name !== user.name) {
      user = tx.update('users', user.id, { name: body.name });
    }

    // Invites are not accepted here: people join through the invite link or the
    // "Invitations" list, so nobody is added to a wedding without saying yes.
    const { refreshToken, session } = startSession(tx, user.id, body.device);
    return { user, isNew, refreshToken, sessionId: session.id };
  });
  // A wrong guess is saved (attempts + 1) before we answer
  if (!user) throw new ApiError(400, 'otp_wrong', "That code didn't match");

  const dto: UserDTO = { id: user.id, phone: user.phone, name: user.name };
  return c.json({ ...(await tokens(user.id, sessionId!, refreshToken!)), user: dto, isNew });
});

/**
 * Swaps a refresh token for a new access token and a new refresh token (rotation).
 * Showing an already-used token again means it was copied: the whole session ends.
 */
authRoutes.post('/refresh', async (c) => {
  const { refreshToken } = await parseBody(c, refreshSchema);
  const [sid, secretPart] = refreshToken.split('.');
  const ended = () => new ApiError(401, 'session_ended', 'You were logged out, please log in again');
  if (!sid || !secretPart) throw ended();
  const h = hash(secretPart);
  const result = await store.tx((tx) => {
    const now = new Date();
    const s = store.get('sessions', sid);
    if (!isLive(s, now)) throw ended();
    if (sameHash(h, s.prevRefreshHash)) {
      if (now.getTime() - s.rotatedAt.getTime() < REFRESH_RACE_MS) throw new ApiError(409, 'refresh_raced', 'Already refreshed — use the newest token');
      tx.update('sessions', s.id, { revokedAt: now });
      return null;
    }
    if (!sameHash(h, s.refreshHash)) throw ended();
    const next = newSecret();
    tx.update('sessions', s.id, { prevRefreshHash: s.refreshHash, refreshHash: hash(next), rotatedAt: now, lastUsedAt: now, expiresAt: nextExpiry(s, now) });
    return { userId: s.userId, refreshToken: `${s.id}.${next}` };
  });
  // Revoked above (saved), then refused
  if (!result) throw ended();
  return c.json(await tokens(result.userId, sid, result.refreshToken));
});

/** Ends sessions and forgets their phones' push tokens. */
function revoke(tx: Tx, sessionIds: string[]) {
  const ids = new Set(sessionIds);
  for (const id of ids) tx.update('sessions', id, { revokedAt: new Date() });
  for (const t of store.find('push_tokens', (t) => ids.has(t.sessionId))) tx.remove('push_tokens', t.id);
}

authRoutes.post('/logout', requireAuth, async (c) => {
  await store.tx((tx) => revoke(tx, [c.get('sessionId')]));
  return c.json({ ok: true });
});

/** This device's Expo push token. One row per token: a phone that changes hands moves with its login. */
authRoutes.post('/push-token', requireAuth, async (c) => {
  const { token, platform } = await parseBody(c, pushTokenSchema);
  await store.tx((tx) => {
    const existing = store.findOne('push_tokens', (t) => t.token === token);
    const values = { userId: c.get('userId'), sessionId: c.get('sessionId'), token, platform };
    if (existing) tx.update('push_tokens', existing.id, values);
    else tx.insert('push_tokens', values);
  });
  return c.json({ ok: true });
});

/** "Log out on all other devices" */
authRoutes.post('/logout-others', requireAuth, async (c) => {
  const n = await store.tx((tx) => {
    const others = store.find('sessions', (s) => s.userId === c.get('userId') && s.id !== c.get('sessionId') && isLive(s));
    revoke(tx, others.map((s) => s.id));
    return others.length;
  });
  return c.json({ ok: true, loggedOut: n });
});

authRoutes.get('/sessions', requireAuth, (c) => {
  const list = store
    .find('sessions', (s) => s.userId === c.get('userId') && isLive(s))
    .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime())
    .map((s): SessionDTO => ({ id: s.id, device: s.device, createdAt: s.createdAt.toISOString(), lastUsedAt: s.lastUsedAt.toISOString(), current: s.id === c.get('sessionId') }));
  return c.json(list);
});

authRoutes.delete('/sessions/:id', requireAuth, async (c) => {
  const s = store.get('sessions', c.req.param('id'));
  if (!isLive(s) || s.userId !== c.get('userId')) throw notFound('Session not found');
  await store.tx((tx) => revoke(tx, [s.id]));
  return c.json({ ok: true });
});
