# 06 · Technical Architecture

**Principle:** one TypeScript codebase for logic, two thin UIs, one API that enforces every permission.

---

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Monorepo | **pnpm + Turborepo** | Share types, permission engine, API client, tokens |
| Web | **Next.js (App Router) + React + TypeScript**, Tailwind with design tokens | SSR for fast first load, great data-grid ecosystem |
| Android | **Expo (React Native) + TypeScript**, Expo Router, Reanimated, Lottie | Reuses ~60% of logic with web; OTA updates; one team |
| API | **Node.js + Hono (or NestJS)** on TypeScript, REST + JSON, Zod validation | Same types as clients; simple to deploy |
| Database | **Google Sheets** (one spreadsheet, one tab per table) via the Sheets API and a service account | Data the family can open as a spreadsheet; see §3a for how writes stay safe |
| Realtime | Postgres `LISTEN/NOTIFY` → WebSocket (or Supabase Realtime) | Live updates, instant access revocation |
| Auth | Phone OTP (MSG91 / Firebase Auth) → short-lived JWT + refresh token | Indian users expect phone login |
| Files | S3-compatible storage (AWS S3 ap-south-1 / Cloudflare R2), signed URLs | Receipts, contracts |
| Push | Firebase Cloud Messaging | Android + web push |
| Jobs | BullMQ + Redis | Reminders, digests, exports, OCR |
| Offline (Android) | **WatermelonDB** (SQLite) + outbox sync | Venues with poor network |
| Hosting | API on Fly.io / AWS ECS (Mumbai); web on Vercel; DB on managed Postgres (Mumbai) | Data in India, low latency |
| Observability | Sentry (web, app, API), OpenTelemetry, PostHog (product analytics, self-host option) | |

> Alternative if the team is Kotlin-first: native Android with Jetpack Compose + the same REST API; the shared permission package would be duplicated in Kotlin and covered by the same JSON test fixtures.

## 2. Repo layout

```text
wed-trakin/
├─ apps/
│  ├─ web/            # Next.js
│  ├─ mobile/         # Expo (Android first)
│  └─ api/            # Hono/Nest API + jobs worker
├─ packages/
│  ├─ core/           # domain types, zod schemas, money utils (paise, INR format)
│  ├─ permissions/    # resolution engine (shared client + server) + fixtures
│  ├─ api-client/     # typed client + TanStack Query hooks
│  ├─ ui-tokens/      # colours, type, motion, Lottie files
│  └─ db/             # Drizzle schema, migrations, seeds (templates)
└─ docs/
```

## 3a. Storage: Google Sheets (as built)

- One spreadsheet, shared **only** with the API's service account. It holds every side's data, so nobody else gets access: the API is what keeps bride and groom data apart. The app and the website never read the sheet; they go through the API.
- Tabs: `users, otp_codes, weddings, members, functions, sections, columns, entries, payments, grants, activity`. Row 1 is the header; columns are matched by name, and new columns are added at the end on start-up (no migrations). Code: `apps/api/src/store/`.
- The API loads the whole spreadsheet into memory at start-up. **Reads never call Google.**
- **Writes and concurrency are handled in the API, not the app:** every write runs inside `store.tx()`, one at a time behind a lock, so read-check-write steps (entry `version` checks, "is this payment still pending?", "is this phone already invited?") can't interleave. A failing tx is rolled back in memory.
- **Group commit:** rows committed while a Google write is in flight go out together in the next single `values.batchUpdate` call, at most one call per `SHEETS_MIN_WRITE_INTERVAL_MS` (default 1.1 s), which keeps under Google's ~60 writes/min per account. A request returns only after its rows are saved.
- If a save fails after retries, the waiting requests get `503 store_unavailable` and the API reloads from the sheet.
- Values are written `RAW` (text like `=IMPORTXML(…)` is never run as a formula). Deleted rows are blanked, never removed, so row numbers stay stable.
- **Limits:** run exactly **one** API process per spreadsheet (the lock lives in that process); 50,000 characters per cell; ~10 million cells per spreadsheet. Edits made by hand in the sheet are only picked up on restart, and they skip validation and permission checks.
- No `GOOGLE_SHEETS_SPREADSHEET_ID` → an in-memory sheet (tests and local dev; data lost on restart).

## 3. Data model

Money is stored as **integer paise**. (Below is the original relational design; the built tables are in `apps/api/src/store/tables.ts`, one sheet tab each.)

```text
users(id, phone, name, avatar_url, locale)
weddings(id, title, bride_name, groom_name, date, city, template, total_budget, approval_threshold, owner_id)
members(id, wedding_id, user_id, role[owner|co_owner|side_admin|member], side[bride|groom|shared],
        can_create_sections, invited_by, status[invited|active|removed])
admin_sections(member_id, section_id)            -- sections a side admin governs ("all" = flag on member)
functions(id, wedding_id, name, starts_at, muhurat_at, venue, host_side, budget, position, archived)
sections(id, wedding_id, key, name, icon, color, type[expense|task|guest|vendor|checklist|custom],
         is_default, is_private, position, archived)
columns(id, section_id, key, label, type, options jsonb, is_system, required, position)
entries(id, section_id, wedding_id, function_id, side, split_bride_pct,
        title, estimated, final_amount, status, due_date, assignee_ids uuid[],
        data jsonb,                               -- custom column values keyed by column.key
        created_by, version)
payments(id, entry_id, amount, paid_on, mode, paid_by_member, from_side, receipt_file_id,
         approval_status[auto|pending|approved|rejected], approved_by)
budgets(id, wedding_id, section_id?, function_id?, side?, amount)
grants(id, member_id, section_id, level[read|write|manage], scope[all|side|own], function_ids uuid[], granted_by)
column_grants(grant_id, column_id, level[hidden|read|write])
tasks → stored as entries in a section of type task (title, status, due, assignees, checklist in data)
guests(id, wedding_id, side, family_name, count, phone, city, rsvp jsonb, room, dietary)
vendors(id, wedding_id, name, category, phone, whatsapp, rating, notes)
files(id, wedding_id, key, mime, size, uploaded_by)
comments(id, entry_id, member_id, body)
activity(id, wedding_id, actor_member_id, entity, entity_id, action, diff jsonb, at)   -- append-only
invites(id, wedding_id, token_hash, phone, role, side, preset jsonb, expires_at)
```

**Why entries + JSONB:** sections and columns are user-defined, so the system columns needed for money math are real columns (indexed, summable) and everything custom lives in `data`. Column permissions are applied by stripping keys from `data` and nulling system fields.

## 4. API (REST, `/v1`)

| Method & path | Purpose | Min permission |
|---|---|---|
| `POST /auth/otp`, `POST /auth/verify` | Login | — |
| `GET /weddings` · `POST /weddings` | List mine / create | — |
| `GET /weddings/:w` | Wedding + my effective permissions | member |
| `GET /weddings/:w/dashboard` | Totals over visible data | member |
| `GET/POST/PATCH /weddings/:w/functions[/:id]` | Functions | read / owner |
| `GET/POST/PATCH/DELETE /weddings/:w/sections[/:id]` | Sections | read / manage |
| `POST/PATCH/DELETE /sections/:s/columns[/:id]` | Columns | manage |
| `GET /sections/:s/entries?function=&side=&status=&cursor=` | List (projected) | read |
| `POST/PATCH/DELETE /sections/:s/entries[/:id]` | Entries (with `version` for conflicts) | write |
| `POST /entries/:e/payments` · `PATCH /payments/:p` | Payments | write (+ column) |
| `POST /payments/:p/approve` · `/reject` | Approvals | side admin / owner |
| `GET/POST/PATCH/DELETE /weddings/:w/members[/:id]` | People | owner / side admin |
| `PUT /members/:m/grants` | Replace grants for a member (validated against fences) | owner / side admin |
| `POST /weddings/:w/invites` · `POST /invites/:token/accept` | Invites | owner / side admin |
| `GET /weddings/:w/activity` | Feed (filtered) | member |
| `POST /files/presign` | Upload URL | write somewhere |
| `POST /weddings/:w/exports` | Async export | read |
| `POST /sync/pull` · `POST /sync/push` | Offline sync | member |
| `WS /realtime?wedding=` | Live changes, permission revocations | member |

## 5. Permission enforcement

```text
request → auth (JWT) → load member + cached effective-permission map (Redis, key: wedding:member:v{grantsVersion})
        → route guard (section level, scope, function)
        → query with scope filter (SQL WHERE side/created_by/function)
        → projector strips hidden columns + computes aggregates over visible fields only
        → response
```

- **Defence in depth:** with Google Sheets there is no database-level row security, so the API is the only guard. Every route filters by wedding, and the API test suite checks each role's view.
- **Write validation:** PATCH bodies are checked column-by-column; writing a `read`/`hidden` column → `403 column_forbidden`.
- **Grant fences:** `PUT /grants` rejects any grant outside the granter's side, sections, or level (`403 grant_exceeds_granter`).
- **Shared fixtures:** `packages/permissions/fixtures/*.json` — the same table-driven cases run on API, web and mobile.

## 6. Offline sync (Android)

- Local SQLite (WatermelonDB) holds only what the member can see.
- Writes go to an **outbox** with client-generated UUIDs; UI updates optimistically.
- `sync/push` applies mutations in order; server checks permission + `version`. Conflict rule: **last write wins per field** for text; for money fields the server keeps both and flags the entry "Needs review" (money is never silently overwritten).
- `sync/pull?since=cursor` returns changed rows + tombstones + permission changes; losing access purges the local section.

## 7. Security & privacy

- OTP rate limiting, device binding for refresh tokens, revoke sessions from settings.
- Signed, expiring file URLs; receipts scoped to the entry's permissions.
- Invite tokens are single-use, hashed, 7-day expiry.
- PII encrypted at rest (phone numbers), TLS everywhere, data residency in India (DPDP Act 2023 compliance: consent, export, deletion).
- Owner can export and permanently delete the wedding.

## 8. Testing

| Level | Tooling | Focus |
|---|---|---|
| Unit | Vitest | Permission engine (fixtures), money math, INR formatting |
| API | Vitest + Testcontainers Postgres | Every route × role matrix; projection never leaks hidden columns |
| Web E2E | Playwright | Create wedding, invite, grant, log expense |
| Mobile E2E | Maestro | Same flows + offline mode |
| Load | k6 | 500 concurrent members on one wedding (wedding-day peak) |
