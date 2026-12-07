/**
 * Where uploaded files (receipts) live. Only the bytes are kept here; who may see
 * them is decided by the API from the `attachments` table.
 *
 * FILES_DIR set → files on local disk in that folder (back it up with the server).
 * Not set → on disk in ./data/files when using Google Sheets, otherwise in memory
 * (tests / local dev, lost on restart like the in-memory sheet).
 * Swap in another FileStore (S3, R2, Drive) later without touching the routes.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { storeKind } from './store';

export interface FileStore {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
}

/** Keys are server-made ids only, never user input, but check anyway so nothing escapes the folder. */
const safeKey = (key: string) => {
  if (!/^[a-zA-Z0-9-]+$/.test(key)) throw new Error(`Bad file key ${key}`);
  return key;
};

export class DiskFileStore implements FileStore {
  constructor(private dir: string) {}
  // Two-level fan-out keeps folders small: ab/abcdef…
  private path(key: string) {
    const k = safeKey(key);
    return join(this.dir, k.slice(0, 2), k);
  }
  async put(key: string, bytes: Uint8Array) {
    const p = this.path(key);
    await mkdir(join(p, '..'), { recursive: true });
    await writeFile(p, bytes, { flag: 'wx' });
  }
  async get(key: string) {
    try {
      return await readFile(this.path(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
  async remove(key: string) {
    await rm(this.path(key), { force: true });
  }
}

export class MemoryFileStore implements FileStore {
  private files = new Map<string, Uint8Array>();
  async put(key: string, bytes: Uint8Array) {
    this.files.set(safeKey(key), bytes);
  }
  async get(key: string) {
    return this.files.get(safeKey(key)) ?? null;
  }
  async remove(key: string) {
    this.files.delete(safeKey(key));
  }
}

function createFileStore(): FileStore {
  const dir = process.env.FILES_DIR || (storeKind === 'google' ? './data/files' : '');
  if (!dir) return new MemoryFileStore();
  return new DiskFileStore(resolve(dir));
}

export const files = createFileStore();

// ── what we accept ──────────────────────────────────────────────────────────
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * The file type comes from the file's first bytes, not from its name or the
 * browser's say-so, so nothing else (HTML, scripts) can be stored and served back.
 */
export function sniffType(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, j) => b[i + j] === x);
  const ascii = (i: number, s: string) => at(i, ...[...s].map((ch) => ch.charCodeAt(0)));
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return { mime: 'image/webp', ext: 'webp' };
  if (ascii(4, 'ftyp') && ['heic', 'heix', 'mif1', 'msf1', 'hevc'].some((brand) => ascii(8, brand))) return { mime: 'image/heic', ext: 'heic' };
  if (ascii(0, '%PDF-')) return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

// ── signed, expiring download links ─────────────────────────────────────────
/** Long enough to look at a receipt; short enough that a forwarded link soon dies. */
export const LINK_TTL_S = 15 * 60;
const key = createHmac('sha256', process.env.JWT_SECRET ?? '').update('file-links').digest();
const sig = (id: string, exp: number) => createHmac('sha256', key).update(`${id}.${exp}`).digest('base64url');

/** Path (under /v1) that serves the file without a login header, valid for LINK_TTL_S. */
export function signedPath(attachmentId: string, now = Date.now()) {
  const exp = Math.floor(now / 1000) + LINK_TTL_S;
  return `/files/${attachmentId}?exp=${exp}&sig=${sig(attachmentId, exp)}`;
}

export function checkSignature(attachmentId: string, exp: string | undefined, s: string | undefined) {
  const e = Number(exp);
  if (!s || !Number.isInteger(e) || e < Date.now() / 1000) return false;
  const want = Buffer.from(sig(attachmentId, e));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got);
}
