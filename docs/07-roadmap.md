# 07 · Roadmap

Durations are estimates for a team of 2 full-stack devs + 1 designer.

---

## Phase 1 — MVP (≈ 10–12 weeks)

**Goal:** one family can run a real wedding end to end.

- [ ] Phone OTP login, create wedding, region templates
- [ ] Functions (CRUD, timeline)
- [ ] Default sections + add / rename / archive / delete sections and custom columns
- [ ] Expense entries + multiple payments + receipts
- [ ] Budgets (wedding, section) + dashboard
- [ ] Tasks + ritual checklists + "My tasks"
- [ ] Roles: owner, side admin, member; section grants with scope; column overrides + presets
- [ ] Invites via WhatsApp link
- [ ] Activity log
- [ ] Android app with offline logging; responsive web
- [ ] Push notifications: assignment, due tomorrow

**Exit criteria:** 10 pilot weddings, zero permission leaks in the role-matrix test suite, crash-free ≥ 99%.

## Phase 2 — Families love it (≈ 6–8 weeks)

- Approvals above threshold
- Vendors directory with call/WhatsApp
- Guest list, RSVP per function, room allocation
- Side settlement (who owes whom)
- Shagun register + Lena-Dena
- Exports (Excel / PDF)
- Hindi UI
- Wedding-day mode + run sheet

## Phase 3 — Delight & scale (ongoing)

- Receipt OCR (auto-fill amount, vendor, date)
- Petty-cash wallets per helper
- Elder viewer links (no login)
- More languages (Marathi, Bengali, Tamil, Telugu, Gujarati, Punjabi)
- iOS app
- Post-wedding archive & memories, budget insights for future family weddings

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Permission bug leaks private amounts (e.g. jewellery) | Trust destroyed | Server-side projection, RLS, shared fixtures, role-matrix tests in CI |
| Elders find it complex | Low adoption | Big-text mode, read-only home, WhatsApp-first invites, Hindi |
| Offline conflicts on money | Wrong totals | Never auto-merge money; "Needs review" flag |
| Data loss before the wedding | Catastrophic | PITR backups, soft deletes, 30-day trash, export anytime |
| Usage is seasonal (wedding season) | Spiky load | Autoscaling API, read replicas, load tests for wedding-day peaks |

## Open questions

1. Free vs. paid: free up to N members / one wedding, paid "Family plan" for unlimited members + exports + OCR?
2. Should side admins see the *other* side's totals (not details) by default?
3. Can a member belong to both sides (e.g. common friends)? Current answer: no — use `shared`.
4. Do we support multiple currencies for destination weddings (Phase 3)?
5. Native Kotlin vs. Expo for Android — decide after a 1-week spike on offline sync + animation performance on a 2 GB phone.
