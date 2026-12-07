/**
 * The Google Sheets store, run against the in-memory spreadsheet (same grid rules
 * as Google: fixed size, raw cells, trailing blanks dropped on read).
 */
import { describe, expect, it } from 'vitest';
import { MemorySheetsApi, Store, StoreError } from '../src/store';

const fresh = (api = new MemorySheetsApi(), interval = 0) => new Store(api, { minWriteIntervalMs: interval, retries: 2, retryBaseMs: 1, log: () => {} });

describe('sheets store', () => {
  it('creates one tab per table with a header row', async () => {
    const api = new MemorySheetsApi();
    await fresh(api).ready();
    expect([...api.tabs.keys()]).toEqual(expect.arrayContaining(['users', 'members', 'entries', 'payments', 'grants', 'activity']));
    expect(api.tabs.get('users')!.cells[0]).toEqual(['id', 'phone', 'name', 'createdAt']);
  });

  it('data survives a restart with types intact', async () => {
    const api = new MemorySheetsApi();
    const a = fresh(api);
    const when = new Date('2026-12-03T10:00:00.000Z');
    const e = await a.tx((tx) =>
      tx.insert('entries', {
        weddingId: 'w1',
        sectionId: 's1',
        title: '=IMPORTXML("http://evil")', // must come back as plain text
        status: 'planned',
        createdBy: 'm1',
        finalAmount: 12_50_000_00,
        assigneeIds: ['m2', 'm3'],
        data: { plates: 400, veg: true, menu: 'Paneer, dal' },
        createdAt: when,
      }),
    );
    await a.tx((tx) => tx.insert('users', { phone: '+919876543210', name: 'Priya' }));

    const b = fresh(api);
    await b.ready();
    const back = b.get('entries', e.id)!;
    expect(back).toMatchObject({ title: '=IMPORTXML("http://evil")', finalAmount: 12_50_000_00, estimated: null, assigneeIds: ['m2', 'm3'], data: { plates: 400, veg: true, menu: 'Paneer, dal' }, version: 1, deletedAt: null, functionId: null });
    expect(back.createdAt.toISOString()).toBe(when.toISOString());
    expect(b.findOne('users', (u) => u.name === 'Priya')!.phone).toBe('+919876543210');
  });

  it('a tx that throws leaves nothing behind, in memory or in the sheet', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api);
    await s.ready();
    const writes = api.calls.write;
    await expect(
      s.tx((tx) => {
        tx.insert('users', { phone: '+911', name: 'A' });
        throw new Error('nope');
      }),
    ).rejects.toThrow('nope');
    expect(s.all('users')).toEqual([]);
    expect(api.calls.write).toBe(writes);
    const u = await s.tx((tx) => tx.insert('users', { phone: '+912', name: 'B' }));
    expect(api.tabs.get('users')!.cells[1]![0]).toBe(u.id); // row 2: the failed insert didn't take a row
  });

  it('deleted rows are blanked and stay gone after a restart', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api);
    const [x, y] = await s.tx((tx) => [tx.insert('users', { phone: '+91a', name: 'X' }), tx.insert('users', { phone: '+91b', name: 'Y' })]);
    await s.tx((tx) => tx.remove('users', x.id));
    const again = fresh(api);
    await again.ready();
    expect(again.all('users').map((u) => u.id)).toEqual([y.id]);
  });

  it('grows the sheet when it runs out of rows', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api);
    await s.tx((tx) => {
      for (let i = 0; i < 1500; i++) tx.insert('activity', { weddingId: 'w', actorMemberId: 'm', entity: 'entry', entityId: 'e', action: 'create', summary: `#${i}` });
    });
    expect(api.tabs.get('activity')!.rowCount).toBeGreaterThanOrEqual(1501);
    const again = fresh(api);
    await again.ready();
    expect(again.all('activity')).toHaveLength(1500);
  });

  it('adds new columns to an existing tab and reads old rows by header name', async () => {
    const api = new MemorySheetsApi();
    await api.addSheets([{ title: 'users', rowCount: 10, columnCount: 3 }]);
    // An older sheet: different column order, no createdAt column
    await api.writeRows([
      { title: 'users', row: 1, values: ['name', 'id', 'phone'] },
      { title: 'users', row: 2, values: ['Nani', 'u1', '+919999999999'] },
    ]);
    const s = fresh(api);
    await s.ready();
    expect(s.get('users', 'u1')).toMatchObject({ name: 'Nani', phone: '+919999999999', createdAt: null });
    expect(api.tabs.get('users')!.cells[0]).toEqual(['name', 'id', 'phone', 'createdAt']);
  });

  it('refuses text too large for one cell, without saving anything', async () => {
    const s = fresh();
    await expect(s.tx((tx) => tx.insert('users', { phone: '+91', name: 'x'.repeat(60_000) }))).rejects.toBeInstanceOf(StoreError);
    expect(s.all('users')).toEqual([]);
  });
});

describe('concurrency', () => {
  it('parallel read-check-write txs never interleave (no lost updates)', async () => {
    const s = fresh(new MemorySheetsApi(), 5);
    const e = await s.tx((tx) => tx.insert('entries', { weddingId: 'w', sectionId: 's', title: 'Counter', status: 'todo', createdBy: 'm' }));
    // 25 requests each read the version and bump it, with an await in between
    await Promise.all(
      Array.from({ length: 25 }, () =>
        s.tx(async (tx) => {
          const cur = s.get('entries', e.id)!;
          await new Promise((r) => setTimeout(r, Math.random() * 3));
          tx.update('entries', e.id, { version: cur.version + 1 });
        }),
      ),
    );
    expect(s.get('entries', e.id)!.version).toBe(26);
  });

  it('batches many commits into few Google writes (group commit)', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api, 40);
    await s.ready();
    const before = api.calls.write;
    await Promise.all(Array.from({ length: 30 }, (_, i) => s.tx((tx) => tx.insert('users', { phone: `+91${i}`, name: `U${i}` }))));
    expect(api.calls.write - before).toBeLessThanOrEqual(3);
    const again = fresh(api);
    await again.ready();
    expect(again.all('users')).toHaveLength(30); // and every one of them was saved
  });

  it('a failed save rejects the tx and memory is rebuilt from the sheet', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api);
    const kept = await s.tx((tx) => tx.insert('users', { phone: '+91k', name: 'Kept' }));
    api.failNextWrites = 2; // more than the store's retries
    await expect(s.tx((tx) => tx.insert('users', { phone: '+91l', name: 'Lost' }))).rejects.toMatchObject({ code: 'store_unavailable' });
    await s.tx(() => undefined); // waits for the reload to finish
    expect(s.all('users').map((u) => u.id)).toEqual([kept.id]);
    // and the store works again afterwards
    await s.tx((tx) => tx.insert('users', { phone: '+91m', name: 'Next' }));
    const again = fresh(api);
    await again.ready();
    expect(again.all('users').map((u) => u.name).sort()).toEqual(['Kept', 'Next']);
  });

  it('a transient Google error is retried and nothing is lost', async () => {
    const api = new MemorySheetsApi();
    const s = fresh(api);
    await s.ready();
    api.failNextWrites = 1;
    const u = await s.tx((tx) => tx.insert('users', { phone: '+91r', name: 'Retried' }));
    const again = fresh(api);
    await again.ready();
    expect(again.get('users', u.id)?.name).toBe('Retried');
  });
});

describe('uuidv7', () => {
  it('ids sort in creation order, even within one millisecond, and are valid UUIDs', async () => {
    const { uuidv7 } = await import('../src/store/store');
    const ids = Array.from({ length: 500 }, () => uuidv7(1_700_000_000_000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(500);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidv7(1_800_000_000_000) > ids[499]!).toBe(true);
  });
});
