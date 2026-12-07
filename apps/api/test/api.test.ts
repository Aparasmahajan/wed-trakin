/**
 * End-to-end permission scenarios against the API (in-memory spreadsheet store).
 * Story: Priya (owner, bride side) → Arjun's father (groom side admin, Decor + Catering)
 * → groom-side cousin Vikram (Decor write, side scope, no money).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { store } from '../src/store';

let n = 0;
const phone = () => `9${String(Date.now()).slice(-6)}${String(n++).padStart(3, '0')}`;

async function call(token: string | null, method: string, path: string, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const res = await app.request(`/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json()) as any;
  return { status: res.status, json };
}

/** GET a paged list and return just its items (first page) */
async function getPage(token: string | null, method: string, path: string) {
  const r = await call(token, method, path);
  return { status: r.status, json: r.json.items as any[], nextCursor: r.json.nextCursor as string | null };
}

async function login(p: string, name: string) {
  const otp = await call(null, 'POST', '/auth/otp', { phone: p });
  const v = await call(null, 'POST', '/auth/verify', { phone: p, code: otp.json.devCode, name });
  expect(v.status).toBe(200);
  const token = v.json.token as string;
  // Say yes to every waiting invitation, like tapping "Join" in the app
  await joinAll(token);
  return token;
}

/** Logs in without joining anything. */
async function loginOnly(p: string, name: string) {
  const otp = await call(null, 'POST', '/auth/otp', { phone: p });
  const v = await call(null, 'POST', '/auth/verify', { phone: p, code: otp.json.devCode, name, device: 'Test phone' });
  expect(v.status).toBe(200);
  return v.json as { token: string; refreshToken: string; expiresIn: number };
}

async function joinAll(token: string) {
  const pending = await call(token, 'GET', '/invites');
  for (const inv of pending.json) expect((await call(token, 'POST', `/invites/${inv.id}/accept`)).status).toBe(200);
}

let owner: string, groomAdmin: string, vikram: string, stranger: string;
let wid: string;
let decor: string, catering: string, jewellery: string;
const groomAdminPhone = phone();
const vikramPhone = phone();

beforeAll(async () => {
  owner = await login(phone(), 'Priya');
  stranger = await login(phone(), 'Stranger');
});

describe('wedding setup', () => {
  it('rejects unauthenticated requests', async () => {
    expect((await call(null, 'GET', '/weddings')).status).toBe(401);
  });

  it('owner creates a wedding with seeded sections and functions', async () => {
    const r = await call(owner, 'POST', '/weddings', { brideName: 'Priya', groomName: 'Arjun', template: 'north_indian', mySide: 'bride', totalBudget: 25_00_000_00, date: '2027-02-14' });
    expect(r.status).toBe(201);
    wid = r.json.id;
    const secs = await call(owner, 'GET', `/weddings/${wid}/sections`);
    expect(secs.json.length).toBe(19);
    decor = secs.json.find((s: any) => s.key === 'decor').id;
    catering = secs.json.find((s: any) => s.key === 'catering').id;
    jewellery = secs.json.find((s: any) => s.key === 'jewellery').id;
    const fns = await call(owner, 'GET', `/weddings/${wid}/functions`);
    expect(fns.json.map((f: any) => f.name)).toContain('Sangeet');
  });

  it('strangers cannot see the wedding (404, not 403)', async () => {
    expect((await call(stranger, 'GET', `/weddings/${wid}`)).status).toBe(404);
  });
});

describe('delegation', () => {
  it('owner invites a groom-side admin for Decor + Catering', async () => {
    const r = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Mr Sharma', phone: groomAdminPhone, role: 'side_admin', side: 'groom', adminSections: [decor, catering] });
    expect(r.status).toBe(201);
    groomAdmin = await login(groomAdminPhone, 'Mr Sharma');
    const list = await call(groomAdmin, 'GET', '/weddings');
    expect(list.json[0].myRole).toBe('side_admin');
  });

  it('side admin sees only governed sections, never private jewellery', async () => {
    const secs = await call(groomAdmin, 'GET', `/weddings/${wid}/sections`);
    const ids = secs.json.map((s: any) => s.id);
    expect(ids).toEqual(expect.arrayContaining([decor, catering]));
    expect(ids).not.toContain(jewellery);
    expect((await call(groomAdmin, 'GET', `/weddings/${wid}/sections/${jewellery}`)).status).toBe(404);
  });

  it('side admin cannot invite bride-side people or other admins', async () => {
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/members`, { name: 'X', phone: phone(), role: 'member', side: 'bride' })).status).toBe(403);
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/members`, { name: 'X', phone: phone(), role: 'side_admin', side: 'groom' })).status).toBe(403);
  });

  it('side admin cannot grant "all" scope or sections they do not manage', async () => {
    const tooWide = await call(groomAdmin, 'POST', `/weddings/${wid}/members`, { name: 'Vikram', phone: vikramPhone, role: 'member', side: 'groom', grants: [{ sectionId: decor, level: 'write', scope: 'all' }] });
    expect(tooWide.status).toBe(403);
    expect(tooWide.json.error.code).toBe('grant_exceeds_granter');
    const notMine = await call(groomAdmin, 'POST', `/weddings/${wid}/members`, { name: 'Vikram', phone: vikramPhone, role: 'member', side: 'groom', grants: [{ sectionId: jewellery, level: 'read', scope: 'side' }] });
    expect(notMine.status).toBe(403);
  });

  it('side admin onboards Vikram: Decor write, side scope, no money', async () => {
    const r = await call(groomAdmin, 'POST', `/weddings/${wid}/members`, {
      name: 'Vikram',
      phone: vikramPhone,
      role: 'member',
      side: 'groom',
      grants: [{ sectionId: decor, level: 'write', scope: 'side', columns: { estimated: 'hidden', final_amount: 'hidden', paid: 'hidden', balance: 'hidden' } }],
    });
    expect(r.status).toBe(201);
    vikram = await login(vikramPhone, 'Vikram');
  });
});

describe('expenses & privacy', () => {
  let brideEntry: string, groomEntry: string;

  it('owner logs a bride-side decor expense with money', async () => {
    const r = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Mandap flowers', side: 'bride', finalAmount: 1_20_000_00 });
    expect(r.status).toBe(201);
    brideEntry = r.json.id;
  });

  it('Vikram adds a groom-side entry but cannot set amounts', async () => {
    const withMoney = await call(vikram, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Baraat lights', finalAmount: 50_000_00 });
    expect(withMoney.status).toBe(403);
    expect(withMoney.json.error.code).toBe('column_forbidden');
    const ok = await call(vikram, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Baraat lights' });
    expect(ok.status).toBe(201);
    expect(ok.json.side).toBe('groom');
    groomEntry = ok.json.id;
  });

  it('Vikram cannot create entries for the bride side', async () => {
    expect((await call(vikram, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'X', side: 'bride' })).status).toBe(403);
  });

  it('Vikram sees only groom/shared entries, and no money fields at all', async () => {
    const r = await getPage(vikram, 'GET', `/weddings/${wid}/sections/${decor}/entries`);
    expect(r.json.map((e: any) => e.id)).toEqual([groomEntry]);
    const e = r.json[0];
    for (const k of ['estimated', 'finalAmount', 'paid', 'balance']) expect(k in e).toBe(false);
    expect((await call(vikram, 'GET', `/weddings/${wid}/entries/${brideEntry}`)).status).toBe(404);
  });

  it('Vikram sees no totals and no other sections (Tasks only for his own tasks)', async () => {
    const secs = await call(vikram, 'GET', `/weddings/${wid}/sections`);
    expect(secs.json.map((s: any) => s.key)).toEqual(['decor', 'tasks']);
    expect(secs.json[1].totals.count).toBe(0);
    expect(secs.json[0].totals.committed).toBeNull();
    const dash = await call(vikram, 'GET', `/weddings/${wid}/dashboard`);
    expect(dash.json.committed).toBe(0);
    expect(dash.json.totalBudget).toBeNull();
  });

  it('Vikram cannot record payments (money hidden)', async () => {
    expect((await call(vikram, 'POST', `/weddings/${wid}/entries/${groomEntry}/payments`, { amount: 100, paidOn: '2026-12-01', mode: 'cash' })).status).toBe(403);
  });

  it('side admin sets the amount and pays in two parts → status flows to paid', async () => {
    const cur = await call(groomAdmin, 'GET', `/weddings/${wid}/entries/${groomEntry}`);
    const p = await call(groomAdmin, 'PATCH', `/weddings/${wid}/entries/${groomEntry}`, { version: cur.json.version, finalAmount: 40_000_00 });
    expect(p.status).toBe(200);
    const a = await call(groomAdmin, 'POST', `/weddings/${wid}/entries/${groomEntry}/payments`, { amount: 10_000_00, paidOn: '2026-12-01', mode: 'upi' });
    expect(a.json.status).toBe('partly_paid');
    const b = await call(groomAdmin, 'POST', `/weddings/${wid}/entries/${groomEntry}/payments`, { amount: 30_000_00, paidOn: '2026-12-02', mode: 'cash' });
    expect(b.json.status).toBe('paid');
    expect(b.json.entry.balance).toBe(0);
  });

  it('stale versions are rejected', async () => {
    const r = await call(owner, 'PATCH', `/weddings/${wid}/entries/${brideEntry}`, { version: 99, title: 'X' });
    expect(r.status).toBe(409);
  });

  it('owner dashboard counts everything', async () => {
    const dash = await call(owner, 'GET', `/weddings/${wid}/dashboard`);
    expect(dash.json.committed).toBe(1_60_000_00);
    expect(dash.json.paid).toBe(40_000_00);
    expect(dash.json.bySide.groom.paid).toBe(40_000_00);
  });

  it('activity feed is filtered to what you can see', async () => {
    const v = await getPage(vikram, 'GET', `/weddings/${wid}/activity`);
    expect(v.json.some((a: any) => a.summary.includes('Mandap flowers'))).toBe(false);
    const o = await getPage(owner, 'GET', `/weddings/${wid}/activity`);
    expect(o.json.some((a: any) => a.summary.includes('Mandap flowers'))).toBe(true);
  });
});

describe('approvals', () => {
  it('payments above the threshold by members wait for approval', async () => {
    await call(owner, 'PATCH', `/weddings/${wid}`, { approvalThreshold: 5_000_00 });
    const helperPhone = phone();
    await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Neha', phone: helperPhone, role: 'member', side: 'bride', grants: [{ sectionId: catering, level: 'write', scope: 'all' }] });
    const neha = await login(helperPhone, 'Neha');
    const e = await call(neha, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Halwai advance', finalAmount: 2_00_000_00 });
    const p = await call(neha, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 50_000_00, paidOn: '2026-12-02', mode: 'bank' });
    expect(p.json.pending).toBe(true);
    expect(p.json.entry.paid).toBe(0);
    const pid = p.json.paymentId;
    expect((await call(neha, 'POST', `/weddings/${wid}/entries/payments/${pid}/approve`)).status).toBe(403);
    const ok = await call(owner, 'POST', `/weddings/${wid}/entries/payments/${pid}/approve`);
    expect(ok.json.paid).toBe(50_000_00);
    expect(ok.json.status).toBe('partly_paid');
  });
});

describe('sections & columns', () => {
  it('owner adds a custom section with columns, side admin cannot', async () => {
    const r = await call(owner, 'POST', `/weddings/${wid}/sections`, { name: 'Rented Items', type: 'expense', columns: [{ label: 'Return date', type: 'date' }, { label: 'Deposit', type: 'currency' }] });
    expect(r.status).toBe(201);
    const d = await call(owner, 'GET', `/weddings/${wid}/sections/${r.json.id}`);
    expect(d.json.columns.map((c: any) => c.key)).toEqual(expect.arrayContaining(['return_date', 'deposit']));
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/sections`, { name: 'Nope' })).status).toBe(403);
  });

  it('system columns cannot be deleted; default sections with data must be archived', async () => {
    const d = await call(owner, 'GET', `/weddings/${wid}/sections/${decor}`);
    const title = d.json.columns.find((c: any) => c.key === 'title');
    expect((await call(owner, 'DELETE', `/weddings/${wid}/sections/${decor}/columns/${title.id}`)).status).toBe(409);
    expect((await call(owner, 'DELETE', `/weddings/${wid}/sections/${decor}`)).status).toBe(409);
  });

  it('custom values are type-checked and hidden columns stay hidden', async () => {
    const d = await call(owner, 'GET', `/weddings/${wid}/sections/${decor}`);
    expect(d.json.columns.some((c: any) => c.key === 'theme')).toBe(true);
    const bad = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'X', data: { mandap: 'yes' } });
    expect(bad.status).toBe(422);
    const v = await call(vikram, 'GET', `/weddings/${wid}/sections/${decor}`);
    expect(v.json.columns.some((c: any) => c.key === 'final_amount')).toBe(false);
  });
});

describe('custom money columns follow "No money"', () => {
  it('Vikram cannot see or write a currency column added to Decor after his grant', async () => {
    const col = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/columns`, { label: 'Advance', type: 'currency' });
    expect(col.status).toBe(201);
    await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Stage lights', side: 'groom', data: { advance: 5_000_00 } });
    const d = await call(vikram, 'GET', `/weddings/${wid}/sections/${decor}`);
    expect(d.json.columns.some((c: any) => c.key === 'advance')).toBe(false);
    const list = await getPage(vikram, 'GET', `/weddings/${wid}/sections/${decor}/entries`);
    const lights = list.json.find((e: any) => e.title === 'Stage lights');
    expect(lights).toBeDefined();
    expect('advance' in lights.data).toBe(false);
    const w = await call(vikram, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Y', data: { advance: 100 } });
    expect(w.status).toBe(403);
  });
});

describe('own tasks by default', () => {
  it('a helper with no Tasks grant sees a task assigned to him and can tick it off', async () => {
    const tasks = (await call(owner, 'GET', `/weddings/${wid}/sections`)).json.find((s: any) => s.key === 'tasks').id;
    const people = await call(owner, 'GET', `/weddings/${wid}/members`);
    const vik = people.json.find((m: any) => m.name === 'Vikram');
    const t = await call(owner, 'POST', `/weddings/${wid}/sections/${tasks}/entries`, { title: 'Collect safas', side: 'groom', assigneeIds: [vik.id] });
    expect(t.status).toBe(201);
    const mine = await call(vikram, 'GET', `/weddings/${wid}/my-tasks`);
    expect(mine.json.map((x: any) => x.id)).toEqual([t.json.id]);
    const done = await call(vikram, 'PATCH', `/weddings/${wid}/entries/${t.json.id}`, { version: t.json.version, status: 'done' });
    expect(done.status).toBe(200);
    // ...but not the seeded ritual tasks nobody assigned to him
    const all = await getPage(vikram, 'GET', `/weddings/${wid}/sections/${tasks}/entries`);
    expect(all.json.length).toBe(1);
  });
});

describe('side lock: only the owner sees both sides', () => {
  it('a side admin given "all" scope by the owner still never sees the other side', async () => {
    const people = await call(owner, 'GET', `/weddings/${wid}/members`);
    const admin = people.json.find((m: any) => m.name === 'Mr Sharma');
    expect((await call(owner, 'PUT', `/weddings/${wid}/members/${admin.id}/grants`, { grants: [{ sectionId: jewellery, level: 'read', scope: 'all' }] })).status).toBe(200);
    await call(owner, 'POST', `/weddings/${wid}/sections/${jewellery}/entries`, { title: 'Bride necklace', side: 'bride', finalAmount: 3_00_000_00 });
    const groomPiece = await call(owner, 'POST', `/weddings/${wid}/sections/${jewellery}/entries`, { title: 'Groom kada', side: 'groom', finalAmount: 80_000_00 });
    const list = await getPage(groomAdmin, 'GET', `/weddings/${wid}/sections/${jewellery}/entries`);
    expect(list.json.map((e: any) => e.title)).toEqual(['Groom kada']);
    expect((await call(groomAdmin, 'GET', `/weddings/${wid}/entries/${groomPiece.json.id}`)).status).toBe(200);
    const decorList = await getPage(groomAdmin, 'GET', `/weddings/${wid}/sections/${decor}/entries`);
    expect(decorList.json.some((e: any) => e.title === 'Mandap flowers')).toBe(false);
  });

  it('side admins do not see the other side\'s people or their access changes', async () => {
    const people = await call(groomAdmin, 'GET', `/weddings/${wid}/members`);
    const names = people.json.map((m: any) => m.name);
    expect(names).toContain('Priya'); // the owner
    expect(names).toContain('Vikram');
    expect(names).not.toContain('Neha'); // bride-side helper
    const neha = (await call(owner, 'GET', `/weddings/${wid}/members`)).json.find((m: any) => m.name === 'Neha');
    expect((await call(groomAdmin, 'GET', `/weddings/${wid}/members/${neha.id}/grants`)).status).toBe(404);
    const feed = await getPage(groomAdmin, 'GET', `/weddings/${wid}/activity`);
    expect(feed.json.some((a: any) => a.summary.includes('Neha'))).toBe(false);
  });

  it('the owner sees both sides', async () => {
    const list = await getPage(owner, 'GET', `/weddings/${wid}/sections/${jewellery}/entries`);
    expect(list.json.map((e: any) => e.title).sort()).toEqual(['Bride necklace', 'Groom kada']);
  });
});

describe('two people editing at the same moment', () => {
  it('only one of several simultaneous edits of the same version wins; the rest get 409', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Phoolwala', side: 'shared', finalAmount: 10_000_00 });
    const v = e.json.version;
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((i) => call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: v, finalAmount: i * 1_000_00 })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  });

  it('two approvers clicking at once: one approves, the other is told it is done', async () => {
    const helperPhone = phone();
    await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Kiran', phone: helperPhone, role: 'member', side: 'groom', grants: [{ sectionId: decor, level: 'write', scope: 'side' }] });
    const kiran = await login(helperPhone, 'Kiran');
    const e = await call(kiran, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Ghodi', finalAmount: 50_000_00 });
    const p = await call(kiran, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 20_000_00, paidOn: '2026-12-03', mode: 'cash' });
    expect(p.json.pending).toBe(true);
    const [a, b] = await Promise.all([
      call(owner, 'POST', `/weddings/${wid}/entries/payments/${p.json.paymentId}/approve`),
      call(groomAdmin, 'POST', `/weddings/${wid}/entries/payments/${p.json.paymentId}/approve`),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const after = await call(owner, 'GET', `/weddings/${wid}/entries/${e.json.id}`);
    expect(after.json.paid).toBe(20_000_00); // counted once
  });

  it('the same phone invited twice at once joins only once', async () => {
    const p = phone();
    const [a, b] = await Promise.all([
      call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Twin', phone: p, role: 'member', side: 'bride' }),
      call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Twin', phone: p, role: 'member', side: 'bride' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });
});

describe('closing permission gaps', () => {
  it('a deleted column\'s values do not come back when a column with the same name is added', async () => {
    const col = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/columns`, { label: 'Tasting note', type: 'text' });
    expect(col.json.key).toBe('tasting_note');
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Paneer tasting', data: { tasting_note: 'too salty' } });
    expect(e.json.data.tasting_note).toBe('too salty');
    expect((await call(owner, 'DELETE', `/weddings/${wid}/sections/${catering}/columns/${col.json.id}`)).status).toBe(200);
    const again = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/columns`, { label: 'Tasting note', type: 'text' });
    expect(again.json.key).toBe('tasting_note');
    const after = await call(owner, 'GET', `/weddings/${wid}/entries/${e.json.id}`);
    expect(after.json.data).toEqual({});
  });

  it('only the owner can delete a default section, even an empty one', async () => {
    const secs = await call(owner, 'GET', `/weddings/${wid}/sections`);
    const used = ['decor', 'catering', 'jewellery', 'tasks'];
    const empty = secs.json.find((s: any) => s.key && !used.includes(s.key) && s.entryCount === 0) ?? secs.json.find((s: any) => s.key && !used.includes(s.key));
    const p = phone();
    await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Rohit', phone: p, role: 'side_admin', side: 'groom', adminSections: [empty.id] });
    const rohit = await login(p, 'Rohit');
    const r = await call(rohit, 'DELETE', `/weddings/${wid}/sections/${empty.id}`);
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('owner_only');
    expect((await call(owner, 'DELETE', `/weddings/${wid}/sections/${empty.id}`)).status).toBe(200);
  });

  it('someone who recorded a payment cannot delete it after losing edit access', async () => {
    const p = phone();
    const m = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Kiran', phone: p, role: 'member', side: 'bride', grants: [{ sectionId: catering, level: 'write', scope: 'all' }] });
    const kiran = await login(p, 'Kiran');
    const e = await call(kiran, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Sweets', finalAmount: 10_000_00 });
    const a = await call(kiran, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 1_000_00, paidOn: '2026-12-03', mode: 'cash' });
    const b = await call(kiran, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 1_000_00, paidOn: '2026-12-04', mode: 'cash' });
    // While still allowed, Kiran can remove her own payment
    expect((await call(kiran, 'DELETE', `/weddings/${wid}/entries/payments/${a.json.paymentId}`)).status).toBe(200);
    const mid = m.json.id ?? (await call(owner, 'GET', `/weddings/${wid}/members`)).json.find((x: any) => x.name === 'Kiran').id;
    expect((await call(owner, 'PUT', `/weddings/${wid}/members/${mid}/grants`, { grants: [{ sectionId: catering, level: 'read', scope: 'all' }] })).status).toBe(200);
    expect((await call(kiran, 'DELETE', `/weddings/${wid}/entries/payments/${b.json.paymentId}`)).status).toBe(403);
    expect((await call(owner, 'DELETE', `/weddings/${wid}/entries/payments/${b.json.paymentId}`)).status).toBe(200);
  });
});

describe('sessions: short tokens, rotating refresh, real logout', () => {
  const ago = (ms: number) => new Date(Date.now() - ms);

  it('login gives a 15-minute token and a refresh token; refresh rotates it', async () => {
    const s = await loginOnly(phone(), 'Asha');
    expect(s.expiresIn).toBe(900);
    expect((await call(s.token, 'GET', '/me')).status).toBe(200);
    const r = await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken });
    expect(r.status).toBe(200);
    expect(r.json.refreshToken).not.toBe(s.refreshToken);
    expect((await call(r.json.token, 'GET', '/me')).status).toBe(200);
    // A second tab sending the old token moments later is told to retry, not logged out
    const raced = await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken });
    expect(raced.status).toBe(409);
    expect((await call(r.json.token, 'GET', '/me')).status).toBe(200);
  });

  it('an old refresh token used again later ends the whole session (stolen token)', async () => {
    const s = await loginOnly(phone(), 'Bina');
    const r = await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken });
    const sid = s.refreshToken.split('.')[0]!;
    await store.tx((tx) => tx.update('sessions', sid, { rotatedAt: ago(5 * 60 * 1000) }));
    expect((await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken })).status).toBe(401);
    expect((await call(null, 'POST', '/auth/refresh', { refreshToken: r.json.refreshToken })).status).toBe(401);
    const me = await call(r.json.token, 'GET', '/me');
    expect(me.status).toBe(401);
    expect(me.json.error.code).toBe('session_ended');
  });

  it('logout ends the session at once, for the access and the refresh token', async () => {
    const s = await loginOnly(phone(), 'Chetan');
    expect((await call(s.token, 'POST', '/auth/logout')).status).toBe(200);
    expect((await call(s.token, 'GET', '/me')).status).toBe(401);
    expect((await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken })).status).toBe(401);
  });

  it('"log out other devices" keeps this one and ends the rest', async () => {
    const p = phone();
    const a = await loginOnly(p, 'Deepa');
    const b = await loginOnly(p, 'Deepa');
    const list = await call(a.token, 'GET', '/auth/sessions');
    expect(list.json.length).toBe(2);
    expect(list.json.find((x: any) => x.current).device).toBe('Test phone');
    expect((await call(a.token, 'POST', '/auth/logout-others')).json.loggedOut).toBe(1);
    expect((await call(b.token, 'GET', '/me')).status).toBe(401);
    expect((await call(a.token, 'GET', '/me')).status).toBe(200);
    // Someone else's session can't be touched
    const other = await loginOnly(phone(), 'Eshan');
    expect((await call(other.token, 'DELETE', `/auth/sessions/${a.refreshToken.split('.')[0]}`)).status).toBe(404);
  });

  it('sessions run out after 30 idle days, and refresh never stretches past 90 days', async () => {
    const s = await loginOnly(phone(), 'Farah');
    const sid = s.refreshToken.split('.')[0]!;
    await store.tx((tx) => tx.update('sessions', sid, { createdAt: ago(89.99 * 24 * 3600 * 1000) }));
    const r = await call(null, 'POST', '/auth/refresh', { refreshToken: s.refreshToken });
    expect(r.status).toBe(200);
    expect(store.get('sessions', sid)!.expiresAt.getTime()).toBeLessThan(Date.now() + 24 * 3600 * 1000);
    await store.tx((tx) => tx.update('sessions', sid, { expiresAt: ago(1000) }));
    expect((await call(null, 'POST', '/auth/refresh', { refreshToken: r.json.refreshToken })).status).toBe(401);
    expect((await call(r.json.token, 'GET', '/me')).status).toBe(401);
  });

  it('tokens without a session (the old 30-day kind) are refused', async () => {
    const { SignJWT } = await import('jose');
    const old = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject('someone').setExpirationTime('30d').sign(new TextEncoder().encode(process.env.JWT_SECRET!));
    expect((await call(old, 'GET', '/me')).status).toBe(401);
  });
});

describe('invite links: single use, 7 days, only for the invited number', () => {
  it('logging in does not join a wedding by itself; the invite waits for a yes', async () => {
    const p = phone();
    const inv = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Gauri', phone: p, role: 'member', side: 'bride' });
    expect(inv.status).toBe(201);
    expect(inv.json.status).toBe('invited');
    expect(typeof inv.json.inviteToken).toBe('string');
    const s = await loginOnly(p, 'Gauri');
    expect((await call(s.token, 'GET', '/weddings')).json).toEqual([]);
    const pending = await call(s.token, 'GET', '/invites');
    expect(pending.json.map((x: any) => x.weddingTitle)).toEqual([expect.stringContaining(' weds ')]);
    expect((await call(s.token, 'POST', `/invites/${pending.json[0].id}/accept`)).status).toBe(200);
    expect((await call(s.token, 'GET', '/weddings')).json.length).toBe(1);
  });

  it('the link shows who invited you without logging in, works once, and only for that number', async () => {
    const p = phone();
    const inv = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Harsh', phone: p, role: 'member', side: 'bride' });
    const token = inv.json.inviteToken;
    const preview = await call(null, 'GET', `/invites/link/${token}`);
    expect(preview.status).toBe(200);
    expect(preview.json).toMatchObject({ invitedByName: 'Priya', name: 'Harsh', phoneLast4: p.slice(-4), expired: false });
    expect(JSON.stringify(preview.json)).not.toContain(p);

    const wrong = await loginOnly(phone(), 'Not Harsh');
    const w = await call(wrong.token, 'POST', `/invites/link/${token}/accept`);
    expect(w.status).toBe(403);
    expect(w.json.error.code).toBe('wrong_phone');

    const right = await loginOnly(p, 'Harsh');
    const ok = await call(right.token, 'POST', `/invites/link/${token}/accept`);
    expect(ok.status).toBe(200);
    expect(ok.json.weddingId).toBe(wid);
    expect((await call(right.token, 'POST', `/invites/link/${token}/accept`)).status).toBe(404);
    expect((await call(null, 'GET', `/invites/link/${token}`)).status).toBe(404);
    // A made-up token is just "not valid"
    expect((await call(null, 'GET', `/invites/link/${inv.json.id}.nottherealsecret`)).status).toBe(404);
  });

  it('expired invites cannot be used; sending a new link replaces the old one', async () => {
    const p = phone();
    const inv = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Isha', phone: p, role: 'member', side: 'bride' });
    await store.tx((tx) => tx.update('members', inv.json.id, { inviteExpiresAt: new Date(Date.now() - 1000) }));
    expect((await call(null, 'GET', `/invites/link/${inv.json.inviteToken}`)).json.expired).toBe(true);
    const s = await loginOnly(p, 'Isha');
    expect((await call(s.token, 'GET', '/invites')).json).toEqual([]);
    const late = await call(s.token, 'POST', `/invites/link/${inv.json.inviteToken}/accept`);
    expect(late.status).toBe(410);
    expect(late.json.error.message).toContain('Priya');

    const again = await call(owner, 'POST', `/weddings/${wid}/members/${inv.json.id}/invite-link`);
    expect(again.status).toBe(200);
    expect((await call(s.token, 'POST', `/invites/link/${inv.json.inviteToken}/accept`)).status).toBe(404);
    expect((await call(s.token, 'POST', `/invites/link/${again.json.inviteToken}/accept`)).status).toBe(200);
    // Joined people don't get links
    expect((await call(owner, 'POST', `/weddings/${wid}/members/${inv.json.id}/invite-link`)).status).toBe(409);
  });

  it('declining removes the invite; inviting the same number twice is refused', async () => {
    const p = phone();
    const inv = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Jai', phone: p, role: 'member', side: 'bride' });
    expect((await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Jai', phone: p, role: 'member', side: 'bride' })).json.error.code).toBe('already_invited');
    const s = await loginOnly(p, 'Jai');
    expect((await call(s.token, 'POST', `/invites/${inv.json.id}/decline`)).status).toBe(200);
    expect((await call(s.token, 'GET', '/invites')).json).toEqual([]);
    expect((await call(null, 'GET', `/invites/link/${inv.json.inviteToken}`)).status).toBe(404);
  });

  it('only people who manage the invitee can make a new link; the owner sees when it expires', async () => {
    const p = phone();
    const inv = await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Kabir', phone: p, role: 'member', side: 'bride' });
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/members/${inv.json.id}/invite-link`)).status).toBe(404);
    const people = await call(owner, 'GET', `/weddings/${wid}/members`);
    const k = people.json.find((m: any) => m.id === inv.json.id);
    expect(new Date(k.inviteExpiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });
});

describe('receipts', () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
  const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

  async function upload(token: string, entryId: string, bytes: Uint8Array, name = 'bill.jpg', type = 'image/jpeg', extra: Record<string, string> = {}) {
    const fd = new FormData();
    fd.append('file', new File([bytes as BlobPart], name, { type }));
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const res = await app.request(`/v1/weddings/${wid}/entries/${entryId}/attachments`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: fd });
    return { status: res.status, json: (await res.json()) as any };
  }
  const fetchFile = (url: string) => app.request(url);

  let groomDecor: string;
  beforeAll(async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Phoolwala bill', side: 'groom', finalAmount: 20_000_00 });
    groomDecor = e.json.id;
  });

  it('owner uploads a photo and a PDF; links open the file with safe headers', async () => {
    const r = await upload(owner, groomDecor, JPEG, '../../etc/<bill>.jpg');
    expect(r.status).toBe(201);
    expect(r.json.attachments).toHaveLength(1);
    const a = r.json.attachments[0];
    expect(a).toMatchObject({ mimeType: 'image/jpeg', size: JPEG.length, uploadedByName: 'Priya', canDelete: true });
    expect(a.fileName).toBe('bill.jpg');
    const f = await fetchFile(a.url);
    expect(f.status).toBe(200);
    expect(f.headers.get('content-type')).toBe('image/jpeg');
    expect(f.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await f.arrayBuffer())).toEqual(JPEG);

    const p = await upload(owner, groomDecor, PDF, 'quote.pdf', 'application/pdf');
    expect(p.json.attachments.map((x: any) => x.mimeType)).toEqual(['image/jpeg', 'application/pdf']);
  });

  it('links are signed and expire', async () => {
    const e = await call(owner, 'GET', `/weddings/${wid}/entries/${groomDecor}`);
    const url: string = e.json.attachments[0].url;
    expect((await fetchFile(url.replace(/sig=[^&]+/, 'sig=forged'))).status).toBe(404);
    const id = url.split('/files/')[1]!.split('?')[0]!;
    const { signedPath } = await import('../src/files');
    expect((await fetchFile(`/v1${signedPath(id, Date.now() - 60 * 60 * 1000)}`)).status).toBe(404);
    // A signature for one file doesn't open another
    const other = e.json.attachments[1].id;
    expect((await fetchFile(url.replace(id, other))).status).toBe(404);
  });

  it('only real photos and PDFs are accepted, whatever the name says; 10 MB limit', async () => {
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    const bad = await upload(owner, groomDecor, html, 'bill.jpg', 'image/jpeg');
    expect(bad.status).toBe(415);
    const empty = await upload(owner, groomDecor, new Uint8Array(0));
    expect(empty.status).toBe(422);
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    big.set(JPEG.subarray(0, 4));
    expect((await upload(owner, groomDecor, big)).status).toBe(413);
    expect((await upload(owner, groomDecor, JPEG, 'x.jpg', 'image/jpeg', { paymentId: '00000000-0000-4000-8000-000000000000' })).status).toBe(422);
  });

  it('receipts follow the money: Vikram (no money) neither sees nor adds them', async () => {
    const v = await call(vikram, 'GET', `/weddings/${wid}/entries/${groomDecor}`);
    expect(v.status).toBe(200);
    expect(v.json.attachments).toBeUndefined();
    expect(v.json.canAttach).toBeUndefined();
    expect((await upload(vikram, groomDecor, JPEG)).status).toBe(403);
    const feed = await getPage(vikram, 'GET', `/weddings/${wid}/activity`);
    expect(feed.json.some((a: any) => a.summary.includes('receipt'))).toBe(false);
    const o = await getPage(owner, 'GET', `/weddings/${wid}/activity`);
    expect(o.json.some((a: any) => a.summary.includes('added a receipt'))).toBe(true);
  });

  it('a side admin sees and adds receipts on their side, never on the other side', async () => {
    const g = await call(groomAdmin, 'GET', `/weddings/${wid}/entries/${groomDecor}`);
    expect(g.json.attachments.length).toBe(2);
    expect(g.json.canAttach).toBe(true);
    const bride = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Bride stage', side: 'bride', finalAmount: 10_000_00 });
    const up = await upload(owner, bride.json.id, JPEG);
    expect((await upload(groomAdmin, bride.json.id, JPEG)).status).toBe(404);
    expect((await call(groomAdmin, 'DELETE', `/weddings/${wid}/entries/attachments/${up.json.attachments[0].id}`)).status).toBe(404);
  });

  it('delete: the uploader or a manager; the file is gone afterwards', async () => {
    const mine = await upload(groomAdmin, groomDecor, JPEG, 'advance.jpg');
    const att = mine.json.attachments.find((a: any) => a.fileName === 'advance.jpg');
    expect(att.canDelete).toBe(true);
    // The groom admin manages Decor, so can also remove the owner's receipt…
    const ownersOne = mine.json.attachments.find((a: any) => a.uploadedByName === 'Priya');
    expect(ownersOne.canDelete).toBe(true);
    // …and deletes their own
    const d = await call(groomAdmin, 'DELETE', `/weddings/${wid}/entries/attachments/${att.id}`);
    expect(d.status).toBe(200);
    expect(d.json.attachments.some((a: any) => a.id === att.id)).toBe(false);
    expect((await fetchFile(att.url)).status).toBe(404);
    expect((await call(groomAdmin, 'DELETE', `/weddings/${wid}/entries/attachments/${att.id}`)).status).toBe(404);
  });

  it('a receipt can be tied to one of the entry\'s payments', async () => {
    const pay = await call(owner, 'POST', `/weddings/${wid}/entries/${groomDecor}/payments`, { amount: 1_000_00, paidOn: '2026-12-05', mode: 'upi' });
    const r = await upload(owner, groomDecor, JPEG, 'upi.jpg', 'image/jpeg', { paymentId: pay.json.paymentId });
    expect(r.status).toBe(201);
    expect(r.json.attachments.find((a: any) => a.fileName === 'upi.jpg').paymentId).toBe(pay.json.paymentId);
  });
});

describe('required columns', () => {
  it('a required column must be filled on new entries, and cannot be cleared later', async () => {
    const col = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/columns`, { label: 'Vendor phone', type: 'phone', required: true });
    expect(col.status).toBe(201);
    const missing = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Chaat counter' });
    expect(missing.status).toBe(422);
    expect(missing.json.error.code).toBe('required_missing');
    expect(missing.json.error.message).toContain('Vendor phone');
    expect((await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Chaat counter', data: { vendor_phone: '   ' } })).status).toBe(422);
    const ok = await call(owner, 'POST', `/weddings/${wid}/sections/${catering}/entries`, { title: 'Chaat counter', data: { vendor_phone: '9876543210' } });
    expect(ok.status).toBe(201);
    const clear = await call(owner, 'PATCH', `/weddings/${wid}/entries/${ok.json.id}`, { version: ok.json.version, data: { vendor_phone: null } });
    expect(clear.status).toBe(422);
    // Editing other fields is fine
    expect((await call(owner, 'PATCH', `/weddings/${wid}/entries/${ok.json.id}`, { version: ok.json.version, title: 'Chaat + golgappa' })).status).toBe(200);
  });

  it('entries made before the column became required can still be edited', async () => {
    const old = await call(owner, 'POST', `/weddings/${wid}/sections/${jewellery}/entries`, { title: 'Nath', side: 'bride' });
    const col = await call(owner, 'POST', `/weddings/${wid}/sections/${jewellery}/columns`, { label: 'Karat', type: 'text', required: true });
    expect(col.status).toBe(201);
    expect((await call(owner, 'PATCH', `/weddings/${wid}/entries/${old.json.id}`, { version: old.json.version, notes: 'from Nani' })).status).toBe(200);
  });
});

describe('archive & 30-day trash', () => {
  const DAY = 24 * 3600 * 1000;
  it('deleted entries can be restored by a manager, with their payments', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Gate arch', side: 'groom', finalAmount: 30_000_00 });
    await call(owner, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 1_000_00, paidOn: '2026-12-01', mode: 'cash' });
    expect((await call(owner, 'DELETE', `/weddings/${wid}/entries/${e.json.id}`)).status).toBe(200);
    const t = await call(groomAdmin, 'GET', `/weddings/${wid}/trash`);
    const item = t.json.deletedEntries.find((x: any) => x.id === e.json.id);
    expect(item).toMatchObject({ title: 'Gate arch', deletedByName: 'Priya' });
    // A helper can't see or restore it
    expect((await call(vikram, 'GET', `/weddings/${wid}/trash`)).json.deletedEntries.some((x: any) => x.id === e.json.id)).toBe(false);
    expect((await call(vikram, 'POST', `/weddings/${wid}/trash/entries/${e.json.id}/restore`)).status).toBe(404);
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/trash/entries/${e.json.id}/restore`)).status).toBe(200);
    const back = await call(owner, 'GET', `/weddings/${wid}/entries/${e.json.id}`);
    expect(back.json.paid).toBe(1_000_00);
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/trash/entries/${e.json.id}/restore`)).status).toBe(404);
  });

  it('the other side never sees your deleted entries', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Bride side swing', side: 'bride' });
    await call(owner, 'DELETE', `/weddings/${wid}/entries/${e.json.id}`);
    expect((await call(groomAdmin, 'GET', `/weddings/${wid}/trash`)).json.deletedEntries.some((x: any) => x.id === e.json.id)).toBe(false);
  });

  it('owner sees archived and deleted sections and restores them', async () => {
    const s = await call(owner, 'POST', `/weddings/${wid}/sections`, { name: 'Fireworks', type: 'expense' });
    await call(owner, 'PATCH', `/weddings/${wid}/sections/${s.json.id}`, { archived: true });
    let t = await call(owner, 'GET', `/weddings/${wid}/trash`);
    expect(t.json.archivedSections.find((x: any) => x.id === s.json.id).canRestore).toBe(true);
    await call(owner, 'PATCH', `/weddings/${wid}/sections/${s.json.id}`, { archived: false });
    await call(owner, 'DELETE', `/weddings/${wid}/sections/${s.json.id}`);
    t = await call(owner, 'GET', `/weddings/${wid}/trash`);
    expect(t.json.deletedSections.some((x: any) => x.id === s.json.id)).toBe(true);
    expect((await call(groomAdmin, 'POST', `/weddings/${wid}/trash/sections/${s.json.id}/restore`)).status).toBe(403);
    expect((await call(owner, 'POST', `/weddings/${wid}/trash/sections/${s.json.id}/restore`)).status).toBe(200);
    expect((await call(owner, 'GET', `/weddings/${wid}/sections/${s.json.id}`)).status).toBe(200);
  });

  it('after 30 days things are gone for good, receipts included', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Old lights', side: 'groom' });
    await call(owner, 'DELETE', `/weddings/${wid}/entries/${e.json.id}`);
    await store.tx((tx) => tx.update('entries', e.json.id, { deletedAt: new Date(Date.now() - 31 * DAY) }));
    expect((await call(owner, 'GET', `/weddings/${wid}/trash`)).json.deletedEntries.some((x: any) => x.id === e.json.id)).toBe(false);
    expect((await call(owner, 'POST', `/weddings/${wid}/trash/entries/${e.json.id}/restore`)).status).toBe(404);
    const { purgeExpired } = await import('../src/routes/trash');
    const r = await purgeExpired();
    expect(r.removed).toBeGreaterThan(0);
    expect(store.get('entries', e.json.id)).toBeUndefined();
  });
});

describe('entry history', () => {
  it('shows who changed what, without money for people who cannot see money', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Rangoli', side: 'groom', finalAmount: 5_000_00 });
    const u1 = await call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: e.json.version, title: 'Rangoli at gate', finalAmount: 6_500_00 });
    const u2 = await call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: u1.json.version, finalAmount: 7_000_00 });
    expect(u2.status).toBe(200);
    await call(owner, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 1_000_00, paidOn: '2026-12-02', mode: 'cash' });

    const o = await call(owner, 'GET', `/weddings/${wid}/entries/${e.json.id}/history`);
    expect(o.json.map((x: any) => `${x.entity}:${x.action}`)).toEqual(['payment:create', 'entry:update', 'entry:update', 'entry:create']);
    const first = o.json[2];
    expect(first.actorName).toBe('Priya');
    expect(first.changes).toEqual(
      expect.arrayContaining([
        { field: 'title', label: 'Item / Vendor', from: 'Rangoli', to: 'Rangoli at gate' },
        { field: 'finalAmount', label: 'Final amount', from: '₹5,000', to: '₹6,500' },
      ]),
    );

    const v = await call(vikram, 'GET', `/weddings/${wid}/entries/${e.json.id}/history`);
    // Only the title change and the creation: no amounts, no payment, no money-only edit
    expect(v.json.map((x: any) => `${x.entity}:${x.action}`)).toEqual(['entry:update', 'entry:create']);
    expect(v.json[0].changes).toEqual([{ field: 'title', label: 'Item / Vendor', from: 'Rangoli', to: 'Rangoli at gate' }]);
    expect(JSON.stringify(v.json)).not.toContain('₹');
  });

  it('history of an entry you cannot see is not found', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Bride haldi decor', side: 'bride' });
    expect((await call(groomAdmin, 'GET', `/weddings/${wid}/entries/${e.json.id}/history`)).status).toBe(404);
  });
});


describe('paging', () => {
  it('long lists come in pages that never skip or repeat, and respect visibility', async () => {
    const sec = await call(owner, 'POST', `/weddings/${wid}/sections`, { name: 'Return gifts', type: 'expense' });
    const sid = sec.json.id;
    for (let i = 0; i < 7; i++) await call(owner, 'POST', `/weddings/${wid}/sections/${sid}/entries`, { title: `Gift ${i}`, side: i % 2 ? 'groom' : 'bride' });
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r: any = await call(owner, 'GET', `/weddings/${wid}/sections/${sid}/entries?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...r.json.items.map((e: any) => e.title));
      cursor = r.json.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(new Set(seen).size).toBe(7);
    expect(seen[0]).toBe('Gift 6');

    // Filters and side lock apply before paging: pages are full of what you may see
    await call(owner, 'PUT', `/weddings/${wid}/members/${(await call(owner, 'GET', `/weddings/${wid}/members`)).json.find((m: any) => m.name === 'Mr Sharma').id}/grants`, { grants: [{ sectionId: sid, level: 'read', scope: 'all' }] });
    const g = await call(groomAdmin, 'GET', `/weddings/${wid}/sections/${sid}/entries?limit=2`);
    expect(g.json.items.length).toBe(2);
    expect(g.json.items.every((e: any) => e.side === 'groom')).toBe(true);
    const g2 = await call(groomAdmin, 'GET', `/weddings/${wid}/sections/${sid}/entries?limit=2&cursor=${g.json.nextCursor}`);
    expect(g2.json.items.length).toBe(1);
    expect(g2.json.nextCursor).toBeNull();

    expect((await call(owner, 'GET', `/weddings/${wid}/sections/${sid}/entries?cursor=garbage!`)).status).toBe(400);
    expect((await call(owner, 'GET', `/weddings/${wid}/activity?limit=0`)).status).toBe(400);
    const feed = await call(owner, 'GET', `/weddings/${wid}/activity?limit=5`);
    expect(feed.json.items.length).toBe(5);
    expect(feed.json.nextCursor).toBeTruthy();
  });
});

describe('push notifications', () => {
  let sender: import('../src/push').MemoryPushSender;
  let push: typeof import('../src/push');
  const tok = (name: string) => `ExponentPushToken[${name}-device-0001]`;
  const sentTo = (name: string) => sender.sent.filter((m) => m.to === tok(name));

  beforeAll(async () => {
    push = await import('../src/push');
    sender = new push.MemoryPushSender();
    push.setPushSender(sender);
    for (const [t, name] of [[owner, 'priya'], [groomAdmin, 'sharma'], [vikram, 'vikram']] as const) {
      expect((await call(t, 'POST', '/auth/push-token', { token: tok(name), platform: 'android' })).status).toBe(200);
    }
  });

  it('rejects things that are not Expo push tokens', async () => {
    expect((await call(owner, 'POST', '/auth/push-token', { token: 'https://evil.example', platform: 'android' })).status).toBe(422);
  });

  it('assigning someone notifies them, but never about something they cannot see', async () => {
    const people = (await call(owner, 'GET', `/weddings/${wid}/members`)).json;
    const vik = people.find((m: any) => m.name === 'Vikram');
    sender.sent = [];
    const t = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Pick up marigolds', side: 'groom', assigneeIds: [vik.id] });
    await push.flushPush();
    expect(sentTo('vikram').map((m) => [m.title, m.body])).toEqual([['Priya assigned you', 'Pick up marigolds']]);
    expect(sentTo('vikram')[0]!.data).toEqual({ weddingId: wid, entryId: t.json.id });
    expect(sentTo('priya')).toEqual([]);

    // A bride-side entry is invisible to groom-side Vikram, so no notification either
    sender.sent = [];
    await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Secret bride-side surprise', side: 'bride', assigneeIds: [vik.id] });
    await push.flushPush();
    expect(sentTo('vikram')).toEqual([]);

    // Re-saving with the same assignees doesn't notify again
    sender.sent = [];
    await call(owner, 'PATCH', `/weddings/${wid}/entries/${t.json.id}`, { version: t.json.version, assigneeIds: [vik.id], title: 'Pick up 20kg marigolds' });
    await push.flushPush();
    expect(sender.sent).toEqual([]);
  });

  it('payments waiting for approval reach approvers who can see them, with the amount; the payer hears the decision', async () => {
    const helperPhone = phone();
    await call(owner, 'POST', `/weddings/${wid}/members`, { name: 'Leela', phone: helperPhone, role: 'member', side: 'groom', grants: [{ sectionId: decor, level: 'write', scope: 'side' }] });
    const leela = await login(helperPhone, 'Leela');
    await call(leela, 'POST', '/auth/push-token', { token: tok('leela'), platform: 'android' });
    const e = await call(leela, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Tent advance', side: 'groom', finalAmount: 2_00_000_00 });
    sender.sent = [];
    const p = await call(leela, 'POST', `/weddings/${wid}/entries/${e.json.id}/payments`, { amount: 50_000_00, paidOn: '2026-12-03', mode: 'bank' });
    expect(p.json.pending).toBe(true);
    await push.flushPush();
    expect(sentTo('priya').map((m) => m.body)).toEqual(['Leela recorded ₹50,000 on Tent advance']);
    expect(sentTo('sharma').length).toBe(1); // groom side admin managing Decor
    expect(sentTo('vikram')).toEqual([]); // helper, and no money
    expect(sentTo('leela')).toEqual([]);

    sender.sent = [];
    await call(groomAdmin, 'POST', `/weddings/${wid}/entries/payments/${p.json.paymentId}/approve`);
    await push.flushPush();
    expect(sentTo('leela').map((m) => [m.title, m.body])).toEqual([['Payment approved', 'Mr Sharma approved your payment on Tent advance']]);
  });

  it('"due tomorrow" goes out once per person per day', async () => {
    const people = (await call(owner, 'GET', `/weddings/${wid}/members`)).json;
    const vik = people.find((m: any) => m.name === 'Vikram');
    const tasks = (await call(owner, 'GET', `/weddings/${wid}/sections`)).json.find((s: any) => s.key === 'tasks').id;
    const day = push.tomorrowIST();
    await call(owner, 'POST', `/weddings/${wid}/sections/${tasks}/entries`, { title: 'Book dhol', side: 'groom', dueDate: day, assigneeIds: [vik.id] });
    await push.flushPush();
    sender.sent = [];
    const r1 = await push.sendDueTomorrow();
    expect(sentTo('vikram').map((m) => [m.title, m.body])).toContainEqual(['Due tomorrow', 'Book dhol']);
    expect(r1.sent).toBeGreaterThan(0);
    const r2 = await push.sendDueTomorrow();
    expect(r2.sent).toBe(0);
  });

  it('logging out stops notifications to that phone; dead tokens are dropped', async () => {
    const s = await loginOnly(phone(), 'Mohan');
    await call(s.token, 'POST', '/auth/push-token', { token: tok('mohan'), platform: 'android' });
    expect(store.find('push_tokens', (t) => t.token === tok('mohan')).length).toBe(1);
    await call(s.token, 'POST', '/auth/logout');
    expect(store.find('push_tokens', (t) => t.token === tok('mohan')).length).toBe(0);

    // Expo says Vikram's app was uninstalled
    push.setPushSender({ send: async (ms) => ms.map((m) => ({ token: m.to, ok: false, unregistered: m.to === tok('vikram') })) });
    const vik = (await call(owner, 'GET', `/weddings/${wid}/members`)).json.find((m: any) => m.name === 'Vikram');
    await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Garlands', side: 'groom', assigneeIds: [vik.id] });
    await push.flushPush();
    expect(store.find('push_tokens', (t) => t.token === tok('vikram')).length).toBe(0);
    push.setPushSender(sender);
  });
});


describe('offline retries (Idempotency-Key) and phone-made ids', () => {
  const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
  it('browsers may send the Idempotency-Key header (CORS)', async () => {
    const res = await app.request('/v1/weddings/x/sections/y/entries', {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:8081', 'access-control-request-method': 'POST', 'access-control-request-headers': 'idempotency-key,content-type' },
    });
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('idempotency-key');
  });
  it('the same create sent twice makes one entry; a payment sent twice counts once', async () => {
    const id = randomUUID();
    const key = { 'idempotency-key': `k-${randomUUID()}` };
    const a = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { id, title: 'Offline: flower car', side: 'groom', finalAmount: 8_000_00 }, key);
    const b = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { id, title: 'Offline: flower car', side: 'groom', finalAmount: 8_000_00 }, key);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.json.id).toBe(id);
    expect(b.json.id).toBe(id);
    expect(store.find('entries', (e) => e.title === 'Offline: flower car').length).toBe(1);

    const pk = { 'idempotency-key': `p-${randomUUID()}` };
    const pay = { amount: 2_000_00, paidOn: '2026-12-06', mode: 'cash' };
    await call(owner, 'POST', `/weddings/${wid}/entries/${id}/payments`, pay, pk);
    const again = await call(owner, 'POST', `/weddings/${wid}/entries/${id}/payments`, pay, pk);
    expect(again.status).toBe(201);
    expect((await call(owner, 'GET', `/weddings/${wid}/entries/${id}`)).json.paid).toBe(2_000_00);
  });

  it('an offline edit that lost the race stays a conflict on every retry (never auto-merged)', async () => {
    const e = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Lights', side: 'groom', finalAmount: 1_000_00 });
    await call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: e.json.version, finalAmount: 2_000_00 });
    const key = { 'idempotency-key': `e-${randomUUID()}` };
    const stale = await call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: e.json.version, finalAmount: 9_000_00 }, key);
    expect(stale.status).toBe(409);
    expect((await call(owner, 'PATCH', `/weddings/${wid}/entries/${e.json.id}`, { version: e.json.version, finalAmount: 9_000_00 }, key)).status).toBe(409);
    expect((await call(owner, 'GET', `/weddings/${wid}/entries/${e.json.id}`)).json.finalAmount).toBe(2_000_00);
  });

  it('keys belong to one person, must look like keys, and ids cannot be reused', async () => {
    const key = { 'idempotency-key': `shared-${randomUUID()}` };
    const a = await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Mine', side: 'groom' }, key);
    const b = await call(groomAdmin, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'Theirs', side: 'groom' }, key);
    expect(a.json.id).not.toBe(b.json.id);
    expect((await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { title: 'X' }, { 'idempotency-key': 'bad key!' })).status).toBe(400);
    expect((await call(owner, 'POST', `/weddings/${wid}/sections/${decor}/entries`, { id: a.json.id, title: 'Dup', side: 'groom' })).status).toBe(409);
  });
});
