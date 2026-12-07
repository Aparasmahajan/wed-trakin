import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { DiskFileStore, sniffType } from '../src/files';

describe('DiskFileStore', () => {
  let dir = '';
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('saves, reads and removes files by id, refusing anything path-like', async () => {
    dir = await mkdtemp(join(tmpdir(), 'shaadi-files-'));
    const fs = new DiskFileStore(dir);
    const id = '3f2a9c1e-0000-4000-8000-000000000001';
    await fs.put(id, new Uint8Array([1, 2, 3]));
    expect(await readdir(join(dir, '3f'))).toEqual([id]);
    expect(await fs.get(id)).toEqual(Buffer.from([1, 2, 3]));
    // Never overwrites an existing file
    await expect(fs.put(id, new Uint8Array([9]))).rejects.toThrow();
    await fs.remove(id);
    expect(await fs.get(id)).toBeNull();
    await expect(fs.get('../../etc/passwd')).rejects.toThrow('Bad file key');
  });
});

describe('sniffType', () => {
  const b = (s: string) => new TextEncoder().encode(s);
  it('knows photos and PDFs by their bytes, nothing else', () => {
    expect(sniffType(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]))?.mime).toBe('image/jpeg');
    expect(sniffType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe('image/png');
    expect(sniffType(b('RIFF\0\0\0\0WEBPVP8 '))?.mime).toBe('image/webp');
    expect(sniffType(b('\0\0\0\x18ftypheic'))?.mime).toBe('image/heic');
    expect(sniffType(b('%PDF-1.7'))?.mime).toBe('application/pdf');
    expect(sniffType(b('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffType(b('GIF89a'))).toBeNull();
  });
});
