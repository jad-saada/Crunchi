# Crunchi app: setup guide

## Try it now: demo mode
Until `public/js/config.js` is filled in, the app runs in **demo mode**: everything works, but data is saved only on the device you're using, and the login code appears on screen instead of on WhatsApp.
- App: `https://jad-saada.github.io/Crunchi/`
- Admin: `https://jad-saada.github.io/Crunchi/admin.html` (in demo, any number can log in as admin)
- Open both in the same browser to watch orders arrive live in the admin panel.

To publish on **Vercel** (recommended): go to vercel.com › Add New › Project › import the `Crunchi` GitHub repo › leave every setting as is › **Deploy**. `vercel.json` tells Vercel to serve the `public/` folder; no build step. Every push to `main` redeploys automatically, and you can add your own domain under Project › Settings › Domains.

If you use Vercel for hosting, you still use Firebase for login, orders and data (steps below). Skip `firebase deploy --only hosting`: run `firebase deploy --only functions,firestore,storage`.
In Firebase › Authentication › Settings › **Authorized domains**, add your Vercel domain (e.g. `crunchi.vercel.app`).

To publish on GitHub Pages instead: repo **Settings › Pages › Source: GitHub Actions**. The included workflow deploys `public/` on every push to `main`.

## What's inside

| Part | Where | What it does |
|---|---|---|
| Customer app | `public/index.html` | Menu, build-your-own, offers, cart. Customers log in with a WhatsApp code to order. Each customer gets a member ID (`CR-00001`), a QR member card, points, rewards, a birthday treat and their order history. |
| Admin panel | `public/admin.html` (your-site/admin.html) | Live orders with a sound alert; edit menu, prices, photos, sections, builder, offers (with dates), shop info, colours, open/closed, announcement, loyalty points and rewards. Customer list with search, QR scanner, add/redeem points, CSV export. Sales dashboard. |
| Backend | `functions/` + rules | WhatsApp login codes, member IDs, admin access, daily birthday WhatsApp message, security rules. |

Everything runs on **Firebase** (Google). The free tier covers a shop your size, but Cloud Functions need the **Blaze** plan, which means adding a card. You pay only above the free limits; set a budget alert of $5.

---

## Step 1: Create the Firebase project (15 min)
1. Go to console.firebase.google.com, click **Add project** and name it `crunchi`.
2. Upgrade to **Blaze** (bottom left), then set a budget alert.
3. **Build › Firestore Database › Create** (location `eur3` or `europe-west1`).
4. **Build › Storage › Get started** (for menu photos).
5. **Build › Authentication › Get started**. No sign-in provider needs to be switched on; the app uses its own WhatsApp login.
6. **Project settings › Your apps › Web (</>)**: register the app, copy the config into `public/js/config.js`, and put the project ID in `.firebaserc`.
7. **Project settings › Service accounts**: this account needs the **Service Account Token Creator** role (Google Cloud › IAM, on `<project-id>@appspot.gserviceaccount.com` or the default compute service account). Without it, login fails with "signBlob" errors.

## Step 2: WhatsApp login codes (Meta, 1–3 days for approval)
1. Go to business.facebook.com and create or verify your **Meta Business** account.
2. Go to developers.facebook.com, then **Create app › Business › add WhatsApp**.
3. Add your business number. It can't be the same number active in the normal WhatsApp app. Use a second SIM, or move the number to the API.
4. **WhatsApp Manager › Message templates › Create**:
   - Category: **Authentication**. Name: `crunchi_login`. Language: English. Add the **Copy code** button.
   - Optional birthday template, category **Marketing**, named `crunchi_birthday`. Body example: `Happy birthday {{1}}! Your free classic crepe is waiting at Crunchi today.`
5. Create a **System user** in Business settings with a **permanent token** that has `whatsapp_business_messaging` permission.
6. Copy the **Phone number ID** (not the phone number itself).

While Meta reviews, you can test with `LOG_CODES=true`. Codes then appear in Firebase › Functions › Logs instead of on WhatsApp. **Set it back to false before launch.**

## Step 3: Deploy (on a computer, 20 min)
```bash
npm install -g firebase-tools
firebase login
cd crunchi-app
cp functions/.env.example functions/.env      # fill in WA_PHONE_ID, ADMIN_PHONES, etc.
firebase functions:secrets:set WA_TOKEN       # paste the permanent WhatsApp token
cd functions && npm install && cd ..
firebase deploy
```
Your app is live at `https://<project-id>.web.app`, and the admin panel at `https://<project-id>.web.app/admin.html`.

## Step 4: First-time setup in the admin panel
1. Open `/admin.html` and log in with a number listed in `ADMIN_PHONES`.
2. Go to **Settings › Load default menu**. This fills in today's Crunchi menu, builder and combos.
3. Go to **Menu**, add photos to each item and check prices.
4. Go to **Settings**, set points per $1 and your rewards.

Adding another admin: add their number to `ADMIN_PHONES` in `functions/.env`, run `firebase deploy --only functions`, and they log out and in again.

## Step 5: App stores
- **Android / Google Play:** paste your web.app link into pwabuilder.com › Package for stores › Android. Upload the `.aab` to Google Play Console ($25 once). Put the `assetlinks.json` PWABuilder gives you at `public/.well-known/assetlinks.json` and deploy again.
- **iPhone:** customers use Safari › Share › **Add to Home Screen**. Apple often rejects website-wrapper apps; a native iOS app would be a separate project.
- Custom domain: Firebase › Hosting › Add custom domain.

## Day-to-day
- Keep **admin.html › Orders** open on the counter tablet during opening hours. New orders beep.
- **Complete + points** gives the customer points automatically (once per order).
- At the counter: **Customers › Scan member card** to find a customer, then add or redeem points or mark the birthday treat as used.
- Closing early or sold out: **Settings › Open for orders** off, or **Menu › Hide** on an item.

## Things to know
- The order total is calculated on the customer's phone. You see every item in the order, so check large or odd orders before completing them.
- Each new WhatsApp login code costs a small Meta fee per message (authentication rate for Lebanon). Customers stay logged in, so it's usually one code per phone.
- After changing files, bump `crunchi-v3` in `public/sw.js` so installed apps update.
