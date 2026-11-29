// Crunchi backend: member IDs, owner/admin setup, password resets, optional WhatsApp messages.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

const ADMIN_PHONES = defineString('ADMIN_PHONES');                    // owner numbers, e.g. +96170628318
// Optional WhatsApp Cloud API (leave WA_TOKEN as "none" to switch off automatic messages)
const WA_TOKEN = defineSecret('WA_TOKEN');
const WA_PHONE_ID = defineString('WA_PHONE_ID', { default: '' });
const WA_LANG = defineString('WA_LANG', { default: 'en' });
const SHOP_WHATSAPP = defineString('SHOP_WHATSAPP', { default: '' });   // where new-order alerts go
const WA_ORDER_TEMPLATE = defineString('WA_ORDER_TEMPLATE', { default: '' });
const WA_BIRTHDAY_TEMPLATE = defineString('WA_BIRTHDAY_TEMPLATE', { default: '' });

const digits = s => String(s || '').replace(/\D/g, '');
const waOn = () => WA_TOKEN.value() && WA_TOKEN.value() !== 'none' && WA_PHONE_ID.value();

async function sendWhatsApp(to, template, params) {
  const res = await fetch(`https://graph.facebook.com/v20.0/${WA_PHONE_ID.value()}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WA_TOKEN.value()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: digits(to), type: 'template', template: { name: template, language: { code: WA_LANG.value() }, components: [{ type: 'body', parameters: params.map(t => ({ type: 'text', text: String(t).slice(0, 1000) })) }] } })
  });
  if (!res.ok) logger.error('WhatsApp send failed', res.status, await res.text());
}

// New account: check the phone matches the login, give the next member ID, make the owner an admin.
exports.onCustomerCreated = onDocumentCreated('customers/{uid}', async (event) => {
  const uid = event.params.uid; const data = event.data.data();
  const user = await admin.auth().getUser(uid).catch(() => null);
  const loginPhone = user && user.email ? '+' + user.email.split('@')[0] : '';
  if (!user || digits(loginPhone) !== digits(data.phone)) { logger.warn('Profile phone does not match login, removing', uid); await event.data.ref.delete(); return; }
  await db.runTransaction(async (t) => {
    const ctrRef = db.collection('counters').doc('members');
    const ctr = await t.get(ctrRef);
    const next = ctr.exists ? ctr.get('next') : 1;
    t.set(ctrRef, { next: next + 1 }, { merge: true });
    t.update(event.data.ref, { memberId: 'CR-' + String(next).padStart(5, '0'), points: 0, birthdayUsedYear: 0 });
  });
  const owners = (ADMIN_PHONES.value() || '').split(',').map(digits).filter(Boolean);
  if (owners.includes(digits(data.phone))) await db.collection('admins').doc(uid).set({ phone: data.phone, name: data.name || '', addedAt: admin.firestore.FieldValue.serverTimestamp() });
});

// Admin sets a new password for a customer who forgot theirs.
exports.adminSetPassword = onCall(async (req) => {
  if (!req.auth || !(await db.collection('admins').doc(req.auth.uid).get()).exists) throw new HttpsError('permission-denied', 'Admins only.');
  const { uid, password } = req.data || {};
  if (!uid || String(password || '').length < 6) throw new HttpsError('invalid-argument', 'Password must be at least 6 characters.');
  await admin.auth().updateUser(uid, { password: String(password) });
  return { ok: true };
});

// Optional: WhatsApp alert to the shop for every new order (needs an approved utility template).
// Template body example: New order {{1}} from {{2}} ({{3}}): {{4}} Total {{5}}
exports.onOrderCreated = onDocumentCreated({ document: 'orders/{id}', secrets: [WA_TOKEN] }, async (event) => {
  if (!waOn() || !WA_ORDER_TEMPLATE.value() || !SHOP_WHATSAPP.value()) return;
  const o = event.data.data();
  const items = (o.items || []).map(x => `${x.q}x ${x.name}`).join(', ');
  await sendWhatsApp(SHOP_WHATSAPP.value(), WA_ORDER_TEMPLATE.value(), ['#' + event.params.id.slice(-5).toUpperCase(), o.name || '', o.memberId || '', `${items} · ${o.mode}${o.address ? ' to ' + o.address : ''}`, '$' + Number(o.total || 0).toFixed(2)]);
});

// Optional: birthday message every day at 10:00 Beirut time.
exports.birthdayMessages = onSchedule({ schedule: '0 10 * * *', timeZone: 'Asia/Beirut', secrets: [WA_TOKEN] }, async () => {
  if (!waOn() || !WA_BIRTHDAY_TEMPLATE.value()) return;
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Beirut' }));
  const mmdd = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const snap = await db.collection('customers').where('birthday', '==', mmdd).get();
  for (const d of snap.docs) await sendWhatsApp(d.get('phone'), WA_BIRTHDAY_TEMPLATE.value(), [d.get('name') || 'friend']);
});
