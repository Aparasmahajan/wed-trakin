import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { SignJWT, jwtVerify } from 'jose';
import { requestOtpSchema, verifyOtpSchema, type UserDTO } from '@shaadi/core';
import { store } from './store';
import { ApiError, parseBody } from './lib';

const secret = new TextEncoder().encode(process.env.JWT_SECRET ?? '');
if (secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');

const DEV = process.env.OTP_DEV_MODE === 'true';
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
/** OTP sends allowed per phone per window (stops SMS bombing and code-cycling). */
const SENDS_PER_WINDOW = 5;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const sends = new Map<string, number[]>();

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** Normalise Indian numbers: 9876543210 → +919876543210 */
export const normalisePhone = (p: string) => (p.startsWith('+') ? p : p.length === 10 ? `+91${p}` : `+${p}`);

export type AuthVars = { userId: string };

export const requireAuth: MiddlewareHandler<{ Variables: AuthVars }> = async (c, next) => {
  const header = c.req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'unauthenticated', 'Please log in');
  try {
    const { payload } = await jwtVerify(token, secret);
    if (typeof payload.sub !== 'string') throw new Error('no sub');
    c.set('userId', payload.sub);
  } catch {
    throw new ApiError(401, 'unauthenticated', 'Your session has expired, please log in again');
  }
  await next();
};

export const authRoutes = new Hono();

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
  const { user, isNew } = await store.tx((tx) => {
    const otp = store.get('otp_codes', phone);
    if (!otp || !otp.codeHash || otp.expiresAt < new Date()) throw new ApiError(400, 'otp_expired', 'Code expired, please request a new one');
    if (otp.attempts >= MAX_ATTEMPTS) throw new ApiError(429, 'otp_locked', 'Too many tries, please request a new code');

    const ok = timingSafeEqual(Buffer.from(hash(body.code)), Buffer.from(otp.codeHash));
    if (!ok) {
      tx.update('otp_codes', phone, { attempts: otp.attempts + 1 });
      return { user: null, isNew: false };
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

    // Accept every pending invite for this phone
    for (const m of store.find('members', (m) => m.phone === phone && !m.userId && m.status === 'invited')) {
      tx.update('members', m.id, { userId: user.id, status: 'active' });
    }
    return { user, isNew };
  });
  // A wrong guess is saved (attempts + 1) before we answer
  if (!user) throw new ApiError(400, 'otp_wrong', "That code didn't match");

  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('30d') // TODO: short-lived access + refresh tokens (docs/06 §7)
    .sign(secret);

  const dto: UserDTO = { id: user.id, phone: user.phone, name: user.name };
  return c.json({ token, user: dto, isNew });
});
