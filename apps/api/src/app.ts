import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import type { UserDTO } from '@shaadi/core';
import { authRoutes, requireAuth, type AuthVars } from './auth';
import { store, StoreError } from './store';
import { checkSignature, files } from './files';
import { ApiError } from './lib';
import { entryRoutes } from './routes/entries';
import { functionRoutes } from './routes/functions';
import { inviteRoutes } from './routes/invites';
import { memberRoutes } from './routes/members';
import { sectionRoutes } from './routes/sections';
import { trashRoutes } from './routes/trash';
import { weddingRoutes, weddingScoped } from './routes/weddings';

export const app = new Hono<{ Variables: AuthVars }>();

if (process.env.NODE_ENV !== 'test') app.use('*', logger());
app.use('*', cors({ origin: (o) => o ?? '*', allowHeaders: ['authorization', 'content-type'], allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'] }));

// Every request waits for the spreadsheet to be loaded (only slow on the first one)
app.use('*', async (_c, next) => {
  await store.ready();
  await next();
});

app.get('/health', (c) => c.json({ ok: true }));

const v1 = new Hono<{ Variables: AuthVars }>();
v1.route('/auth', authRoutes);
v1.route('/invites', inviteRoutes);
v1.use('/me', requireAuth);
v1.use('/weddings/*', requireAuth);
v1.use('/weddings', requireAuth);

v1.get('/me', async (c) => {
  const u = store.get('users', c.get('userId'));
  if (!u) throw new ApiError(401, 'unauthenticated', 'Please log in');
  return c.json({ id: u.id, phone: u.phone, name: u.name } satisfies UserDTO);
});

/**
 * Receipt files, opened through the signed link in the entry (no login header,
 * so <img> and PDF viewers can load them). The link expires after 15 minutes.
 */
v1.get('/files/:aid', async (c) => {
  const id = c.req.param('aid');
  const gone = () => new ApiError(404, 'not_found', 'This link has expired — open the entry again');
  if (!checkSignature(id, c.req.query('exp'), c.req.query('sig'))) throw gone();
  const a = store.get('attachments', id);
  const e = a && store.get('entries', a.entryId);
  if (!a || a.deletedAt || !e || e.deletedAt) throw gone();
  const bytes = await files.get(a.id);
  if (!bytes) throw gone();
  return c.body(bytes as Uint8Array<ArrayBuffer>, 200, {
    'content-type': a.mimeType,
    'content-length': String(bytes.length),
    'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.fileName)}`,
    // Never guess another type, never run anything
    'x-content-type-options': 'nosniff',
    'content-security-policy': a.mimeType === 'application/pdf' ? "default-src 'none'; object-src 'self'" : "default-src 'none'",
    'cache-control': 'private, max-age=900',
    'referrer-policy': 'no-referrer',
  });
});

v1.route('/weddings', weddingRoutes);
v1.route('/weddings/:wid', weddingScoped);
v1.route('/weddings/:wid/functions', functionRoutes);
v1.route('/weddings/:wid/sections', sectionRoutes);
v1.route('/weddings/:wid/entries', entryRoutes);
v1.route('/weddings/:wid/members', memberRoutes);
v1.route('/weddings/:wid/trash', trashRoutes);
app.route('/v1', v1);

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found' } }, 404));
app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status);
  }
  if (err instanceof HTTPException) return c.json({ error: { code: 'http_error', message: err.message } }, err.status);
  if (err instanceof StoreError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.code === 'cell_too_large' ? 422 : 503);
  }
  console.error(err);
  return c.json({ error: { code: 'server_error', message: 'Something went wrong on our side' } }, 500);
});
