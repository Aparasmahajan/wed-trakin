/**
 * The small part of the Google Sheets API the store needs, with two implementations:
 *  - GoogleSheetsApi: the real thing (service account)
 *  - MemorySheetsApi: an in-process spreadsheet for tests and local dev without Google
 */
import { auth as gauth, sheets as gsheets, type sheets_v4 } from '@googleapis/sheets';

export type Cell = string | number | boolean;

export interface SheetInfo {
  title: string;
  sheetId: number;
  rowCount: number;
  columnCount: number;
}

export interface SheetsApi {
  /** Tabs in the spreadsheet. */
  listSheets(): Promise<SheetInfo[]>;
  addSheets(specs: Array<{ title: string; rowCount: number; columnCount: number }>): Promise<void>;
  /** Grow tabs (rows or columns) so writes fit. */
  expand(reqs: Array<{ sheetId: number; dimension: 'ROWS' | 'COLUMNS'; length: number }>): Promise<void>;
  /** Whole-tab reads; returns each tab's rows (trailing empty cells may be missing). */
  readTabs(titles: string[]): Promise<Cell[][][]>;
  /** Writes rows at fixed positions; `values` are written raw (never parsed as formulas). */
  writeRows(data: Array<{ title: string; row: number; values: Cell[] }>): Promise<void>;
}

/** Column number (1-based) → letters: 1 → A, 27 → AA. */
export function colLetter(n: number): string {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const quote = (title: string) => `'${title.replace(/'/g, "''")}'`;

// ── Google ──────────────────────────────────────────────────────────────────
export class GoogleSheetsApi implements SheetsApi {
  private api: sheets_v4.Sheets;

  constructor(
    private spreadsheetId: string,
    credentials: { keyFile?: string; json?: string },
  ) {
    const auth = new gauth.GoogleAuth({
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      ...(credentials.json ? { credentials: JSON.parse(credentials.json) } : { keyFile: credentials.keyFile }),
    });
    this.api = gsheets({ version: 'v4', auth });
  }

  async listSheets(): Promise<SheetInfo[]> {
    const res = await this.api.spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties)' });
    return (res.data.sheets ?? []).map((s) => ({
      title: s.properties!.title!,
      sheetId: s.properties!.sheetId!,
      rowCount: s.properties!.gridProperties?.rowCount ?? 0,
      columnCount: s.properties!.gridProperties?.columnCount ?? 0,
    }));
  }

  async addSheets(specs: Array<{ title: string; rowCount: number; columnCount: number }>) {
    if (!specs.length) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: specs.map((s) => ({
          addSheet: { properties: { title: s.title, gridProperties: { rowCount: s.rowCount, columnCount: s.columnCount, frozenRowCount: 1 } } },
        })),
      },
    });
  }

  async expand(reqs: Array<{ sheetId: number; dimension: 'ROWS' | 'COLUMNS'; length: number }>) {
    if (!reqs.length) return;
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { requests: reqs.map((r) => ({ appendDimension: r })) },
    });
  }

  async readTabs(titles: string[]): Promise<Cell[][][]> {
    const res = await this.api.spreadsheets.values.batchGet({
      spreadsheetId: this.spreadsheetId,
      ranges: titles.map(quote),
      valueRenderOption: 'UNFORMATTED_VALUE',
      majorDimension: 'ROWS',
    });
    return (res.data.valueRanges ?? []).map((r) => (r.values ?? []) as Cell[][]);
  }

  async writeRows(data: Array<{ title: string; row: number; values: Cell[] }>) {
    if (!data.length) return;
    await this.api.spreadsheets.values.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        // RAW: user text like "=IMPORTXML(...)" is stored as text, never run as a formula
        valueInputOption: 'RAW',
        data: data.map((d) => ({ range: `${quote(d.title)}!A${d.row}:${colLetter(d.values.length)}${d.row}`, values: [d.values] })),
      },
    });
  }
}

// ── In memory ───────────────────────────────────────────────────────────────
/**
 * Behaves like a spreadsheet, grid limits included, so the store's sheet logic
 * is exercised in tests. Counts calls so tests can check batching.
 */
export class MemorySheetsApi implements SheetsApi {
  tabs = new Map<string, { sheetId: number; rowCount: number; columnCount: number; cells: Cell[][] }>();
  calls = { read: 0, write: 0, structure: 0 };
  /** Set to make the next N write calls fail (to test failure handling). */
  failNextWrites = 0;
  private nextId = 1;

  async listSheets(): Promise<SheetInfo[]> {
    this.calls.read++;
    return [...this.tabs.entries()].map(([title, t]) => ({ title, sheetId: t.sheetId, rowCount: t.rowCount, columnCount: t.columnCount }));
  }

  async addSheets(specs: Array<{ title: string; rowCount: number; columnCount: number }>) {
    this.calls.structure++;
    for (const s of specs) {
      if (this.tabs.has(s.title)) throw new Error(`Sheet ${s.title} already exists`);
      this.tabs.set(s.title, { sheetId: this.nextId++, rowCount: s.rowCount, columnCount: s.columnCount, cells: [] });
    }
  }

  async expand(reqs: Array<{ sheetId: number; dimension: 'ROWS' | 'COLUMNS'; length: number }>) {
    this.calls.structure++;
    for (const r of reqs) {
      const t = [...this.tabs.values()].find((x) => x.sheetId === r.sheetId);
      if (!t) throw new Error('No such sheet');
      if (r.dimension === 'ROWS') t.rowCount += r.length;
      else t.columnCount += r.length;
    }
  }

  async readTabs(titles: string[]): Promise<Cell[][][]> {
    this.calls.read++;
    return titles.map((title) => {
      const t = this.tabs.get(title);
      if (!t) throw new Error(`Unable to parse range: ${title}`);
      // Like the real API: drop trailing empty rows and trailing empty cells
      const rows = t.cells.map((r) => {
        const out = [...(r ?? [])].map((c) => (c === undefined ? '' : c));
        while (out.length && out[out.length - 1] === '') out.pop();
        return out;
      });
      while (rows.length && !rows[rows.length - 1]!.length) rows.pop();
      return structuredClone(rows);
    });
  }

  async writeRows(data: Array<{ title: string; row: number; values: Cell[] }>) {
    this.calls.write++;
    if (this.failNextWrites > 0) {
      this.failNextWrites--;
      throw Object.assign(new Error('Simulated Google error'), { code: 500 });
    }
    for (const d of data) {
      const t = this.tabs.get(d.title);
      if (!t) throw new Error(`Unable to parse range: ${d.title}`);
      if (d.row > t.rowCount || d.values.length > t.columnCount) throw new Error(`Range exceeds grid limits of ${d.title}`);
    }
    for (const d of data) {
      const t = this.tabs.get(d.title)!;
      while (t.cells.length < d.row) t.cells.push([]);
      t.cells[d.row - 1] = [...d.values];
    }
  }
}
