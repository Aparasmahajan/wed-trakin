# 02 · Roles & Permissions

The permission model answers one question for every request: **can this member do this action on this section / column / entry?** It has four layers: **role → section grant → row scope → column override**.

---

## 1. Roles

| Role | Count per wedding | Who appoints | Summary |
|---|---|---|---|
| **Owner** (Admin) | 1 (+ optional Co-owners) | Creator; owner can transfer | Everything. Cannot be restricted. |
| **Co-owner** | 0–2 | Owner | Same as owner except deleting the wedding or removing the owner. |
| **Side Admin** (Sub-admin) | 0–n per side | Owner | Manages people and access **within their side** and **within the sections the owner assigned to them** (one, many, or all). |
| **Member** | unlimited | Owner or Side Admin | Only what they're granted. No grants = sees only home + their own tasks. |
| **Viewer link** (P2) | — | Owner | Read-only link for elders; no login, limited to chosen sections without money columns. |

Every member has a **side**: `bride`, `groom`, or `shared` (e.g. the wedding planner).

**Side lock — only the owner sees both sides.** The owner (and co-owners) can appoint any number of Side Admins per side. Everyone on the bride or groom side who is not an owner — Side Admins included — only ever sees entries of their own side plus `shared` entries, and only the people of their own side, `shared` people and the owners. This holds whatever a grant says: a grant with scope `all` acts as `side` for them. Shared-side people (e.g. the planner) are not side-locked and can be given `all`.

## 2. Section grants

A **grant** links a member to a section.

| Level | Can see entries | Add entries | Edit/delete entries | Configure section (columns, rename) | Grant access to others |
|---|---|---|---|---|---|
| `none` | – | – | – | – | – |
| `read` | ✓ | – | – | – | – |
| `write` | ✓ | ✓ | ✓ (within row scope) | – | – |
| `manage` | ✓ | ✓ | ✓ | ✓ | ✓ (≤ their own level) |

### Row scope (which entries inside the section)

| Scope | Sees / edits |
|---|---|
| `all` | Every entry in the section |
| `side` | Entries whose side is the member's side **or** `shared` |
| `own` | Only entries they created or are assigned to (still within their side, if side-locked) |

A grant can optionally be limited to **specific functions** (e.g. Decor for *Sangeet and Mehendi only*).

Example: *Rohit — Decor — write — scope: side — functions: Sangeet, Mehendi.*

## 3. Column overrides

Inside a section, each column can be set per grant to:

| Column level | Meaning |
|---|---|
| `hidden` | Column (and its values) never sent to this member. Totals using it are hidden too. |
| `read` | Visible, not editable. |
| `write` | Visible and editable. |
| *(inherit)* | Default: `read` if grant is `read`, `write` if grant is `write`/`manage`. |

**Rule:** a column override can only *lower* access, never raise it above the section grant.

**Rule:** custom currency columns (e.g. Per-plate rate, Making charges, Deposit) are never more open than the amount columns (Estimated, Final amount). So "No money" hides them too, including currency columns added after the grant was given.

Common presets (one-tap in the UI):

| Preset | Effect |
|---|---|
| **No money** | All currency columns + payments `hidden` |
| **Money read-only** | Currency columns `read`, payments `read` |
| **Log payments only** | Entry columns `read`, can add payments, cannot edit amounts/estimates |

## 4. What sub-admins can do

A Side Admin's power is bounded by **three fences**:

1. **Side fence** — can invite and manage only members of their own side (and see `shared` members).
2. **Section fence** — can grant access only to sections the owner assigned to them (`one`, `several`, or `all`).
3. **Level fence** — can grant at most their own level on that section (no escalation). If they have `write` on Catering, they can grant `read`/`write`, not `manage`.

They can also add custom sections (if owner allows `can_create_sections`), which they automatically `manage`.

Sub-admins **cannot**: change the wedding budget, remove the owner or other side's admins, see the other side's `side`-scoped data unless granted, or delete default sections.

## 5. Resolution algorithm

```text
effective(member, section, column?, entry?):
  if member.role in {owner, co_owner}        → manage, all columns write
  if section.archived                         → read-only for managers, none for others
  g = grant(member, section)
  if member.role == side_admin and section in member.admin_sections:
       g = manage with scope=side
  else if g is null and section.type == task and not section.private:
       g = write with scope=own               -- everyone can see and tick off their own tasks
  if g is null                                → none
  if member.side != shared and g.scope == all → g.scope = side   -- side lock
  if entry and member.side != shared and entry.side ∉ {member.side, shared} → none
  if entry and not inScope(entry, g.scope, member) → none
  if entry and g.functions and entry.function ∉ g.functions → none
  if column: level = min(g.level→columnLevel, override(g, column) ?? inherit)
       if column is a custom currency column: level = min(level, column(estimated), column(final_amount))
       return level
  return g.level
```

- Permissions are **computed on the server** for every request; the client uses the same shared package (`@shaadi/permissions`) only to hide/disable UI.
- Responses are **projected**: hidden columns are stripped before serialisation; aggregates (totals, dashboard) are computed only over visible rows and visible currency columns.
- Effective permissions are cached per member per wedding and invalidated on any grant change.

## 6. Default access on joining

| Who | Default |
|---|---|
| Side Admin | `manage` (scope `side`) on sections assigned by owner; `read` on Functions & Tasks |
| Member | `read` on Functions (schedule), `write` with `own` scope on Tasks (no grant needed); nothing else until granted |
| All | Can always see the home countdown, their own tasks, and their own payments |

## 7. Sensitive defaults

- **Jewellery**, **Gifts & Shagun**, **Trousseau** sections are created **private** (owner only) until explicitly shared.
- Wedding-level total budget is visible to owner + co-owners only by default.

## 8. Audit

Every grant change is logged (`who changed whose access, from → to`). The affected member gets a notification: "Mamta Aunty gave you write access to Catering".

## 9. Edge cases

| Case | Behaviour |
|---|---|
| Member removed | Grants revoked instantly; their entries stay, attributed to "Former member (name)" |
| Side admin demoted | Grants they gave remain; owner gets a review list |
| Entry side changed from `bride` to `groom` | Re-evaluated; bride-side members with `side` scope lose sight of it |
| Column deleted | Values archived 30 days; overrides on it dropped |
| Offline edit then access revoked | Sync rejects the mutation; user sees "You no longer have access to Decor" and the local draft is kept for export |
