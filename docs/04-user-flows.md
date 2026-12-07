# 04 · User Flows

Short, step-by-step. Every flow must work one-handed on a phone.

---

## F1 · Create a wedding (Owner) — target < 2 min

1. Login with phone number → OTP (auto-read on Android).
2. "Whose wedding?" → Bride name, Groom name → preview card "Priya weds Arjun" with a little toran animation.
3. Wedding date + city.
4. Pick a template (North Indian, Punjabi, Bengali, South…) or "Start blank".
5. Total budget (optional, slider with lakh steps + type-in).
6. "Which side are you from?" → bride / groom / shared.
7. Lands on Home with seeded functions + sections and a 3-item "Get started" card: *Invite your side lead · Add first expense · Review sections*.

## F2 · Invite a Side Admin

1. People → **Invite** → enter name + phone (or pick from contacts).
2. Choose side → role **Side Admin**.
3. Choose sections they manage: **All** / pick several.
4. Toggles: *Can create sections* · *Can see side total budget*.
5. Send → WhatsApp share sheet with invite link pre-filled ("Priya weds Arjun — join to help plan 🌼").
6. Invitee taps link → OTP → sees "You're the groom-side lead for Priya weds Arjun" → Home.

## F3 · Side Admin onboards a helper and assigns sections

1. People → **Invite** → name + phone. Side is fixed to the admin's side.
2. **Give access** screen lists only sections the admin manages:
   - Tap section → choose **Read / Write / Manage** (Manage only if admin has Manage).
   - Scope: **All entries / Our side / Only theirs**.
   - Optional: limit to functions (chips: Haldi, Sangeet…).
   - **Columns** (expand): preset *No money · Money read-only · Log payments only* or per-column Hidden / Read / Write.
3. Review summary card: "Rohit can **edit** Decor (our side, Sangeet + Mehendi), **can't see amounts**."
4. Send invite.

## F4 · Log an expense (any member with write) — target < 20 s

1. Big **+** button (bottom right) → "Expense".
2. **Amount first** (numeric keypad, ₹ with Indian grouping).
3. Title (suggestions from vendors), Section (only writeable ones), Function (defaults to the nearest upcoming), Side (defaults to member's side).
4. Optional: "Paid now?" toggle → mode (Cash / UPI / Card) + snap receipt.
5. Save → card slides into the list, amount counter on the section ticks up. If over budget → gentle shake + red bar.
6. If above approval threshold → saved as **Pending approval**, approver notified.

## F5 · Record a payment against an existing entry

Entry → **Add payment** → amount (prefilled with balance) → mode → receipt → save. Status auto-updates (Partly paid / Paid). Paid in full → marigold petal burst 🌼.

## F6 · Approve a payment (Owner / Side Admin) — P1

Notification "Rohit logged ₹48,000 to Decor" → open → see receipt → **Approve** / **Ask question** (comment) / **Reject** with reason.

## F7 · Add or remove a section (Owner / manager)

1. Sections → **+ Add section** → template library or **Blank**.
2. Name, icon, colour, type (Expense / Task / List).
3. Columns editor: drag to reorder, add column (type picker), mark required.
4. Who can access: defaults to creator `manage`; share now or later.
5. Remove: section menu → **Archive** (hidden, restorable) or **Delete** (type section name to confirm; 30-day trash).

## F8 · Change someone's access

People → member → list of their grants → edit any row → save. Member gets a notification. Changes apply instantly (live sync revokes cached data on their device).

## F9 · Side settlement — P1

Money → **Settle up** → shows shared expenses, split %, who paid what → "Bride side owes groom side ₹42,000" → **Mark settled** (records a settlement payment).

## F10 · Wedding day mode — P1

From 2 days before the first function, Home switches to **Today**: the run sheet for today's function, who's responsible for what, vendor phone buttons, pending dues to hand over in cash.
