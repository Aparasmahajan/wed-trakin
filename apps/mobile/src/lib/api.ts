import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API base URL:
 *  1. EXPO_PUBLIC_API_URL if set
 *  2. on a phone running Expo Go: the dev machine's LAN IP (from the Metro host) on port 8787
 *  3. localhost:8787
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (Platform.OS !== 'web' && host) return `http://${host}:8787`;
  return 'http://localhost:8787';
}

export const API_URL = resolveBaseUrl();

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface Tokens {
  token: string;
  refreshToken: string;
}

let tokens: Tokens | null = null;
let hooks: {
  /** Save rotated tokens (or clear them) */
  persist?: (t: Tokens | null) => void;
  /** Read what's saved, to pick up tokens another tab already refreshed */
  readSaved?: () => Promise<Tokens | null>;
  /** The session is over: go back to login */
  onLoggedOut?: () => void;
} = {};

export const setTokens = (t: Tokens | null) => {
  tokens = t;
};
export const configureAuth = (h: typeof hooks) => {
  hooks = h;
};

let refreshing: Promise<boolean> | null = null;

/** Swaps the refresh token for new tokens. One refresh at a time; parallel callers share it. */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      for (let attempt = 0; attempt < 2 && tokens; attempt++) {
        const res = await fetch(`${API_URL}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken: tokens.refreshToken }),
        });
        if (res.ok) {
          const j = (await res.json()) as Tokens;
          tokens = { token: j.token, refreshToken: j.refreshToken };
          hooks.persist?.(tokens);
          return true;
        }
        // Another tab refreshed first: its new tokens are already saved
        if (res.status === 409) {
          const saved = await hooks.readSaved?.();
          if (saved && saved.refreshToken !== tokens.refreshToken) {
            tokens = saved;
            return true;
          }
          continue;
        }
        return false;
      }
      return false;
    } catch {
      throw new ApiError(0, 'offline', "Can't reach the server — check your internet");
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function send(method: string, path: string, body: unknown, extra: Record<string, string> = {}) {
  // FormData (file uploads) sets its own multipart content type
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  try {
    return await fetch(`${API_URL}/v1${path}`, {
      method,
      headers: {
        ...(isForm ? {} : { 'content-type': 'application/json' }),
        ...(tokens ? { authorization: `Bearer ${tokens.token}` } : {}),
        ...extra,
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline', "Can't reach the server — check your internet");
  }
}

export async function api<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let res = await send(method, path, body, headers);
  let json = await res.json().catch(() => ({}));
  // Access tokens last 15 minutes: refresh quietly and try once more
  if (res.status === 401 && json?.error?.code === 'token_expired' && tokens) {
    if (await refresh()) {
      res = await send(method, path, body, headers);
      json = await res.json().catch(() => ({}));
    }
  }
  if (!res.ok) {
    if (res.status === 401 && tokens) hooks.onLoggedOut?.();
    throw new ApiError(res.status, json?.error?.code ?? 'error', json?.error?.message ?? 'Something went wrong');
  }
  return json as T;
}

export const get = <T>(p: string) => api<T>('GET', p);
export const post = <T>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const patch = <T>(p: string, b: unknown) => api<T>('PATCH', p, b);
export const put = <T>(p: string, b: unknown) => api<T>('PUT', p, b);
export const del = <T>(p: string) => api<T>('DELETE', p);
export const upload = <T>(p: string, form: FormData) => api<T>('POST', p, form);
/** Full address of a file link the API returned (they start with /v1/…). */
export const fileUrl = (path: string) => `${API_URL}${path}`;
