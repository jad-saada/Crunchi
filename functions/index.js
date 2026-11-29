// Crunchi backend: WhatsApp login codes, member IDs, birthday messages.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const crypto = require('crypto');

admin.initializeApp();
const db = admin.firestore();
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

// Set these with: firebase functions:secrets:set WA_TOKEN   (and the .env file for the rest)
const WA_TOKEN = defineSecret('WA_TOKEN');                 // WhatsApp Cloud API permanent token
const WA_PHONE_ID = defineString('WA_PHONE_ID');           // WhatsApp phone number ID (not the phone number)
const WA_LOGIN_TEMPLATE = defineString('WA_LOGIN_TEMPLATE', { default: 'crunchi_login' });
const WA_LANG = defineString('WA_LANG', { default: 'en' });
const WA_BIRTHDAY_TEMPLATE = defineString('WA_BIRTHDAY_TEMPLATE', { default: '' });
const ADMIN_PHONES = defineString('ADMIN_PHONES');         // e.g. +96170628318,+9613xxxxxx
const LOG_CODES = defineString('LOG_CODES', { default: 'false' }); // 'true' only while testing before WhatsApp is approved

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const MAX_TRIES = 5;

// Accepts 70628318, 70 628 318, 0370628318, +961 70 628 318, 00961...
function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) {
    d = d.replace(/^0/, '');
    if (d.startsWith('961')) d = '+' + d; else d = '+961' + d;
  }
  if (!/^\+\d{8,15}$/.test(d)) throw new HttpsError('invalid-argument', 'Please enter a valid phone number.');
  return d;
}
const hash = (code, phone) => crypto.createHash('sha256').update(code + ':' + phone).digest('hex');
const uidFor = phone => 'p' + phone.replace(/\D/g, '');

async function sendWhatsApp(to, template, params, withCopyButton) {
  const components = [{ type: 'body', parameters: params.map(t => ({ type: 'text', text: String(t) })) }];
  if (withCopyButton) components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(params[0]) }] });
  const res = await fetch(`https://graph.facebook.com/v20.0/${WA_PHONE_ID.value()}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${WA_TOKEN.value()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: to.replace('+', ''), type: 'template',
      template: { name: template, language: { code: WA_LANG.value() }, components }
    })
  });
  if (!res.ok) {
    logger.error('WhatsApp send failed', res.status, await res.text());
    throw new HttpsError('unavailable', 'Could not send the WhatsApp code. Try again in a minute.');
  }
}

exports.sendCode = onCall({ secrets: [WA_TOKEN] }, async (req) => {
  const phone = normPhone(req.data && req.data.phone);
  const ref = db.collection('otp').doc(phone);
  const snap = await ref.get();
  if (snap.exists && Date.now() - snap.get('sentAt') < RESEND_MS) {
    throw new HttpsError('resource-exhausted', 'Please wait a minute before asking for a new code.');
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await ref.set({ hash: hash(code, phone), sentAt: Date.now(), tries: 0 });
  if (LOG_CODES.value() === 'true') logger.warn(`TEST MODE login code for ${phone}: ${code}`);
  else await sendWhatsApp(phone, WA_LOGIN_TEMPLATE.value(), [code], true);
  return { phone };
});

exports.verifyCode = onCall(async (req) => {
  const phone = normPhone(req.data && req.data.phone);
  const code = String((req.data && req.data.code) || '').trim();
  const ref = db.collection('otp').doc(phone);
  const snap = await ref.get();
  if (!snap.exists || Date.now() - snap.get('sentAt') > CODE_TTL_MS) throw new HttpsError('deadline-exceeded', 'Code expired. Ask for a new one.');
  if (snap.get('tries') >= MAX_TRIES) throw new HttpsError('resource-exhausted', 'Too many tries. Ask for a new code.');
  if (snap.get('hash') !== hash(code, phone)) {
    await ref.update({ tries: admin.firestore.FieldValue.increment(1) });
    throw new HttpsError('permission-denied', 'Wrong code.');
  }
  await ref.delete();

  const uid = uidFor(phone);
  const custRef = db.collection('customers').doc(uid);
  await db.runTransaction(async (t) => {
    const c = await t.get(custRef);
    if (c.exists) return;
    const ctrRef = db.collection('counters').doc('members');
    const ctr = await t.get(ctrRef);
    const next = (ctr.exists ? ctr.get('next') : 1);
    t.set(ctrRef, { next: next + 1 }, { merge: true });
    t.set(custRef, {
      memberId: 'CR-' + String(next).padStart(5, '0'),
      phone, name: '', birthday: '', points: 0, birthdayUsedYear: 0,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });

  const admins = (ADMIN_PHONES.value() || '').split(',').map(s => s.trim()).filter(Boolean).map(p => { try { return normPhone(p); } catch (e) { return ''; } });
  const isAdmin = admins.includes(phone);
  const token = await admin.auth().createCustomToken(uid, { admin: isAdmin, phone });
  return { token, isAdmin };
});

// Every day at 10:00 Beirut time: send a WhatsApp birthday message (if a template is set).
exports.birthdayMessages = onSchedule({ schedule: '0 10 * * *', timeZone: 'Asia/Beirut', secrets: [WA_TOKEN] }, async () => {
  const tpl = WA_BIRTHDAY_TEMPLATE.value();
  if (!tpl) return;
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Beirut' }));
  const mmdd = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const snap = await db.collection('customers').where('birthday', '==', mmdd).get();
  for (const d of snap.docs) {
    try { await sendWhatsApp(d.get('phone'), tpl, [d.get('name') || 'friend'], false); }
    catch (e) { logger.error('Birthday message failed for', d.id); }
  }
});
