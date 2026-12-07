import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

export class ApiError extends HTTPException {
  constructor(
    status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 422 | 429,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(status, { message });
  }
}

export const forbidden = (code = 'forbidden', message = "You don't have access to do that", details?: unknown) =>
  new ApiError(403, code, message, details);
export const notFound = (what = 'Not found') => new ApiError(404, 'not_found', what);

export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw new ApiError(400, 'invalid_json', 'Request body must be JSON');
  }
  const res = schema.safeParse(json);
  if (!res.success) {
    throw new ApiError(422, 'validation_failed', res.error.issues[0]?.message ?? 'Invalid input', res.error.issues);
  }
  return res.data;
}

export const todayISO = () => new Date().toISOString().slice(0, 10);

// ── paging ──────────────────────────────────────────────────────────────────
/** Lists come newest first, ordered by (time, id) so pages never skip or repeat rows. */
export type PageKey = { ms: number; id: string };
export const DEFAULT_PAGE = 50;
export const MAX_PAGE = 200;

export const byKeyDesc = (a: PageKey, b: PageKey) => b.ms - a.ms || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0);

const encodeCursor = (k: PageKey) => Buffer.from(`${k.ms}|${k.id}`).toString('base64url');
function decodeCursor(c: string | undefined): PageKey | null {
  if (!c) return null;
  const [ms, id] = Buffer.from(c, 'base64url').toString().split('|');
  if (!ms || !id || !Number.isFinite(Number(ms))) throw new ApiError(400, 'bad_cursor', 'Invalid page cursor');
  return { ms: Number(ms), id };
}

export function pageLimit(raw: string | undefined) {
  const n = raw === undefined ? DEFAULT_PAGE : Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new ApiError(400, 'bad_limit', 'limit must be a positive number');
  return Math.min(n, MAX_PAGE);
}

/**
 * One page of `rows` (already sorted with byKeyDesc). `accept` filters while
 * paging, so a page fills up even when many rows are hidden from this viewer.
 */
export function paginate<T>(rows: T[], key: (t: T) => PageKey, opts: { cursor?: string; limit?: string }, accept: (t: T) => boolean = () => true) {
  const after = decodeCursor(opts.cursor);
  const limit = pageLimit(opts.limit);
  const items: T[] = [];
  let i = 0;
  if (after) while (i < rows.length && byKeyDesc(after, key(rows[i]!)) >= 0) i++;
  for (; i < rows.length && items.length < limit; i++) if (accept(rows[i]!)) items.push(rows[i]!);
  // More only if something after the last item would pass the filter
  const more = rows.slice(i).some(accept);
  return { items, nextCursor: more && items.length ? encodeCursor(key(items[items.length - 1]!)) : null };
}
