/**
 * Google Sheets–backed store.
 *
 * The spreadsheet is the durable copy; the API keeps the whole thing in memory.
 *
 *  - Reads come from memory (no Google calls, so Google's read limit doesn't matter).
 *  - Writes run in `tx()`, one at a time behind a lock — this is where concurrency is
 *    handled: two requests can never interleave a read-check-write, and version checks
 *    inside a tx see the latest data. A tx that throws is rolled back in memory.
 *  - Committed rows are written to Google in batches ("group commit"): every tx that
 *    commits while a write is in flight goes out in the next single call, at most one
 *    call per `minWriteIntervalMs`. Google allows about 60 writes/min per account, so
 *    this keeps us under it however busy the wedding is. `tx()` resolves only once its
 *    rows are saved in the sheet.
 *  - If a Google write fails (after retries), every waiting tx is rejected and the store
 *    reloads from the sheet, so memory never drifts from what is saved.
 *
 * Only ONE API process may use a spreadsheet at a time: the lock lives in this process.
 * Rows are never physically deleted (that would shift row numbers); a deleted row is
 * blanked and skipped on load.
 */
import { randomBytes } from 'node:crypto';
import { colLetter, type Cell, type SheetInfo, type SheetsApi } from './sheets';
import { DEFAULTS, TABLES, type CellType, type TableName, type Tables } from './tables';

const MAX_CELL = 49_000; // Google's limit is 50,000 characters per cell
const GROW_ROWS = 1000;

export class StoreError extends Error {
  constructor(
    public code: 'store_unavailable' | 'cell_too_large',
    message: string,
  ) {
    super(message);
  }
}

type AnyRow = { id: string } & Record<string, unknown>;
export type Insert<T extends TableName> = Partial<Tables[T]> & Omit<Tables[T], keyof ReturnType<(typeof DEFAULTS)[T]> | 'id'>;

interface TabState {
  info: SheetInfo;
  /** header name → 0-based column index */
  colIndex: Map<string, number>;
  width: number;
  rows: Map<string, Readonly<AnyRow>>;
  rowNum: Map<string, number>;
  nextRow: number;
}

// ── cell (de)serialisation ──────────────────────────────────────────────────
function toCell(type: CellType, v: unknown): Cell {
  if (v === null || v === undefined) return '';
  switch (type) {
    case 'str':
      return String(v);
    case 'num':
      return v as number;
    case 'bool':
      return !!v;
    case 'ts':
      return (v as Date).toISOString();
    case 'json':
      return JSON.stringify(v);
  }
}

function fromCell(type: CellType, c: Cell | undefined): unknown {
  if (c === undefined || c === '') return null;
  switch (type) {
    case 'str':
      return String(c);
    case 'num':
      return typeof c === 'number' ? c : Number(c);
    case 'bool':
      return c === true || String(c).toUpperCase() === 'TRUE';
    case 'ts':
      return new Date(String(c));
    case 'json':
      return JSON.parse(String(c));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retryable = (e: unknown) => {
  const code = Number((e as { code?: unknown; status?: unknown })?.code ?? (e as { status?: unknown })?.status);
  return code === 429 || code >= 500 || !Number.isFinite(code);
};

async function withRetry<R>(fn: () => Promise<R>, tries: number, baseMs: number): Promise<R> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= tries || !retryable(e)) throw e;
      await sleep(baseMs * 2 ** (i - 1));
    }
  }
}

/** Simple FIFO async lock. */
class Mutex {
  private tail: Promise<void> = Promise.resolve();
  acquire(): Promise<() => void> {
    let release!: () => void;
    const next = new Promise<void>((r) => (release = r));
    const ready = this.tail.then(() => release);
    this.tail = this.tail.then(() => next);
    return ready;
  }
}

// ── transaction ─────────────────────────────────────────────────────────────
let lastMs = 0;
let seq = 0;
/**
 * Time-ordered UUID (v7): sorting by id is sorting by creation time, even for rows
 * made in the same millisecond (a 12-bit counter keeps them in order).
 */
export function uuidv7(now = Date.now()): string {
  if (now <= lastMs) {
    seq++;
    if (seq > 0xfff) {
      lastMs++;
      seq = 0;
    }
  } else {
    lastMs = now;
    seq = 0;
  }
  const b = randomBytes(16);
  const ms = lastMs;
  b[0] = Math.floor(ms / 2 ** 40) & 0xff;
  b[1] = Math.floor(ms / 2 ** 32) & 0xff;
  b[2] = (ms >>> 24) & 0xff;
  b[3] = (ms >>> 16) & 0xff;
  b[4] = (ms >>> 8) & 0xff;
  b[5] = ms & 0xff;
  b[6] = 0x70 | ((seq >>> 8) & 0x0f);
  b[7] = seq & 0xff;
  b[8] = 0x80 | (b[8]! & 0x3f);
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export class Tx {
  /** undo log, newest last */
  private undo: Array<() => void> = [];
  /** rows touched by this tx: table → ids */
  readonly touched = new Map<TableName, Set<string>>();

  constructor(private store: Store) {}

  private touch(t: TableName, id: string) {
    if (!this.touched.has(t)) this.touched.set(t, new Set());
    this.touched.get(t)!.add(id);
  }

  insert<T extends TableName>(t: T, values: Insert<T>): Tables[T] {
    const tab = this.store.tab(t);
    const row = Object.freeze({ ...DEFAULTS[t](), ...values, id: (values as { id?: string }).id ?? uuidv7() }) as unknown as AnyRow;
    if (tab.rows.has(row.id)) throw new Error(`Duplicate id in ${t}`);
    const num = tab.nextRow++;
    tab.rows.set(row.id, row);
    tab.rowNum.set(row.id, num);
    this.undo.push(() => {
      tab.rows.delete(row.id);
      tab.rowNum.delete(row.id);
      tab.nextRow--;
    });
    this.touch(t, row.id);
    return row as unknown as Tables[T];
  }

  update<T extends TableName>(t: T, id: string, patch: Partial<Tables[T]>): Tables[T] {
    const tab = this.store.tab(t);
    const prev = tab.rows.get(id);
    if (!prev) throw new Error(`No ${t} row ${id}`);
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const next = Object.freeze({ ...prev, ...clean, id }) as AnyRow;
    tab.rows.set(id, next);
    this.undo.push(() => tab.rows.set(id, prev));
    this.touch(t, id);
    return next as unknown as Tables[T];
  }

  /** Blanks the row in the sheet; it disappears from reads at once. */
  remove<T extends TableName>(t: T, id: string) {
    const tab = this.store.tab(t);
    const prev = tab.rows.get(id);
    if (!prev) return;
    tab.rows.delete(id);
    this.undo.push(() => tab.rows.set(id, prev));
    this.touch(t, id);
  }

  rollback() {
    while (this.undo.length) this.undo.pop()!();
    this.touched.clear();
  }
}

// ── store ───────────────────────────────────────────────────────────────────
export interface StoreOptions {
  /** Minimum gap between Google write calls. ~1.1 s keeps under 60 writes/min. */
  minWriteIntervalMs?: number;
  retries?: number;
  retryBaseMs?: number;
  log?: (msg: string) => void;
}

export class Store {
  private tabs = new Map<TableName, TabState>();
  private lock = new Mutex();
  private loading: Promise<void> | null = null;
  private loaded = false;
  private pending = new Map<string, { title: string; row: number; values: Cell[] }>();
  private waiters: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  private flushing = false;
  /** set when a save failed; cleared once memory is rebuilt from the sheet */
  private broken = false;
  private lastWriteAt = 0;
  private opts: Required<StoreOptions>;

  constructor(
    private api: SheetsApi,
    opts: StoreOptions = {},
  ) {
    this.opts = { minWriteIntervalMs: 1100, retries: 4, retryBaseMs: 500, log: (m) => console.log(m), ...opts };
  }

  /** Loads the spreadsheet once (creating missing tabs/columns). Safe to call many times. */
  ready(): Promise<void> {
    if (this.loaded) return Promise.resolve();
    this.loading ??= this.load().catch((e) => {
      this.loading = null;
      throw e;
    });
    return this.loading;
  }

  tab(t: TableName): TabState {
    const s = this.tabs.get(t);
    if (!s) throw new StoreError('store_unavailable', 'Data is still loading, please try again');
    return s;
  }

  // ── reads (from memory) ───────────────────────────────────────────────────
  all<T extends TableName>(t: T): Tables[T][] {
    return [...this.tab(t).rows.values()] as unknown as Tables[T][];
  }
  find<T extends TableName>(t: T, pred: (r: Tables[T]) => boolean): Tables[T][] {
    const out: Tables[T][] = [];
    for (const r of this.tab(t).rows.values()) if (pred(r as unknown as Tables[T])) out.push(r as unknown as Tables[T]);
    return out;
  }
  findOne<T extends TableName>(t: T, pred: (r: Tables[T]) => boolean): Tables[T] | undefined {
    for (const r of this.tab(t).rows.values()) if (pred(r as unknown as Tables[T])) return r as unknown as Tables[T];
    return undefined;
  }
  get<T extends TableName>(t: T, id: string): Tables[T] | undefined {
    return this.tab(t).rows.get(id) as unknown as Tables[T] | undefined;
  }

  // ── writes ────────────────────────────────────────────────────────────────
  /**
   * Runs `fn` alone (no other tx in between), then waits until its rows are saved
   * in the sheet. If `fn` throws, its changes are undone and nothing is saved.
   */
  async tx<R>(fn: (tx: Tx) => R | Promise<R>): Promise<R> {
    await this.ready();
    const release = await this.lock.acquire();
    let result: R;
    let saved: Promise<void>;
    try {
      const tx = new Tx(this);
      try {
        if (this.broken) throw new StoreError('store_unavailable', "Couldn't save just now — please try again");
        result = await fn(tx);
        // A save failed while this ran: memory may hold unsaved rows, so don't build on them
        if (this.broken) throw new StoreError('store_unavailable', "Couldn't save just now — please try again");
        saved = this.commit(tx);
      } catch (e) {
        tx.rollback();
        throw e;
      }
    } finally {
      release();
    }
    await saved;
    return result;
  }

  /** Serialises the touched rows now (so later changes can't leak in) and queues them. */
  private commit(tx: Tx): Promise<void> {
    const out: Array<[string, { title: string; row: number; values: Cell[] }]> = [];
    for (const [t, ids] of tx.touched) {
      const tab = this.tab(t);
      for (const id of ids) {
        const row = tab.rows.get(id);
        const values = row ? this.rowCells(t, row) : new Array<Cell>(tab.width).fill('');
        out.push([`${t}:${id}`, { title: t, row: tab.rowNum.get(id)!, values }]);
      }
    }
    if (!out.length) return Promise.resolve();
    for (const [k, v] of out) this.pending.set(k, v);
    return new Promise<void>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.kick();
    });
  }

  private rowCells(t: TableName, row: Readonly<AnyRow>): Cell[] {
    const tab = this.tab(t);
    const cells = new Array<Cell>(tab.width).fill('');
    for (const [name, type] of Object.entries(TABLES[t]) as Array<[string, CellType]>) {
      const cell = toCell(type, row[name]);
      if (typeof cell === 'string' && cell.length > MAX_CELL) {
        throw new StoreError('cell_too_large', `That is too much text to save (${name})`);
      }
      cells[tab.colIndex.get(name)!] = cell;
    }
    return cells;
  }

  private kick() {
    if (this.flushing) return;
    this.flushing = true;
    void this.flushLoop();
  }

  private async flushLoop() {
    while (this.pending.size) {
      const wait = this.lastWriteAt + this.opts.minWriteIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      const batch = [...this.pending.values()];
      const waiters = this.waiters;
      this.pending = new Map();
      this.waiters = [];
      try {
        await this.writeBatch(batch);
        for (const w of waiters) w.resolve();
      } catch (e) {
        this.opts.log(`[store] saving to Google Sheets failed, reloading: ${(e as Error).message}`);
        const err = new StoreError('store_unavailable', "Couldn't save just now — please try again");
        this.broken = true;
        // Everything not yet saved is dropped; memory is rebuilt from the sheet
        const all = [...waiters, ...this.waiters];
        this.waiters = [];
        this.pending = new Map();
        for (const w of all) w.reject(err);
        await this.reload().catch((re) => this.opts.log(`[store] reload failed: ${(re as Error).message}`));
      }
      this.lastWriteAt = Date.now();
    }
    this.flushing = false;
  }

  private async writeBatch(batch: Array<{ title: string; row: number; values: Cell[] }>) {
    // Grow tabs that are too short first
    const grow: Array<{ sheetId: number; dimension: 'ROWS'; length: number }> = [];
    for (const tab of this.tabs.values()) {
      const maxRow = Math.max(0, ...batch.filter((b) => b.title === tab.info.title).map((b) => b.row));
      if (maxRow > tab.info.rowCount) grow.push({ sheetId: tab.info.sheetId, dimension: 'ROWS', length: maxRow - tab.info.rowCount + GROW_ROWS });
    }
    if (grow.length) {
      await withRetry(() => this.api.expand(grow), this.opts.retries, this.opts.retryBaseMs);
      for (const g of grow) {
        const tab = [...this.tabs.values()].find((x) => x.info.sheetId === g.sheetId)!;
        tab.info = { ...tab.info, rowCount: tab.info.rowCount + g.length };
      }
    }
    await withRetry(() => this.api.writeRows(batch), this.opts.retries, this.opts.retryBaseMs);
  }

  /** Throws away memory and reads the sheet again (waits for running txs). */
  async reload() {
    const release = await this.lock.acquire();
    try {
      await this.load();
    } finally {
      release();
    }
  }

  private async load() {
    const names = Object.keys(TABLES) as TableName[];
    let sheets = await withRetry(() => this.api.listSheets(), this.opts.retries, this.opts.retryBaseMs);
    const missing = names.filter((n) => !sheets.some((s) => s.title === n));
    if (missing.length) {
      await withRetry(
        () => this.api.addSheets(missing.map((n) => ({ title: n, rowCount: GROW_ROWS, columnCount: Object.keys(TABLES[n]).length }))),
        this.opts.retries,
        this.opts.retryBaseMs,
      );
      sheets = await withRetry(() => this.api.listSheets(), this.opts.retries, this.opts.retryBaseMs);
    }

    const data = await withRetry(() => this.api.readTabs(names), this.opts.retries, this.opts.retryBaseMs);
    const headerWrites: Array<{ title: string; row: number; values: Cell[] }> = [];
    const widen: Array<{ sheetId: number; dimension: 'COLUMNS'; length: number }> = [];
    const tabs = new Map<TableName, TabState>();

    names.forEach((name, i) => {
      const info = sheets.find((s) => s.title === name)!;
      const raw = data[i] ?? [];
      const header = (raw[0] ?? []).map((h) => String(h).trim());
      // Add any columns the sheet doesn't have yet, at the end
      const want = Object.keys(TABLES[name]);
      const added = want.filter((c) => !header.includes(c));
      const fullHeader = [...header, ...added];
      if (added.length) {
        headerWrites.push({ title: name, row: 1, values: fullHeader });
        if (fullHeader.length > info.columnCount) widen.push({ sheetId: info.sheetId, dimension: 'COLUMNS', length: fullHeader.length - info.columnCount });
      }
      const colIndex = new Map(fullHeader.map((h, idx) => [h, idx] as const));
      const spec = TABLES[name] as Record<string, CellType>;
      const rows = new Map<string, Readonly<AnyRow>>();
      const rowNum = new Map<string, number>();
      raw.slice(1).forEach((cells, r) => {
        const idCell = cells[colIndex.get('id')!];
        if (idCell === undefined || idCell === '') return; // blank = deleted
        const row: Record<string, unknown> = {};
        for (const [col, type] of Object.entries(spec)) row[col] = fromCell(type, cells[colIndex.get(col)!]);
        rows.set(String(idCell), Object.freeze(row as AnyRow));
        rowNum.set(String(idCell), r + 2);
      });
      tabs.set(name, {
        info: widen.some((w) => w.sheetId === info.sheetId) ? { ...info, columnCount: fullHeader.length } : info,
        colIndex,
        width: fullHeader.length,
        rows,
        rowNum,
        nextRow: Math.max(2, raw.length + 1),
      });
    });

    if (widen.length) await withRetry(() => this.api.expand(widen), this.opts.retries, this.opts.retryBaseMs);
    if (headerWrites.length) await withRetry(() => this.api.writeRows(headerWrites), this.opts.retries, this.opts.retryBaseMs);
    this.tabs = tabs;
    this.loaded = true;
    this.broken = false;
  }
}
