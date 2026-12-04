# Crunchi app

Customer app + admin panel + community wall for Crunchi (Beverages & Sweets).

## What it does

**Customers (`index.html`)**
- Anyone can browse the menu, offers, build-your-own and community, with no account.
- To order, post, like or comment, they **register once** with name, phone number (their username), password, an optional birthday, and agreement to the terms.
- Each customer gets a **member ID** (`CR-00001`…), a QR member card, points, rewards, a birthday treat, order history with live status, and reorder.
- After ordering, the order is saved and the customer taps **Send to Crunchi on WhatsApp**: the full order (number, member ID, items, total, address) arrives in your WhatsApp.
- Customers can change their password. If they forget it, they message you on WhatsApp and you set a new one in admin.

**New in this version**
- **Arabic:** the عربي/English button switches the whole app, right to left. Names use `English / عربي`; longer texts have an Arabic box in admin.
- **Payment:** Cash and/or **Whish Money**. Whish shows your number, name and instructions; the customer can add their transaction number. Admin marks orders paid.
- **Delivery & pricing:** delivery areas with a fee each, and a minimum order. The total includes delivery, and points are earned on items only.
- **Opening hours:** a weekly schedule in Beirut time. The app closes for orders automatically and says when it reopens, and the "Taking orders" switch pauses ordering anytime.
- **Referrals:** each member shares their member ID or invite link. When the friend's first order is completed, both get points (amounts set in admin).
- **Post of the month:** award a community post, which pins it with a badge and gives the author points.
- **Review requests:** after an order is completed, the customer is asked to rate it (1–5 stars + comment) and can share it on the wall. Admin › Community › Order reviews shows all ratings and the average.

**Admin (`admin.html`)**: log in with your app phone and password.
- **Orders:** live list with a sound alert; preparing → ready → **Complete + points**; one-tap "your order is ready" WhatsApp message.
- **Menu:** items, prices, sizes, flavors, photos, sections, build-your-own, hide or show items.
- **Offers:** with start and end dates.
- **Community:** approve or hide customer posts, delete, pin, reply as Crunchi, and **post as Crunchi** (news, photos, offers with an "Add to order" button).
- **Customers:** search, scan the member QR, add or redeem points, birthday treat, set a new password, export CSV.
- **Settings:** shop info, open/closed, announcement bar, colours, points and rewards, birthday offer, community on/off and approval, registration terms, **admins**.

## Backend: Supabase (live)
The app runs on the Supabase project **Crunchi** (`lzedaryvcgqbivzwyese`):
- **Accounts:** phone number + password. Registration goes through the `register` server function, which creates the login without email confirmation, gives the next member ID, and makes owner numbers admins.
- **Database:** one table per collection (`settings, items, offers, customers, orders, posts, comments, feedback, admins, counters`) protected by row-level security and guard triggers. See `supabase/migrations/`.
- **Live updates:** Supabase Realtime. New orders appear in admin instantly.
- **Photos:** the public `media` bucket. Admins upload anywhere; members only in their own `posts/` folder.
- **Owner numbers:** the `owner_phones` table (see Supabase; not listed here). Registering with that number makes you admin. Add more admins later from Admin › Settings › Admins.
- **Forgot password:** members with a verified email reset it themselves: Log in › "Reset by email" › a 6-digit code goes to their email › they choose a new password (`password-reset` function; needs the Resend secrets below). Everyone else messages you on WhatsApp, and you set a new one in Admin › Customers (`admin-set-password` function).

Add `?demo` to the address (e.g. `index.html?demo`) to try the on-device demo without touching real data.

## Optional email verification (+points)
Members log in with their **phone + password**; email is an optional extra. In My Crunchi they can verify an email (6-digit code) and get bonus points once. Turn it on in Admin › Settings › Loyalty after connecting email sending:
1. Get a domain (e.g. `crunchi-lb.com`) and create a free **Resend** account (3,000 emails/month, 100/day).
2. In Resend, add the domain and put the DNS records it gives you at your domain provider. Wait for "Verified", then create an **API key**.
3. Supabase › Edge Functions › Secrets: add `RESEND_API_KEY` (the key) and `EMAIL_FROM` (e.g. `Crunchi <hello@crunchi-lb.com>`).
4. Admin › Settings › Loyalty › tick "Ask members to verify their email" › Save.

## Photos
Menu, combo and builder photos are free stock photos from **Pexels** (free for commercial use, no credit required; not allowed as part of a logo or trademark). They're copied into the Supabase `media` bucket under `catalog/`, so the app doesn't depend on Pexels. Replace any of them with your own product photos in Admin › Menu / Offers (Photo › upload).

## Hosting (Vercel)
vercel.com › Add New › Project › import `jad-saada/Crunchi` › Deploy. `vercel.json` serves `public/`; every push redeploys.

## Security tested
Checked inside the database (and rolled back): visitors can browse but not edit or order; customers can't give themselves points, fake completed orders, post as Crunchi, fake likes, or review an order before it's completed; admins can complete orders, give points, edit prices and moderate.

## Notes
- Order totals are calculated on the customer's phone. You see every item, so check large or odd orders before completing them.
- After changing files, bump the version in `public/sw.js` so installed apps update.
- The Supabase project is in Sydney. If pages feel slow from Lebanon, a new project in Frankfurt (eu-central-1) would be faster; the migration files recreate everything.

## Counter (POS) — `pos.html`

Replaces the old till. Counter sales go into the same `orders` table (`source: "pos"`), so the dashboard, reports, customer history and points stay in one place. All money rules (totals, discount limit, cash check, points, rewards, drawer maths) run in the database functions `pos_*` (migration `004_pos.sql`), not in the browser.

**Set up once**
1. Admin → Settings → **Counter (POS)**: exchange rate, LBP rounding, cashier discount limit, receipt header/footer.
2. Each cashier registers in the app, then Admin → Settings → **Staff** → add by phone. Disable them there when they leave.
3. On the counter laptop/tablet open `https://<your-site>/pos.html` in Chrome and log in. Install it (⋮ → Install / Add to Home screen) so it opens like an app.
4. Receipt printer: install its driver and set it as the **default printer**, paper 80 mm, margins none. To print without the dialog, start Chrome with `--kiosk-printing` (Windows: add it to the shortcut target).
5. Cash drawer: plug it into the printer and enable "open cash drawer" in the printer driver settings (most thermal printers have this), so it opens on every receipt.

**Daily use**: Open shift (count the drawer) → sell → Shift → enter counted USD and LBP → Close shift (prints the Z report). Owner sees everything in Admin → **Reports** (CSV export for the accountant).

**No internet**: sales keep working and are saved on the device, then sync automatically (the top pill shows how many are waiting). Opening/closing a shift, member lookup and cancelling need internet. Don't clear the browser data on the counter device while sales are waiting.

## Stock & costs (Admin → Stock)

1. **Ingredients**: add what you buy (Nutella in g, milk in ml, cups in pcs) with a "warn me at" level.
2. **Receive stock** each time you buy: quantity + total paid. The average cost updates itself.
3. **Recipes & costs**: for each item (and each size / flavor, builder base / flavor / topping, offer) list what it uses. You see the cost and margin live.
4. From then on, every **completed** sale (counter or app) deducts stock automatically (database trigger `orders_stock`) and stores its ingredient cost (`cogs`). Cancelling a completed sale puts the stock back. Low stock sends you a 🔔 notification.
5. **Waste / adjust** and **Stock count** keep the system matching the shelves. Everything is in **History**.
Reports show ingredient cost and gross profit (sales without a recipe count as $0 cost).

## Expenses, profit & sold out

- **Admin → Expenses**: rent, salaries, generator, etc. (USD or LBP, converted at the day's rate). Cash taken from the drawer at the counter (☰ → *Paid out from drawer*) lands here too and is subtracted from the expected cash at closing.
- **Reports → Profit & loss**: sales − ingredient cost = gross profit − expenses = **net profit**.
- **Sold out**: at the counter ☰ → *Mark items sold out*, tap items to switch them off/on. The app shows "Sold out" and the database refuses app orders for them. Optional (Settings → Counter): mark items sold out automatically when a recipe ingredient reaches 0.
- Cashiers can log **waste** from the counter (☰ → *Log waste*).

## Tests — run after every change

- **Money & stock rules (real database, nothing saved):** paste `tests/db/money_rules.sql` into the Supabase SQL editor and run it. Expected result: `CRUNCHI TESTS PASSED (30 checks, rolled back)`. Any other message names the rule that broke. It covers counter sales, LBP change, points, discount limits, duplicates, offline resend, cancellations, stock and rewards, paid-outs, waste, online orders completed at the counter, the cash-up maths, sold-out, and that customers can't reach staff functions or private data.
- **Screens (demo mode, nothing leaves the browser):** `pip install playwright && playwright install chromium`, then `python3 tests/ui/test_demo.py` → `6/6 passed`. Covers a counter sale with member points and change, underpaid cash, an internet cut and sync, an online order arriving (banner, ticket, completion, points), the cash-up with Z report, and every admin tab loading.

## Error monitoring

Unexpected errors on customers' phones, the counter and admin are reported automatically (no personal data, max 5 per page visit, duplicates merged). See **Admin → Settings → App errors**.

## Customer order updates

Customers get a 🔔 notification (and a phone alert if they turned them on) when their order is being prepared, ready / on its way, or cancelled. Admin's Orders tab and the counter use the same server rule (`pos_order_action`) for status, points, referral bonus and stock.

## Drivers, promotions, ratings, backups (Dec 2026)
- **Drivers**: Admin → Settings → Counter → Drivers (name, phone). On the counter, a delivery order goes "🛵 Out for delivery" with a driver; the customer gets "on its way". ☰ → Drivers shows what each driver is carrying and today's deliveries. Reports show deliveries and fees per driver.
- **Promo codes**: Admin → Promotions. Checked and calculated by the server (`orders_promo` trigger, `check_promo`), applied to items only, points on the amount after discount. Codes live in the owner-only `promos` table.
- **"We miss you"**: Admin → Promotions. Daily at 15:00 Beirut (`crunchi-winback` cron) to customers with no order in X days; optional promo code.
- **Ratings**: ~1 hour after completion (`crunchi-ratings` cron, every 10 min, only 10:00–23:00). Opens the existing rating box in the app; ratings ≤3 alert the owner. Read them in Community → Order reviews.
- **Receipt language**: Admin → Settings → Counter → English / Arabic / both.
- **Backups**: weekly snapshot (Sunday 04:00 Beirut, last 8 kept) in `private.backups`; download in Admin → Settings → Backups. Download one monthly for an off-site copy.
- **Suppliers** (Admin → Suppliers): supplier list, "Record purchase" (ingredient lines go into Stock via `stock_receive`; other lines become Expenses), paid now / on credit / part, "Pay a supplier" (USD or LBP), per-supplier statement with running balance + CSV. Server: `supplier_purchase`, `supplier_payment` (owner only, duplicate-safe). Tables `suppliers`, `supplier_moves` are in the weekly backup.

## Mini games (Dec 2026)
- **Games** section in the customer app (nav link "Games / ألعاب"): Topping Rush (catch toppings, dodge chillies), Pancake Tower (tap to stack), Flavor Match (memory pairs). English + Arabic, no login needed.
- Code: `public/js/games.js`. Best scores stay on the customer's phone (localStorage `crunchiGameBest`); nothing is written to the database and no points are given.
- End screen: "Challenge a friend on WhatsApp" shares the score with a link to `#games`, and "Hungry now?" jumps to the menu.
- Turn off in Admin → Settings → Community & registration → "Show the mini games" (`settings/site.gamesEnabled`).
