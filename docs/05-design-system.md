# 05 · Design System

**Feel:** a well-kept family diary on warm paper — marigold, haldi, mehendi and sindoor — not a SaaS dashboard. Simple, readable, a little playful.

**Avoid (the "AI-generated" look):** purple/blue gradients, glassmorphism, neon glows, sparkle-emoji everywhere, generic Inter + slate grey, everything centred in giant hero cards, gradient text.

---

## 1. Colour

Colours come from real wedding materials. Flat fills, no gradients.

### Core palette (light)

| Token | Hex | Name | Use |
|---|---|---|---|
| `--paper` | `#FBF6EE` | Ivory paper | App background |
| `--card` | `#FFFFFF` | — | Cards, sheets |
| `--ink` | `#2B2421` | Kajal ink | Primary text |
| `--ink-soft` | `#6B5E57` | Faded ink | Secondary text |
| `--line` | `#E9DFD2` | Thread | Borders, dividers |
| `--marigold` | `#E8A33D` | Genda phool | **Primary** — main buttons, active tab, progress |
| `--marigold-deep` | `#B97A1C` | — | Primary text-on-light, pressed state |
| `--sindoor` | `#C0392B` | Sindoor | Over budget, destructive, errors |
| `--mehendi` | `#5B7F3A` | Mehendi leaf | Paid, done, success |
| `--haldi` | `#F2C94C` | Haldi | Highlights, "due soon" badges |
| `--rani` | `#C2457A` | Rani pink | **Bride side** |
| `--peacock` | `#1F6F78` | Peacock | **Groom side**, links |
| `--chandan` | `#D9B99B` | Sandalwood | Shared side, neutral chips |

### Dark ("Raat ki baraat")

| Token | Hex |
|---|---|
| `--paper` | `#1C1714` |
| `--card` | `#26201C` |
| `--ink` | `#F3EAE0` |
| `--ink-soft` | `#B8A99C` |
| `--line` | `#3A312B` |
| `--marigold` | `#F0B254` |
| `--sindoor` | `#E5604F` |
| `--mehendi` | `#8DB36A` |
| `--rani` | `#E07AA4` |
| `--peacock` | `#4FA9B3` |

### Colour rules

- **One** marigold primary action per screen.
- Side colour is always the same: bride = rani, groom = peacock, shared = chandan. Shown as a small pill + left border on cards.
- Money states: paid = mehendi, due soon = haldi, overdue/over budget = sindoor. Never colour alone — always with an icon or word.
- Section colours: each section gets one of 8 muted tints (12% opacity background + full-colour icon).
- All text pairs meet WCAG AA (4.5:1). Marigold on white is for fills only; use `--marigold-deep` for marigold text.

## 2. Typography

| Role | Font | Size / line | Weight |
|---|---|---|---|
| Display (couple names, big totals) | **Fraunces** (soft serif) | 28–40 / 1.15 | 600 |
| Heading | Fraunces | 20–22 / 1.25 | 600 |
| Body | **Hind** (Latin + Devanagari) | 16 / 1.5 | 400 |
| Label / button | Hind | 14–15 / 1.3 | 600 |
| Numbers / amounts | Hind, tabular figures | 16–28 | 600 |

- Amounts in Indian grouping: ₹12,50,000; compact: ₹12.5L, ₹1.2Cr.
- Min body size 16; "Large text" setting bumps everything 1.2× (for elders).

## 3. Shape, spacing, texture

- Spacing scale: 4 · 8 · 12 · 16 · 24 · 32 · 48.
- Radius: 12 for cards, 999 for pills, 16 for bottom sheets.
- Shadows: one soft shadow only (`0 1px 2px rgba(43,36,33,.06), 0 4px 12px rgba(43,36,33,.05)`).
- Optional subtle paper grain on `--paper` (2% noise PNG, off in dark mode).
- Icons: **Phosphor (regular)** line icons + ~12 custom hand-drawn ones (diya, kalash, mandap, dhol, mehendi cone, marigold, shehnai, ghodi, toran, lifafa, haldi bowl, gathbandhan).
- Illustrations for empty states: simple 2-colour line drawings (e.g. an empty kalash for "No expenses yet").

## 4. Key components

| Component | Notes |
|---|---|
| **Couple header** | "Priya weds Arjun" in Fraunces, countdown chip "23 days to go", small toran line under it |
| **Budget ring** | Donut: paid (mehendi) / committed (marigold) / remaining (line); tap to drill down |
| **Section tile** | Icon, name, spent / budget, thin progress bar; 2-col grid on phone, 4-col on web |
| **Entry card** (mobile) | Title, function chip, side pill, amount right-aligned, status dot, left border in side colour |
| **Data grid** (web) | Spreadsheet-like table, inline edit, sticky first column, hidden columns simply absent |
| **Add sheet** | Bottom sheet; amount first with big keypad |
| **Access editor** | Section list with segmented control `None · Read · Write · Manage`, expandable column toggles |
| **Side pill** | `Bride side` (rani), `Groom side` (peacock), `Shared` (chandan) |
| **Empty state** | Line illustration + one sentence + one button |
| **Toast** | Bottom, ink background, undo action for deletes (5 s) |

## 5. Navigation

- **Android:** bottom nav — Home · Functions · Sections · Tasks · More. FAB (+) on Home, Sections, Tasks.
- **Web:** left sidebar (same items + People, Settings), content max 1200 px; data grid for sections.

## 6. Motion & animations

Friendly, short, purposeful. Everything respects **reduced motion** (falls back to fades or nothing).

### Timing

| Token | Duration | Easing |
|---|---|---|
| `fast` | 120 ms | ease-out |
| `base` | 200 ms | `cubic-bezier(.2,.8,.2,1)` |
| `slow` | 320 ms | same |
| `spring` | — | stiffness 300, damping 24 (gentle overshoot) |

### Signature moments

| Moment | Animation | Duration |
|---|---|---|
| Expense marked **fully paid** | 8–12 marigold petals fall and fade from the card | 900 ms |
| Task checked | Checkbox fills with a haldi-yellow splash, text strikes through left → right | 300 ms |
| Amount changes | Number rolls (odometer) to the new value | 400 ms |
| Over budget | Progress bar turns sindoor with a single soft shake (4 px) | 250 ms |
| Loading | Diya flame flicker (Lottie, 24 px) instead of a spinner | loop |
| Pull to refresh | Toran (bunting) swings down and settles | spring |
| Wedding created | Couple names write in, toran drops, a few petals | 1.5 s, once |
| New entry added | Card slides in from below + fades, list items shift with spring | 200 ms |
| Tap on card / button | Scale to 0.97, back on release | 120 ms |
| Page transition | Shared-axis slide (Android), crossfade (web) | 200 ms |
| Countdown hits 0 | Shehnai-style confetti of marigolds + "Shubh Vivah!" (sound off by default) | once |
| Empty → first item | Empty-state illustration shrinks away, card pops in | 300 ms |

**Rules:** max one celebratory animation at a time; never block input; celebrations only on meaningful milestones (paid in full, section complete, all tasks of a function done) — not on every save.

## 7. Tone of voice

- Talk like a helpful cousin, in plain English (Hindi in Hindi mode). "₹48,000 paid to Sharma Tent House. 🌼" not "Transaction successfully recorded."
- Errors are calm and specific: "No internet — saved on your phone, will sync later."
- Use people's names: "Mamta Aunty added 3 guests."

## 8. Implementation tokens

Shared in `packages/ui-tokens` → CSS variables (web, Tailwind theme) + Kotlin/RN theme objects. Lottie files in `packages/ui-tokens/motion/`.
