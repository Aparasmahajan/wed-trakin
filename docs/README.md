# Shaadi Ledger — Docs

One shared workspace per wedding ("Priya weds Arjun") where both families plan every function, track every rupee, and see only what they are allowed to see. Web app + Android app, one backend.

| # | Doc | What's inside |
|---|-----|---------------|
| 01 | [PRD](01-prd.md) | Problem, goals, users, features, success metrics |
| 02 | [Roles & Permissions](02-permissions.md) | Admin / sub-admin / member model, section + column read/write, resolution rules |
| 03 | [Default Sections & Rituals](03-default-sections.md) | Built-in categories, columns, function (ritual) templates by region |
| 04 | [User Flows](04-user-flows.md) | Onboarding, invites, assigning access, logging expenses, approvals |
| 05 | [Design System](05-design-system.md) | Palette, type, components, motion & animations |
| 06 | [Architecture](06-architecture.md) | Stack, monorepo layout, data model, API, permission enforcement, offline sync |
| 07 | [Roadmap](07-roadmap.md) | MVP scope, phases, risks, open questions |
| 08 | [Extra Ideas](08-ideas.md) | Features beyond the brief worth considering |

## Glossary

| Term | Meaning |
|------|---------|
| **Wedding** | The top-level workspace, e.g. "Priya weds Arjun". Everything belongs to one wedding. |
| **Side** | `bride`, `groom`, or `shared`. Every member and every entry has one. |
| **Function** | A ritual/event inside the wedding: Haldi, Mehendi, Sangeet, Pheras, Reception… |
| **Section** | A category of work/data: Catering, Decor, Jewellery, Guest List, Tasks… Has columns and entries. |
| **Column** | A field in a section (Vendor, Amount, Due date…). Permissions can be set per column. |
| **Entry** | One row in a section, e.g. "Halwai — Sangeet dinner, ₹3.2L". |
| **Grant** | What a member may do in a section: `none / read / write / manage`, plus a row scope. |
| **Owner (Admin)** | Creator of the wedding. Full control. |
| **Side Admin (Sub-admin)** | Lead for the bride or groom side. Manages people and access within their side and assigned sections. |
| **Member** | Anyone else invited. Sees only what they've been granted. |
