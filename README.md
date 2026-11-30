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

## Try it now: demo mode
While `public/js/config.js` is not filled in, the app runs as a **demo**: everything works, but data is saved only on the device you're using.
- The **first account registered on a device becomes the admin** (demo only).
- One browser holds one login at a time, so to test customer and admin together, use two different browsers.

## Host it on Vercel
vercel.com › Add New › Project › import `jad-saada/Crunchi` › Deploy. No settings needed (`vercel.json` serves `public/`). Every push redeploys.

## Go live: real accounts for all customers (Firebase, about 45 minutes)
1. console.firebase.google.com › **Add project** `crunchi` › upgrade to **Blaze** and set a $5 budget alert. The free tier covers a shop this size.
2. **Authentication › Get started › Email/Password › Enable.** The app turns phone numbers into logins behind the scenes; customers only ever see their phone number.
3. **Firestore Database › Create** (europe-west1). **Storage › Get started.**
4. **Project settings › Your apps › Web**: copy the config into `public/js/config.js`, and the project ID into `.firebaserc`.
5. **Authentication › Settings › Authorized domains**: add your Vercel domain.
6. On a computer:
   ```bash
   npm install -g firebase-tools && firebase login
   cp functions/.env.example functions/.env    # put your number in ADMIN_PHONES
   firebase functions:secrets:set WA_TOKEN     # type: none  (unless you use the WhatsApp API, below)
   cd functions && npm install && cd ..
   firebase deploy --only functions,firestore,storage
   git add -A && git commit -m "Connect Firebase" && git push   # Vercel redeploys
   ```
7. Open the app and **register with the number you put in `ADMIN_PHONES`**. You become admin automatically.
8. Open `/admin.html` › **Settings › Load default menu**, then add photos and check prices.

## Optional: automatic WhatsApp alerts (no customer tap needed)
This needs the WhatsApp Business **Cloud API** (Meta Business verification, a dedicated number, and an approved *utility* template). Set `WA_PHONE_ID`, `SHOP_WHATSAPP` and `WA_ORDER_TEMPLATE` in `functions/.env`, and the real token with `firebase functions:secrets:set WA_TOKEN`. A birthday template (`WA_BIRTHDAY_TEMPLATE`) works the same way.

## Security built in
- Menu, offers and settings can be changed only by admins (checked by the server, not just hidden in the app).
- A customer can only read their own profile and orders. They can't change their points or member ID, and can set their birthday only once.
- Only registered members can order, post, like or comment. Customer posts can't be "official" or pinned, and are held for approval if that's switched on.
- Photos are limited to 3 MB and resized before upload.

## Notes
- Order totals are calculated on the customer's phone. You see every item, so check large or odd orders before completing them.
- After changing files, bump the version in `public/sw.js` so installed apps update.
