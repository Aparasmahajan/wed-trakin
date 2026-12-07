import { GoogleSheetsApi, MemorySheetsApi, type SheetsApi } from './sheets';
import { Store } from './store';

export { Store, StoreError, Tx, type Insert } from './store';
export * from './tables';
export { MemorySheetsApi, GoogleSheetsApi, type SheetsApi } from './sheets';

/**
 * GOOGLE_SHEETS_SPREADSHEET_ID set → Google Sheets (service account from
 * GOOGLE_SERVICE_ACCOUNT_JSON or the key file in GOOGLE_APPLICATION_CREDENTIALS).
 * Not set → an in-memory sheet (tests / local dev; data is lost on restart).
 */
function createStore(): { store: Store; api: SheetsApi; kind: 'google' | 'memory' } {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  if (id) {
    const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!json && !keyFile) throw new Error('Set GOOGLE_APPLICATION_CREDENTIALS (key file path) or GOOGLE_SERVICE_ACCOUNT_JSON');
    const api = new GoogleSheetsApi(id, { json, keyFile });
    const interval = Number(process.env.SHEETS_MIN_WRITE_INTERVAL_MS ?? 1100);
    return { store: new Store(api, { minWriteIntervalMs: interval }), api, kind: 'google' };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('GOOGLE_SHEETS_SPREADSHEET_ID is required in production');
  if (process.env.NODE_ENV !== 'test') console.warn('⚠ GOOGLE_SHEETS_SPREADSHEET_ID not set — keeping data in memory only (lost on restart)');
  const api = new MemorySheetsApi();
  return { store: new Store(api, { minWriteIntervalMs: 0, retryBaseMs: 1, log: () => {} }), api, kind: 'memory' };
}

export const { store, api: sheetsApi, kind: storeKind } = createStore();
