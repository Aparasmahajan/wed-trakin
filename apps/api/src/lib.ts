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
