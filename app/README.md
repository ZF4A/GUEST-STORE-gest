# Guest Store — Central Stock & Sales

Central inventory system for Guest Store: one **central warehouse** (Dépôt
central) where every article is registered and received first, then shops
(Yaoundé, Kribi, and any shop you add later) that receive goods by transfer
and sell them. It runs in any browser — computer, tablet, phone — and everybody
sees the same data at the same time (screens refresh every 15 s; every stock
change runs inside one database transaction, so two devices can never sell or
send the same last item).

## How goods flow

```
Supplier ──Arrival──▶ Dépôt central ──Transfer──▶ Shop (Yaoundé / Kribi …) ──Sale──▶ Customer
                                     (in transit until the shop confirms)
```

1. **Articles** — the admin registers each article once: name, reference
   (automatic `GS-00001`), category, brand, selling and purchase price, photo, and
   its **variants**: colour × size (shoe sizes 35–46, clothing XS–3XL, rings,
   or custom). Each variant gets its own **SKU**, optional **barcode** and
   optional own price. Initial quantities can be entered right away (they are
   recorded as an arrival at the warehouse).
2. **Arrivals** — every new supplier delivery: pick variants (search or scan
   the barcode), quantities, unit cost → stock goes up at the warehouse.
3. **Transfers** — warehouse → shop (or shop → shop). Units leave the origin
   immediately and show *In transit*; the employee of the destination shop
   taps **Confirm received** and the units enter the shop's stock.
4. **Sales** — employees sell only what their shop holds, choosing the exact
   colour/size; each variant's own price is used.
5. **Stock** — every article × variant × location. The admin can correct a
   quantity after a physical count (a reason is required).
6. **Stock history** — the ledger of every unit: arrival, transfer out/in,
   cancellation, correction, sale, with who and when.

## Live control for the admin

* **Top-right counters** — today's takings of each shop, **separately** (Yaoundé,
  Kribi …). They count up by themselves on every device where the admin is
  logged in (phone, tablet, computer) a few seconds after each sale.
* **Bell** — every sale of the day in order: time, shop, employee, articles
  (colour/size), amount, payment (cash, Mobile Money, card). Tap one to open
  its **facture** (FAC-000123) and print it. A sound and a phone notification
  announce new sales (allow notifications when the browser asks).
* **Daily report** — pick a day: each shop on its own (takings, payment split,
  per-employee totals, every article sold, every sale in order), then all shops
  combined, the goods sent out of the warehouse that day, and the value of the
  goods in each location and in transit.

## Registering articles quickly

Articles → *New article* → choose the kind (bag, shoes, clothing, cap, ring,
jewellery…) → **Take a photo** → tap the photo on each colour you have (the
colour is added automatically) → tick the sizes → type the quantity of each
variant (or *Same quantity for every variant*) → *Register*. Small items that
come in numbers (bracelets, earrings, necklaces) need no colour or size: just
the price and the quantity.

## Who can do what

| | Admin | Employee |
|---|---|---|
| Dashboard (revenue per shop, best sellers, low stock, stock value per location) | ✅ | — |
| Register / edit / archive **articles** and their variants (colour, size, SKU, barcode, price) | ✅ only the admin | — |
| Categories, Locations (warehouse & shops) | ✅ | — |
| Arrivals, stock corrections, stock history | ✅ | — |
| Send / cancel transfers | ✅ | — |
| Confirm reception of a transfer | ✅ | ✅ (own shop) |
| See all sales (filter by date, shop, employee) | ✅ | — |
| Employees, password resets, audit log | ✅ | — |
| **New Sale**: category → article → colour/size → confirm (barcode scanner works) | — | ✅ (own shop only) |
| My Sales, Stock (read-only) | — | ✅ |

## Stack

React + Vite (frontend) · tRPC on Hono (API, Netlify Function) · Supabase Postgres + Storage.

## First-time setup

1. **Database** — Supabase → **SQL Editor** → *New query*. For each file below,
   open it in VS Code, select **all** its text (Ctrl+A), copy (Ctrl+C), paste it
   in the SQL Editor and click **Run**. (Paste the file's *content*, not its
   path — pasting `app/db/migrations/...` gives `syntax error at or near "app"`.)
   Run them in this order:
   1. `db/migrations/0000_init.sql` (only for a brand-new, empty database)
   2. `db/migrations/0001_production.sql` (**required**, safe to re-run)
   3. `db/migrations/0002_central_inventory.sql` (**required**, safe to re-run;
      creates the Dépôt central, variants with SKU, arrivals, transfers, history.
      Existing stock stays where it is.)
   4. `db/migrations/0003_sales_live.sql` (**required**, safe to re-run; payment
      method + customer on each facture, faster live counters)
2. **Storage** — create a *public* bucket named `gs-images` (product photos).
3. **Seed** (stores, admin account, categories) — on a computer with Node 20:
   ```bash
   cd app
   npm install
   # put DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD in app/.env
   npm run db:seed
   ```
4. **Netlify** → Site settings → Environment variables:
   `JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
   Then redeploy. Check `https://<your-site>/api/health` → `{"ok":true}`.

## Daily use

* Admin → **Employees** → *Create Employee* (choose the shop). Give the
  employee their email + password.
* Admin → **Articles** → *New article*: fill the information, tick the colours
  and sizes, enter SKU/barcode/quantity per variant → *Register*.
* New delivery from a supplier → **Arrivals**.
* Stock for a shop → **Transfers** → from *Dépôt central* to the shop → *Send*.
  The shop employee opens **Transfers** and taps *Confirm received* when the
  goods are there.
* Employee on the shop phone/tablet → **New Sale** → category → article →
  colour/size → *Confirm sale*. Stock goes down immediately for everyone.

### Install on a phone
Open the site in Chrome (Android) → menu → *Add to Home screen*, or Safari (iPhone)
→ Share → *Add to Home Screen*. It opens full-screen like an app.

## Local development

```bash
cd app
npm install
npm run dev     # http://localhost:3000 (API included)
```
