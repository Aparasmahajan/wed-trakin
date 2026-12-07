# 01 · Product Requirements (PRD)

**Product:** Shaadi Ledger (working name) · **Platforms:** Web (responsive) + Android · **Status:** Draft v1 · **Date:** 2026-12-02

---

## 1. Problem

An Indian wedding runs 4–8 functions, 15+ vendor categories and 20–60 helpers across two families. Today it lives in WhatsApp groups, notebooks and one person's Excel sheet:

- Cash and UPI payments go unrecorded; nobody knows the real total until it's too late.
- Tasks are assigned verbally and dropped.
- Both sides argue over who paid for what.
- Sharing the Excel means sharing *everything*, including jewellery and gift budgets.

## 2. Vision

The family's planning diary — warm, simple, private — usable by a 60-year-old mama ji on a budget Android phone and by the tech-savvy cousin on a laptop.

## 3. Goals

1. **One source of truth** for budget vs. actual spend — per function, per category, per side.
2. **Delegation that matches real families:** one owner, a lead on each side, many helpers with narrow jobs.
3. **Fine-grained privacy:** section-level and column-level read/write. A helper can log decorator payments without ever seeing the jewellery budget.
4. **Clear bride/groom cost split** and settlement.
5. **Fully customisable:** default sections out of the box; admins add, rename, hide, or remove sections and columns.

## 4. Non-goals (v1)

- Vendor marketplace, discovery, or booking.
- Moving money (we *record* payments; no payment gateway).
- Guest-facing wedding website / e-invites.
- iOS app (web works on iPhone; native iOS later).

## 5. Users & personas

| Persona | Example | Role in app | Needs |
|---|---|---|---|
| The Planner | Bride's elder brother, 32, laptop + phone | **Owner** | Overall budget, control who sees what, settle with other side |
| Side Lead | Groom's father, 58, Android | **Side Admin (groom)** | Manage groom-side spend & helpers without seeing bride side's private sections |
| The Helper | Cousin handling decor | **Member** (Decor: write) | Log payments quickly, attach receipts, tick tasks |
| The Elder | Nani, wants to see progress | **Member** (read-only on dashboard + rituals) | Big text, simple view, no editing anxiety |
| Wedding Planner (pro) | External planner | **Member** with broad write, no money columns | Coordinate vendors & run sheet |

## 6. Feature requirements

Priority: **P0** = MVP, **P1** = soon after, **P2** = later.

### 6.1 Wedding workspace — P0
- Create a wedding: names ("Priya weds Arjun"), wedding date, city, total budget, region template (see [03](03-default-sections.md)).
- A user can belong to multiple weddings (e.g. a sibling's and a cousin's); switch from the top bar.
- Wedding countdown on home.

### 6.2 Functions (rituals/events) — P0
- Default functions seeded from region template (Roka, Haldi, Mehendi, Sangeet, Baraat, Pheras, Vidaai, Reception…).
- Each function: name, date & time (muhurat), venue, hosting side (bride/groom/shared), budget, notes.
- Add / rename / reorder / archive functions.
- Every entry in any section can be tagged to a function → per-function spend view.

### 6.3 Sections — P0
- Default sections seeded (Venue, Catering, Decor, Photography, Bridal Wear, Jewellery, Guest List, Tasks…).
- Admin (and side admins with `manage`) can **add, rename, re-icon, recolour, reorder, hide, archive, or delete** sections.
- Default sections can be hidden/archived but not hard-deleted if they hold data (soft delete with 30-day restore).
- Section types: `expense`, `task`, `guest`, `vendor`, `checklist`, `custom`. Type decides default columns and summary widgets.
- Columns: add / rename / reorder / delete custom columns. Types: text, long text, number, currency (₹), date, date-time, single select, multi select, person (member), phone, file/photo, checkbox, link, function (ritual), side.
- System columns (e.g. `amount`, `side`, `function`, `status`) can be hidden but not deleted, so totals keep working.

### 6.4 Expense tracking — P0
- Each expense entry: item/vendor, section (category), function, side (bride/groom/shared + split %), **estimated**, **final/quoted**, **paid** (sum of payments), **balance** (auto), due date, status (`planned → booked → partly paid → paid`), notes, attachments.
- Multiple **payments** per entry (advance, installments): amount, date, mode (cash / UPI / card / bank / cheque), paid by (member), paid from side, receipt photo.
- Budgets at three levels: wedding total → per section → per function (optional). Over-budget shown in sindoor red.
- Dashboard: total budget vs. committed vs. paid, by section, by function, by side. Upcoming dues (next 7/30 days).
- Only amounts the viewer is allowed to see are summed — totals respect permissions.

### 6.5 Tasks / to-dos — P0
- Task: title, section, function, assignee(s), due date, priority, status, checklist sub-items, comments.
- "My tasks" view for every member.
- Each default function ships with a ritual checklist (e.g. Haldi: haldi paste, yellow dupattas, marigold).

### 6.6 People & access — P0
- Owner invites by phone number (OTP login) or shareable invite link (WhatsApp-friendly).
- Owner appoints **Side Admins** for bride side and groom side (one or more each).
- Owner/side admins assign sections to members with `read / write / manage` and row scope; per-column overrides.
- Full rules in [02-permissions.md](02-permissions.md).

### 6.7 Activity & audit — P0
- Every create/update/delete on entries, payments, grants is logged: who, what, when, old → new.
- Per-entry history; wedding-wide activity feed filtered by what the viewer can see.

### 6.8 Approvals — P1
- Owner sets an approval threshold (e.g. ₹25,000). Payments above it logged by members stay `pending` until the side admin/owner approves.

### 6.9 Vendors — P1
- Vendor directory: name, category, phone, WhatsApp, contract file, rating; linked to expense entries.
- One-tap call / WhatsApp.

### 6.10 Guests — P1
- Guest list per side with family grouping, RSVP per function, headcount, room allocation, dietary notes.

### 6.11 Side settlement — P1
- Computes who owes whom from shared expenses and split % ("Bride side owes groom side ₹42,000"). Mark as settled.

### 6.12 Exports — P1
- Export any section (that you can see) to Excel/CSV/PDF; full wedding report for owner.

### 6.13 Notifications — P0 (basic) / P1 (rich)
- Push (Android) + in-app: task assigned, payment due tomorrow, approval needed, access changed.
- Daily digest in the last 14 days before the wedding.

### 6.14 Offline — P0 on Android
- View cached data and log expenses/tasks offline; sync when back online. Venues often have poor network.

### 6.15 Language — P1
- English + Hindi at launch of P1; regional languages later. Amounts in Indian format (₹12,50,000), lakhs/crore shorthand.

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Home loads < 2 s on 4G mid-range Android; entry save < 300 ms perceived (optimistic UI) |
| Devices | Android 8+ (API 26), 2 GB RAM phones; web: last 2 versions of Chrome/Safari/Firefox/Edge |
| Security | Permissions enforced server-side on every request; hidden columns never leave the server |
| Privacy | Data stored in India region; per-wedding data isolation; owner can export & delete wedding |
| Accessibility | WCAG AA contrast, min tap target 44 px, scalable text, reduced-motion respected |
| Reliability | 99.5% monthly uptime; daily backups, 30-day point-in-time restore |
| Auditability | Every money change is logged and immutable |

## 8. Success metrics (6 months after launch)

| Metric | Target |
|---|---|
| Weddings with 5+ active members | 60% of created weddings |
| Expenses logged per wedding | 80+ |
| Weekly active members, last 30 days before wedding | 70% |
| Expenses with a receipt photo | 50% |
| Android crash-free sessions | 99.5% |

## 9. Related docs

[Permissions](02-permissions.md) · [Sections & Rituals](03-default-sections.md) · [Flows](04-user-flows.md) · [Design](05-design-system.md) · [Architecture](06-architecture.md) · [Roadmap](07-roadmap.md) · [Ideas](08-ideas.md)
