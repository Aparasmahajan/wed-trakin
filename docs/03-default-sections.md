# 03 · Default Sections & Rituals

Seeded when a wedding is created. Everything here can be renamed, hidden, reordered or archived. Templates are a starting point, not a rule.

---

## 1. Default sections

Columns marked **S** are system columns (hideable, not deletable). Every expense section also has the standard expense columns (below).

| # | Section | Type | Icon | Extra default columns | Default privacy |
|---|---|---|---|---|---|
| 1 | Venue | expense | 🏛 | Venue name, Address, Capacity, Rooms included, Contract file | shared |
| 2 | Catering | expense | 🍲 | Caterer/Halwai, Menu, Plates (count), Per-plate rate, Veg/Non-veg/Jain | shared |
| 3 | Decor & Flowers | expense | 🌼 | Decorator, Theme, Flowers, Mandap, Lighting | shared |
| 4 | Photography & Video | expense | 📷 | Studio, Package, Drone, Pre-wedding shoot, Delivery date | shared |
| 5 | Bridal Wear | expense | 👗 | Designer/Shop, Outfit for (function), Fittings date, Alteration | bride side |
| 6 | Groom Wear | expense | 🤵 | Shop, Outfit for, Sherwani/Safa, Fittings date | groom side |
| 7 | Jewellery | expense | 💍 | Item, Weight (g), Purity (22K/18K), Making charges, Shop | **private** |
| 8 | Makeup & Mehendi | expense | 💄 | Artist, For whom, Trial date, Function | shared |
| 9 | Music & Entertainment | expense | 🥁 | DJ / Band / Dhol / Ghodi / Choreographer, Hours | shared |
| 10 | Pandit & Puja Samagri | expense | 🪔 | Pandit ji, Dakshina, Samagri list, Muhurat | shared |
| 11 | Invitations | expense | 💌 | Card type, Quantity, Printer, Dispatch status | shared |
| 12 | Gifts & Favours | expense | 🎁 | For (relation), Item, Quantity, Function (Milni, Vidaai…) | **private** |
| 13 | Travel & Transport | expense | 🚌 | Vehicle, Count, From → To, Date, Driver phone | shared |
| 14 | Accommodation | expense | 🏨 | Hotel, Rooms, Check-in/out, Guests allotted | shared |
| 15 | Shagun Register | custom (money in) | 🧧 | Given by, Relation, Amount, Mode, Function, Return-gift done? | **private** |
| 16 | Miscellaneous | expense | 🧾 | — | shared |
| 17 | Tasks | task | ✅ | Assignee, Due, Priority, Function, Checklist | all members (own scope) |
| 18 | Guest List | guest | 👨‍👩‍👧 | Family name, Members count, Side, Phone, City, RSVP per function, Room, Dietary | per side |
| 19 | Vendors | vendor | 📇 | Name, Category, Phone, WhatsApp, Rating, Contract | shared |

### Standard expense columns

| Column | Type | S | Notes |
|---|---|---|---|
| Item / Vendor | text | S | Title of the entry |
| Function | function | S | Which ritual; can be "All / General" |
| Side | side | S | bride / groom / shared, + split % when shared (default 50/50) |
| Estimated | currency | S | Initial guess |
| Final amount | currency | S | Quoted / agreed |
| Paid | currency (computed) | S | Sum of payments |
| Balance | currency (computed) | S | Final − Paid |
| Due date | date | S | Next payment due |
| Status | select | S | Planned · Booked · Partly paid · Paid · Cancelled |
| Assigned to | person | | Who's handling it |
| Notes | long text | | |
| Attachments | file | | Quotes, contracts, bills |

**Payments** (child records of an entry): Amount · Date · Mode (Cash / UPI / Card / Bank / Cheque) · Paid by (member) · From side · Receipt photo · Note.

## 2. Functions (rituals) by region template

Owner picks one template at setup (or "Start blank"); can mix later.

| Template | Default functions (in order) |
|---|---|
| **North Indian (Hindu)** | Roka · Sagai · Tilak · Haldi · Mehendi · Sangeet · Ghodi Chadhna · Baraat · Jaimala · Pheras · Vidaai · Griha Pravesh · Reception |
| **Punjabi** | Roka · Chunni · Sagai · Chooda · Haldi/Maiyan · Jaggo · Mehendi · Sangeet · Baraat · Milni · Anand Karaj / Pheras · Doli · Reception |
| **Gujarati** | Sagai · Ganesh Sthapana · Mandap Mahurat · Pithi · Mehendi · Garba / Dandiya · Jaan · Hasta Melap · Pheras · Vidaai · Reception |
| **Marathi** | Sakharpuda · Kelvan · Haldi · Seemant Pujan · Antarpat · Mangalashtak · Saptapadi · Varat · Reception |
| **Bengali** | Aashirbaad · Aiburobhaat · Gaye Holud · Bor Jatri · Shubho Drishti · Mala Badal · Sampradan · Saat Paak · Bashor Ghar · Bou Bhaat |
| **Tamil / South** | Nichayathartham · Panda Kaal Muhurtham · Nalangu · Kashi Yatra · Oonjal · Kanyadaanam · Muhurtham · Saptapadi · Reception |
| **Telugu** | Pellikuthuru · Snathakam · Kashi Yatra · Mangala Snanam · Jeelakarra Bellam · Talambralu · Saptapadi · Appagintalu |
| **Muslim** | Mangni · Manjha · Mehendi · Nikah · Rukhsati · Walima |
| **Sikh** | Roka · Kurmai · Chunni · Maiyan · Jaggo · Anand Karaj · Doli · Reception |
| **Christian** | Engagement · Bridal Shower · Bachelor Party · Church Wedding · Reception |
| **Court / Small** | Registration · Family Dinner · Reception |

Each function has: name, date-time, muhurat (optional), venue, hosting side, dress code, budget, notes, ritual checklist.

## 3. Sample ritual checklists

Seeded as tasks under the function (editable):

| Function | Checklist items |
|---|---|
| Haldi | Haldi + chandan paste · Yellow outfits/dupattas · Marigold decor · Old clothes for bride/groom · Towels & water · Photographer slot |
| Mehendi | Mehendi artist(s) booked · Cones count (≈ guests × 0.6) · Seating & cushions · Music playlist · Snacks · Lemon-sugar mix |
| Sangeet | Choreographer · Performance order · Sound check · Stage & lights · Emcee · Dinner |
| Baraat | Ghodi / car · Band / dhol · Safa for baraatis · Route & police permission · Milni gifts · Sehra |
| Pheras | Pandit ji confirmed · Havan samagri · Mandap · Kanyadaan items · Mangalsutra · Sindoor · Ring/gathbandhan cloth |
| Vidaai | Doli/car decorated · Rice/coins for ritual · Gifts for groom family · Bride's bags packed |
| Reception | Stage · Guest gifts · Catering · Photo booth · Shagun box & register |

## 4. Section templates library (for "Add section")

Pre-built optional sections admins can add in one tap: **Trousseau**, **Pre-wedding Shoot**, **Honeymoon**, **Bachelor/Bachelorette**, **Wedding Insurance**, **Rented Items**, **Petty Cash**, **Lena-Dena (gifts given)**, **Return Gifts**, **Room Allocation**, **Day-of Run Sheet**, or **Blank section**.
