import { serve } from '@hono/node-server';
import { app } from './app';
import { store, storeKind } from './store';
import { purgeExpired } from './routes/trash';

const port = Number(process.env.PORT ?? 8787);

// Load the spreadsheet before taking requests, so a bad key or sheet id fails fast
await store.ready();
console.log(storeKind === 'google' ? '✓ Loaded data from Google Sheets' : '⚠ Using in-memory storage');
serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`✓ Shaadi Ledger API on http://localhost:${port}`);
});

// Empty the 30-day trash at start and every 6 hours
const HOURS_6 = 6 * 60 * 60 * 1000;
const purge = () =>
  purgeExpired()
    .then((r) => r.removed && console.log(`🗑  Removed ${r.removed} items deleted more than 30 days ago`))
    .catch((e) => console.error('Trash purge failed', e));
void purge();
setInterval(purge, HOURS_6).unref();
