import { serve } from '@hono/node-server';
import { app } from './app';
import { store, storeKind } from './store';

const port = Number(process.env.PORT ?? 8787);

// Load the spreadsheet before taking requests, so a bad key or sheet id fails fast
await store.ready();
console.log(storeKind === 'google' ? '✓ Loaded data from Google Sheets' : '⚠ Using in-memory storage');
serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`✓ Shaadi Ledger API on http://localhost:${port}`);
});
