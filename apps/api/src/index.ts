import { serve } from '@hono/node-server';
import { app } from './app';
import { store, storeKind } from './store';
import { purgeExpired } from './routes/trash';
import { sendDueTomorrow } from './push';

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

// "Due tomorrow" reminders: checked every 30 minutes between 9 am and 9 pm India time.
// Each reminder is recorded, so repeated checks (or restarts) never send it twice.
const remind = () => {
  const hourIST = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
  if (hourIST < 9 || hourIST >= 21) return;
  sendDueTomorrow()
    .then((r) => r.sent && console.log(`🔔 Sent ${r.sent} due-tomorrow reminders`))
    .catch((e) => console.error('Reminders failed', e));
};
remind();
setInterval(remind, 30 * 60 * 1000).unref();
