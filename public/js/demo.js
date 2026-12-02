// On-device demo backend: the same functions the app uses from Firebase, saved in this browser.
// Open the app and admin.html in two tabs of the same browser to see orders and posts arrive live.
import { DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS } from './defaults.js';
import { normPhone, shrinkImage } from './util.js';

const KEY = 'crunchiDemoDB5', UKEY = 'crunchiDemoUser3';
let store;
const load = () => { try { store = JSON.parse(localStorage.getItem(KEY)); } catch (e) { store = null; } };
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { console.warn('Demo storage is full'); } };
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
load();
if (!store) {
  store = { cols: { settings: { site: DEFAULT_SITE, builder: DEFAULT_BUILDER }, items: {}, offers: {}, customers: {}, orders: {}, posts: {}, admins: {}, feedback: {}, counters: { members: { next: 1 } } }, users: {} };
  DEFAULT_ITEMS.forEach(i => store.cols.items[newId()] = i);
  DEFAULT_OFFERS.forEach(o => store.cols.offers[newId()] = o);
  store.cols.posts[newId()] = { uid: 'crunchi', name: 'Crunchi', memberId: '', official: true, pinned: true, status: 'published', text: 'Welcome to the Crunchi community! Share a photo of your order, tell us what you loved, and watch here for new flavours and offers.\nأهلاً بكم في مجتمع كرانشي! شاركونا صور طلباتكم وتجاربكم، وتابعوا هنا النكهات والعروض الجديدة.', photo: '', rating: 0, likes: [], commentCount: 0, offerId: '', award: '', createdAt: { _ts: Date.now() } };
  persist();
}
const col = c => (store.cols[c] ||= {});

/* ---- values ---- */
const isTs = v => v && typeof v === 'object' && '_ts' in v;
const mkTs = ms => ({ _ts: ms, toDate() { return new Date(this._ts); }, toMillis() { return this._ts; } });
const hydrate = o => { if (!o) return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = isTs(v) ? mkTs(v._ts) : v; return r; };
const norm = v => isTs(v) ? v._ts : v;
function applyData(prev, data) {
  const out = { ...(prev || {}) };
  for (const [k, v] of Object.entries(data)) {
    if (v && v.__sts) out[k] = { _ts: Date.now() };
    else if (v && v.__inc !== undefined) out[k] = (Number(out[k]) || 0) + v.__inc;
    else if (v && v.__union) out[k] = [...new Set([...(out[k] || []), ...v.__union])];
    else if (v && v.__remove) out[k] = (out[k] || []).filter(x => !v.__remove.includes(x));
    else if (isTs(v)) out[k] = { _ts: v._ts };
    else out[k] = JSON.parse(JSON.stringify(v));
  }
  return out;
}

/* ---- refs + queries (paths like posts/abc/comments) ---- */
export const db = { demo: true };
const doc = (a, ...segs) => a && a.type === 'col' ? { type: 'doc', col: a.col, id: newId() } : { type: 'doc', col: segs.slice(0, -1).join('/'), id: segs[segs.length - 1] };
const collection = (_db, ...segs) => ({ type: 'col', col: segs.join('/'), cons: [] });
const where = (f, op, v) => ({ k: 'where', f, op, v });
const orderBy = (f, dir = 'asc') => ({ k: 'order', f, dir });
const limit = n => ({ k: 'limit', n });
const query = (c, ...cons) => ({ type: 'col', col: c.col, cons: [...c.cons, ...cons] });
const docSnap = (c, id) => { const d = col(c)[id]; return { id, ref: { type: 'doc', col: c, id }, exists: () => !!d, data: () => hydrate(d), get: f => hydrate(d)?.[f] }; };
function run(q) {
  let rows = Object.entries(col(q.col)).map(([id, d]) => ({ id, d }));
  for (const c of q.cons) {
    if (c.k === 'where') rows = rows.filter(({ d }) => { const a = norm(d[c.f]), b = norm(c.v); return c.op === '==' ? a === b : c.op === 'in' ? b.includes(a) : c.op === '>=' ? a >= b : c.op === '<=' ? a <= b : c.op === 'array-contains' ? (a || []).includes(b) : true; });
    if (c.k === 'order') rows.sort((x, y) => { const a = norm(x.d[c.f]) ?? 0, b = norm(y.d[c.f]) ?? 0; return (a > b ? 1 : a < b ? -1 : 0) * (c.dir === 'desc' ? -1 : 1); });
    if (c.k === 'limit') rows = rows.slice(0, c.n);
  }
  const docs = rows.map(r => docSnap(q.col, r.id));
  return { docs, size: docs.length, empty: !docs.length };
}

/* ---- live listeners (also across tabs) ---- */
const listeners = new Set();
const notify = () => listeners.forEach(l => { try { l(); } catch (e) { console.error(e); } });
window.addEventListener('storage', e => { if (e.key === KEY) { load(); notify(); } if (e.key === UKEY) authNotify(); });
const commit = () => { persist(); setTimeout(notify, 0); };
function onSnapshot(ref, cb) { const l = () => cb(ref.type === 'doc' ? docSnap(ref.col, ref.id) : run(ref)); listeners.add(l); setTimeout(l, 0); return () => listeners.delete(l); }

const getDoc = async r => docSnap(r.col, r.id);
const getDocs = async q => run(q);
const getCountFromServer = async c => ({ data: () => ({ count: Object.keys(col(c.col)).length }) });
const setRaw = (r, data, opt) => { col(r.col)[r.id] = applyData(opt && opt.merge ? col(r.col)[r.id] : null, data); };
const updRaw = (r, data) => { if (!col(r.col)[r.id]) throw new Error('Not found'); col(r.col)[r.id] = applyData(col(r.col)[r.id], data); };
const setDoc = async (r, data, opt) => { setRaw(r, data, opt); commit(); };
const updateDoc = async (r, data) => { updRaw(r, data); commit(); };
function promoEval(code, uid, sub) {
  const c = String(code || '').trim().toUpperCase(), p = col('promos')[c];
  if (!p || p.active === false) return { ok: false, error: 'This code is not valid.' };
  if (p.expires && new Date().toISOString().slice(0, 10) > p.expires) return { ok: false, error: 'This code has expired.' };
  if ((p.minOrder || 0) > sub) return { ok: false, error: `This code needs an order of at least $${p.minOrder}.` };
  const used = Object.values(col('orders')).filter(o => o.promo === c && o.status !== 'cancelled');
  if (p.maxUses && used.length >= p.maxUses) return { ok: false, error: 'This code has been fully used.' };
  if ((p.perCustomer ?? 1) > 0 && used.filter(o => o.uid === uid).length >= (p.perCustomer ?? 1)) return { ok: false, error: 'You already used this code.' };
  const amt = Math.min(sub, Math.round((p.type === 'amount' ? p.value : (sub * p.value) / 100) * 100) / 100);
  return { ok: true, code: c, amount: amt, label: p.type === 'amount' ? `$${p.value} off` : `${p.value}% off` };
}
const addDoc = async (c, data) => {
  if (c.col === 'orders' && data && !['pos', 'counter'].includes(data.source)) { // same rules as the server triggers
    data = { ...data, placedAt: Date.now() };
    const st = col('settings').site || {}; if (st.requireEmail && st.emailVerifyEnabled && !((col('customers')[data.uid] || {}).emailVerified)) throw new Error('Please verify your email before ordering (My Crunchi › Email).');
    if (data.promo) { const r = promoEval(data.promo, data.uid, Number(data.subtotal) || 0); if (!r.ok) throw new Error(r.error); data = { ...data, promo: r.code, discount: r.amount, total: Math.round(((Number(data.subtotal) || 0) - r.amount + (Number(data.deliveryFee) || 0)) * 100) / 100 }; }
    else { data = { ...data }; delete data.discount; }
  }
  const r = doc(c); setRaw(r, data); commit(); return r; };
const deleteDoc = async r => { delete col(r.col)[r.id]; Object.keys(store.cols).filter(k => k.startsWith(r.col + '/' + r.id + '/')).forEach(k => delete store.cols[k]); commit(); };
const runTransaction = async (_db, fn) => { const res = await fn({ get: async r => docSnap(r.col, r.id), set: setRaw, update: updRaw }); commit(); return res; };
const writeBatch = () => { const ops = []; return { set: (r, d, o) => ops.push(() => setRaw(r, d, o)), update: (r, d) => ops.push(() => updRaw(r, d)), delete: r => ops.push(() => delete col(r.col)[r.id]), commit: async () => { ops.forEach(f => f()); commit(); } }; };
const serverTimestamp = () => ({ __sts: 1 });
const increment = n => ({ __inc: n });
const arrayUnion = (...v) => ({ __union: v });
const arrayRemove = (...v) => ({ __remove: v });
const Timestamp = { fromDate: d => mkTs(d.getTime()), now: () => mkTs(Date.now()) };
export const fs = { doc, collection, query, where, orderBy, limit, onSnapshot, getDoc, getDocs, getCountFromServer, setDoc, updateDoc, addDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, increment, arrayUnion, arrayRemove, Timestamp };

/* ---- accounts: phone number + password ---- */
export const auth = { demo: true, get currentUser() { return curUser(); } };
const authL = new Set();
const curUser = () => { try { const u = JSON.parse(localStorage.getItem(UKEY)); return u && store.users[u.phone] ? { uid: u.uid } : null; } catch (e) { return null; } };
function authNotify() { load(); const u = curUser(); authL.forEach(cb => cb(u)); }
export function onAuthStateChanged(_a, cb) { authL.add(cb); setTimeout(() => cb(curUser()), 0); return () => authL.delete(cb); }
export async function signOut() { localStorage.removeItem(UKEY); authNotify(); }
const hash = async s => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('crunchi:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };

export async function register({ phone, password, name, birthday, referredBy = '' }) {
  const p = normPhone(phone);
  if (store.users[p]) throw new Error('This phone number is already registered. Log in instead.');
  if (String(password).length < 6) throw new Error('Password must be at least 6 characters.');
  const uid = 'u' + p.replace(/\D/g, '');
  const n = col('counters').members?.next || 1; col('counters').members = { next: n + 1 };
  store.users[p] = { uid, pw: await hash(password) };
  col('customers')[uid] = { memberId: 'CR-' + String(n).padStart(5, '0'), phone: p, name, birthday: birthday || '', points: 0, birthdayUsedYear: 0, termsAccepted: true, referredBy: String(referredBy).slice(0, 12), referralDone: false, createdAt: { _ts: Date.now() } };
  if (!Object.keys(col('admins')).length) col('admins')[uid] = { phone: p, name, addedAt: { _ts: Date.now() } }; // demo: the first account becomes the owner/admin
  persist(); localStorage.setItem(UKEY, JSON.stringify({ uid, phone: p })); authNotify(); notify();
}
export async function login(phone, password) {
  const p = normPhone(phone); const u = store.users[p];
  if (!u || u.pw !== await hash(password)) throw new Error('Wrong phone number or password.');
  localStorage.setItem(UKEY, JSON.stringify({ uid: u.uid, phone: p })); authNotify();
}
export async function changePassword(oldPw, newPw) {
  const me = JSON.parse(localStorage.getItem(UKEY) || 'null'); const u = me && store.users[me.phone];
  if (!u || u.pw !== await hash(oldPw)) throw new Error('Your current password is wrong.');
  if (String(newPw).length < 6) throw new Error('Password must be at least 6 characters.');
  u.pw = await hash(newPw); persist();
}
export async function adminSetPassword(uid, password) {
  const p = Object.keys(store.users).find(k => store.users[k].uid === uid);
  if (!p) throw new Error('Customer not found.');
  if (String(password).length < 6) throw new Error('Password must be at least 6 characters.');
  store.users[p].pw = await hash(password); persist();
}
let emailPending = null;
export async function emailVerify(action, payload = {}) {
  load(); const me = curUser(); if (!me) throw new Error('Please log in again.');
  const c = col('customers')[me.uid]; const site = col('settings').site || {};
  if (!site.emailVerifyEnabled) throw new Error("Email verification isn't switched on yet.");
  if (action === 'send') {
    const email = String(payload.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Please enter a valid email address.');
    emailPending = { email, code: String(Math.floor(100000 + Math.random() * 900000)) };
    setTimeout(() => { const t = document.getElementById('toast'); if (t) { t.textContent = 'Demo email code: ' + emailPending.code; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 5000); } }, 50);
    return { ok: true };
  }
  if (!emailPending || String(payload.code).trim() !== emailPending.code) throw new Error('Wrong code.');
  const bonus = c.emailBonusGiven ? 0 : Number(site.emailBonusPoints) || 0;
  Object.assign(c, { email: emailPending.email, emailVerified: true, emailBonusGiven: true, points: (Number(c.points) || 0) + bonus });
  emailPending = null; commit(); return { ok: true, bonus };
}
let resetPending = null;
export async function resetPassword(action, payload = {}) {
  load(); const p = normPhone(payload.phone); const u = store.users[p]; const c = u && col('customers')[u.uid];
  if (!c || !c.emailVerified || !c.email) throw new Error('No verified email on this account. Please message us on WhatsApp to reset your password.');
  if (action === 'send') {
    resetPending = { p, code: String(Math.floor(100000 + Math.random() * 900000)) };
    setTimeout(() => { const t = document.getElementById('toast'); if (t) { t.textContent = 'Demo email code: ' + resetPending.code; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 5000); } }, 50);
    const [a, d] = c.email.split('@'); return { ok: true, email: a[0] + '***@' + d };
  }
  if (String(payload.password || '').length < 6) throw new Error('Password must be at least 6 characters.');
  if (!resetPending || resetPending.p !== p || String(payload.code).trim() !== resetPending.code) throw new Error('Wrong code.');
  u.pw = await hash(payload.password); resetPending = null; persist(); return { ok: true };
}
// ---- Counter (POS) — same rules as the live database functions, for the demo ----
const r2 = n => Math.round(n * 100) / 100;
const num = (o, k) => Math.max(Number(o && o[k]) || 0, 0);
const isAdminU = uid => !!col('admins')[uid];
const isStaffU = uid => isAdminU(uid) || (col('staff')[uid] && col('staff')[uid].active !== false);
const staffName = uid => (col('staff')[uid] || {}).name || (col('customers')[uid] || {}).name || 'Owner';
const openShiftOf = uid => Object.entries(col('shifts')).find(([, x]) => x.staffId === uid && x.status === 'open');
const shiftSummary = id => {
  const sh = col('shifts')[id] || {}; const os = Object.values(col('orders')).filter(o => o.shiftId === id).map(o => o.source === 'pos' ? o : { ...o, payment: { method: (o.settle || {}).method || o.payment, cashIn: (o.settle || {}).cashIn, changeOut: (o.settle || {}).changeOut } });
  const ok = os.filter(o => o.status === 'completed'), bad = os.filter(o => o.status === 'cancelled'); const sum = (a, f) => a.reduce((t, o) => t + f(o), 0);
  const byMethod = {}; ok.forEach(o => { const k = o.payment.method; byMethod[k] = byMethod[k] || { total: 0, count: 0 }; byMethod[k].total = r2(byMethod[k].total + o.total); byMethod[k].count++; });
  const cin = { usd: sum(ok, o => num(o.payment.cashIn, 'usd')), lbp: sum(ok, o => num(o.payment.cashIn, 'lbp')) }, cout = { usd: sum(ok, o => num(o.payment.changeOut, 'usd')), lbp: sum(ok, o => num(o.payment.changeOut, 'lbp')) };
  const po = Object.values(col('expenses')).filter(e => e.shiftId === id && e.paidFrom === 'drawer'); const pu = { usd: sum(po, e => e.currency === 'USD' ? e.amount : 0), lbp: sum(po, e => e.currency === 'LBP' ? e.amount : 0), count: po.length };
  const onl = ok.filter(o => o.source !== 'pos');
  return { paidOut: pu, online: { count: onl.length, total: r2(sum(onl, o => o.total)) }, sales: ok.length, gross: r2(sum(ok, o => o.subtotal ?? o.total)), discounts: r2(sum(ok, o => (o.discount || {}).amount || 0)), net: r2(sum(ok, o => o.total)), byMethod, cashIn: cin, changeOut: cout,
    voids: bad.length, voidTotal: r2(sum(bad, o => o.total)), expected: { usd: r2(num(sh.opening, 'usd') + cin.usd - cout.usd - pu.usd), lbp: num(sh.opening, 'lbp') + cin.lbp - cout.lbp - pu.lbp } };
};
const usage = lines => { const R = (col('recipes').all || {}), u = {}; const add = (rec, q) => (Array.isArray(rec) ? rec : []).forEach(e => { if (e.ing && Number(e.qty)) u[e.ing] = (u[e.ing] || 0) + Number(e.qty) * q; });
  (lines || []).forEach(l => { const f = l.ref, q = l.q || 1; if (!f) return; const it = ((R.items || {})[f.id]) || {}, b = R.builder || {};
    if (f.k === 'i') { add(it.base, q); if (f.size) add((it.sizes || {})[f.size], q); if (f.flavor) add((it.flavors || {})[f.flavor], q); }
    if (f.k === 'b') { add((b.bases || {})[f.base], q); if (f.flavor) add((b.flavors || {})[f.flavor], q); (f.tops || []).forEach(t => add((b.toppings || {})[t], q)); }
    if (f.k === 'o') add((R.offers || {})[f.id], q);
    if (f.k === 'r') add((R.rewards || {})[f.label], q); }); return u; };
const move = (ing, delta, type, ref, note, unitCost) => { const i = col('ingredients')[ing]; if (!i) return 0; const before = Number(i.stock) || 0; i.stock = Math.round((before + delta) * 1000) / 1000;
  const c = unitCost ?? (Number(i.cost) || 0); col('stock_moves')[newId()] = { ing, ingName: i.name, unit: i.unit, delta, after: i.stock, unitCost: c, type, ref: ref || '', note: note || '', by: staffName((curUser() || {}).uid), at: { _ts: Date.now() } };
  return Math.abs(delta) * c; };
const applyStock = (id, o) => { let cogs = 0; for (const [ing, q] of Object.entries(usage(o.items))) cogs += move(ing, -q, 'sale', id, o.receiptNo || 'Order'); o.stockApplied = true; o.cogs = Math.round(cogs * 100) / 100; };
const returnStock = (id, o) => { const sums = {}; Object.values(col('stock_moves')).filter(m => m.ref === id).forEach(m => { sums[m.ing] = (sums[m.ing] || 0) + m.delta; }); for (const [ing, d] of Object.entries(sums)) if (d) move(ing, -d, 'return', id, 'Cancelled ' + (o.receiptNo || '')); o.stockApplied = false; o.cogs = 0; };
const POS = {
  async pos_member_list() { const u = curUser(); if (!u || !isStaffU(u.uid)) return []; const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
    return Promise.all(Object.entries(col('customers')).filter(([, c]) => c.memberId).map(async ([uid, c]) => ({ uid, memberId: c.memberId, name: c.name, points: c.points || 0, ph: await sha(c.phone || '') }))); },
  pos_paid_out({ p_amount, p_currency, p_category, p_note, p_client_id }) { if (p_client_id && col('expenses')[p_client_id]) return { id: p_client_id, duplicate: true }; const u = curUser(); const o = openShiftOf(u.uid); if (!o) throw new Error('Open a shift first.'); if (!(p_amount > 0)) throw new Error('Enter the amount paid out.'); if (!String(p_note || '').trim()) throw new Error('Write what the money was for.');
    const rate = ((col('settings').site || {}).pos || {}).lbpRate || 89500; const id = p_client_id || newId();
    col('expenses')[id] = { date: new Date().toISOString().slice(0, 10), category: p_category || 'Other', amount: p_amount, currency: p_currency, rate, amountUsd: r2(p_currency === 'USD' ? p_amount : p_amount / rate), note: p_note, paidFrom: 'drawer', shiftId: o[0], staffId: u.uid, by: staffName(u.uid), at: { _ts: Date.now() } }; commit(); return { id }; },
  supplier_purchase({ p }) {
    const u = curUser(); if (!u || !isAdminU(u.uid)) throw new Error('Only the owner can record purchases.'); if (col('supplier_moves')[p.id]) return { id: p.id, duplicate: true };
    const sup = col('suppliers')[p.supplierId]; if (!sup) throw new Error('Choose the supplier.');
    const cur = p.currency === 'LBP' ? 'LBP' : 'USD', rate = cur === 'LBP' ? Number(p.rate) || 89500 : 1, date = p.date || new Date().toISOString().slice(0, 10); let tot = 0; const lines = [];
    (p.lines || []).forEach(l => { const ing = col('ingredients')[l.ing]; if (!ing || !(l.qty > 0) || !(l.cost >= 0)) throw new Error('Each ingredient line needs a quantity and a cost.');
      const have = Math.max(0, ing.stock || 0), usd = l.cost / rate; ing.cost = have + l.qty > 0 ? (have * (ing.cost || 0) + usd) / (have + l.qty) : ing.cost; ing.stock = (ing.stock || 0) + l.qty; lines.push({ ing: l.ing, name: ing.name, qty: l.qty, cost: l.cost }); tot += l.cost; });
    (p.others || []).forEach((o, i) => { if (!(o.amount > 0)) throw new Error('Each other line needs an amount.'); const eid = p.id + '-e' + i;
      col('expenses')[eid] = { date, category: o.category || 'Supplies', amount: o.amount, currency: cur, rate, amountUsd: Math.round(o.amount / rate * 100) / 100, note: sup.name + (o.note ? ' · ' + o.note : ''), paidFrom: 'supplier', supplierId: p.supplierId, at: { _ts: Date.now() } };
      lines.push({ category: o.category || 'Supplies', note: o.note, cost: o.amount, expenseId: eid }); tot += o.amount; });
    if (!lines.length) throw new Error('Add at least one line.');
    col('supplier_moves')[p.id] = { supplierId: p.supplierId, type: 'bill', date, amount: tot, currency: cur, rate, amountUsd: Math.round(tot / rate * 100) / 100, invoice: p.invoice || '', note: p.note || '', lines, at: { _ts: Date.now() } };
    const paid = Math.min(Math.max(Number(p.paid) || 0, 0), tot);
    if (paid > 0) col('supplier_moves')[p.id + '-p'] = { supplierId: p.supplierId, type: 'payment', date, amount: paid, currency: cur, rate, amountUsd: Math.round(paid / rate * 100) / 100, method: p.method || 'cash', billId: p.id, at: { _ts: Date.now() } };
    commit(); return { id: p.id, totalUsd: Math.round(tot / rate * 100) / 100, paidUsd: Math.round(paid / rate * 100) / 100 }; },
  supplier_payment({ p }) {
    const u = curUser(); if (!u || !isAdminU(u.uid)) throw new Error('Only the owner can record supplier payments.'); if (!col('suppliers')[p.supplierId]) throw new Error('Choose the supplier.'); if (!(p.amount > 0)) throw new Error('Enter the amount paid.');
    const cur = p.currency === 'LBP' ? 'LBP' : 'USD', rate = cur === 'LBP' ? Number(p.rate) || 89500 : 1;
    col('supplier_moves')[p.id] = { supplierId: p.supplierId, type: 'payment', date: p.date || new Date().toISOString().slice(0, 10), amount: p.amount, currency: cur, rate, amountUsd: Math.round(p.amount / rate * 100) / 100, method: p.method || 'cash', note: p.note || '', at: { _ts: Date.now() } };
    commit(); return { id: p.id, amountUsd: Math.round(p.amount / rate * 100) / 100 }; },
  customer_edit_order({ p_id }) { const u = curUser(), o = col('orders')[p_id];
    if (!u || !o || o.uid !== u.uid || ['pos', 'counter'].includes(o.source)) throw new Error('Order not found.');
    if (o.status !== 'new') throw new Error("The shop already started your order, so it can't be changed here. Message us on WhatsApp.");
    if (Date.now() - (o.placedAt || 0) > 70000) throw new Error('The 60 seconds to change this order are over. Message us on WhatsApp if you need a change.');
    const copy = JSON.parse(JSON.stringify(o)); o.status = 'cancelled'; o.editedByCustomer = true; commit(); return copy; },
  check_promo({ p_code, p_subtotal }) { const u = curUser(); if (!u) throw new Error('Please sign in.'); return promoEval(p_code, u.uid, p_subtotal); },
  admin_backup_list() { return (store.backups || []).map(b => ({ id: b.id, at: b.at, kind: b.kind, bytes: JSON.stringify(b.data).length })); },
  admin_backup_get({ p_id }) { store.backups ||= []; if (p_id == null) { const b = { id: Date.now(), at: new Date().toISOString(), kind: 'manual', data: { app: 'crunchi', version: 1, takenAt: new Date().toISOString(), tables: JSON.parse(JSON.stringify(store.cols)) } }; store.backups = [b, ...store.backups].slice(0, 8); commit(); return b.data; } const b = store.backups.find(x => x.id === p_id); return b ? b.data : null; },
  pos_order_action({ p_id, p_action, p_settle }) {
    const u = curUser(); if (!u || !isStaffU(u.uid)) throw new Error('Not allowed.'); const o = col('orders')[p_id]; if (!o || o.source === 'pos') throw new Error('Order not found.');
    const site = col('settings').site || {}; let pts = 0;
    if (p_action === 'preparing' || p_action === 'ready' || p_action === 'cancelled') { o.status = p_action; o.handledBy = staffName(u.uid); }
    else if (p_action === 'out') { if (o.mode !== 'Delivery') throw new Error('Only delivery orders go out with a driver.'); if (!(p_settle && p_settle.driver)) throw new Error('Choose the driver.'); o.status = 'out'; o.driver = String(p_settle.driver).slice(0, 40); o.outAt = Date.now(); }
    else if (p_action === 'completed') { if (o.status === 'completed') return { points: 0, already: true };
      if (p_settle) { const sh = openShiftOf(u.uid); if (!sh) throw new Error('Open a shift to take payment at the counter.'); const rate = Number(p_settle.rate) || 89500;
        if (p_settle.method === 'cash') { const ci = p_settle.cashIn || {}, co = p_settle.changeOut || {}; if ((ci.usd || 0) + (ci.lbp || 0) / rate - (co.usd || 0) - (co.lbp || 0) / rate < (o.total || 0) - 0.15) throw new Error('Cash received is less than the total.'); }
        o.paid = true; o.shiftId = sh[0]; o.settle = { method: p_settle.method, cashIn: p_settle.method === 'cash' ? p_settle.cashIn : { usd: 0, lbp: 0 }, changeOut: p_settle.method === 'cash' ? p_settle.changeOut : { usd: 0, lbp: 0 }, rate, by: staffName(u.uid) }; }
      if (!o.pointsAwarded && o.uid && col('customers')[o.uid]) { pts = Math.floor(Math.max(0, (o.subtotal ?? o.total ?? 0) - (typeof o.discount === 'number' ? o.discount : 0)) * (Number(site.pointsPerDollar) || 0)); col('customers')[o.uid].points = (col('customers')[o.uid].points || 0) + pts; }
      o.pointsAwarded = true; o.pointsGiven = pts; o.status = 'completed'; o.completedAt = Date.now(); o.handledBy = staffName(u.uid); if (!o.stockApplied) applyStock(p_id, o); }
    else if (p_action === 'paid' || p_action === 'unpaid') o.paid = p_action === 'paid';
    else throw new Error('Unknown action.');
    commit(); return { points: pts, referral: false }; },
  pos_customer_delivery({ p_uid }) { const u = curUser(); if (!u || !isStaffU(u.uid)) throw new Error('Not allowed.'); const c = col('customers')[p_uid]; if (!c) return null;
    return { uid: p_uid, name: c.name, memberId: c.memberId, points: c.points || 0, phone: c.phone || '', addresses: (c.addresses || []).map(a => ({ label: a.label, area: a.area, details: a.details, lat: a.lat, lng: a.lng })) }; },
  pos_create_order({ p }) {
    const u = curUser(); if (!u || !isStaffU(u.uid)) throw new Error('Only cashiers can take orders.'); if (col('orders')[p.id]) return { id: p.id, duplicate: true };
    const d = p.delivery || {}; if (!d.name) throw new Error("Enter the customer's name."); if (String(d.phone || '').replace(/\D/g, '').length < 7) throw new Error("Enter the customer's phone number.");
    const site = col('settings').site || {}; const a = ((site.delivery || {}).areas || []).find(x => String(x.name).split(' / ')[0].trim() === d.area); const fee = p.mode === 'Delivery' ? Number((a || {}).fee) || 0 : 0;
    if (p.mode === 'Delivery' && !d.address) throw new Error('Enter the delivery address.');
    const sub = r2(p.items.reduce((t, l) => t + l.price * l.q, 0)); const cu = p.customerUid && col('customers')[p.customerUid];
    col('orders')[p.id] = { source: 'counter', channel: p.channel || 'whatsapp', mode: p.mode, status: 'preparing', paid: false, payment: 'cash', uid: cu ? p.customerUid : '', memberId: cu ? cu.memberId : '', name: d.name, phone: d.phone,
      area: p.mode === 'Delivery' ? d.area : '', address: p.mode === 'Delivery' ? d.address : '', location: d.location || '', items: p.items, subtotal: sub, deliveryFee: fee, total: r2(sub + fee), notes: p.note || '', pointsAwarded: false, takenBy: staffName(u.uid), createdAt: { _ts: Date.now() } };
    commit(); return { id: p.id, total: r2(sub + fee), deliveryFee: fee }; },
  pos_set_sold_out({ p_item, p_sold }) { const it = col('items')[p_item]; if (!it) throw new Error('Item not found.'); it.soldOut = !!p_sold; commit(); return { ok: true }; },
  stock_receive({ p_ing, p_qty, p_total_cost, p_note }) { const i = col('ingredients')[p_ing]; if (!i) throw new Error('Ingredient not found.'); if (!(p_qty > 0)) throw new Error('Enter the quantity received.'); if (!(p_total_cost >= 0)) throw new Error('Enter what you paid (0 if free).');
    const have = Math.max(Number(i.stock) || 0, 0); i.cost = (have * (Number(i.cost) || 0) + p_total_cost) / (have + p_qty); i.lastPrice = p_total_cost / p_qty; move(p_ing, p_qty, 'purchase', '', p_note, p_total_cost / p_qty); commit(); return i; },
  stock_adjust({ p_ing, p_delta, p_type, p_note, p_client_id }) { if (p_client_id && Object.values(col('stock_moves')).some(m => m.ref === 'c:' + p_client_id)) return { duplicate: true }; if (!p_delta) throw new Error('Enter a quantity.'); if (!String(p_note || '').trim()) throw new Error('Please write a reason.'); move(p_ing, p_delta, p_type, p_client_id ? 'c:' + p_client_id : '', p_note); commit(); return { stock: col('ingredients')[p_ing].stock }; },
  stock_count({ p_counts, p_note }) { let n = 0, v = 0; (p_counts || []).forEach(c => { const i = col('ingredients')[c.ing]; if (!i || !(c.qty >= 0)) return; const d = c.qty - (Number(i.stock) || 0); if (d) { v += d * (Number(i.cost) || 0); move(c.ing, d, 'count', '', p_note || 'Stock count'); n++; } }); commit(); return { changed: n, valueDiff: Math.round(v * 100) / 100 }; },
  stock_list_for_staff() { return Object.entries(col('ingredients')).filter(([, i]) => i.active !== false).map(([id, i]) => ({ id, name: i.name, unit: i.unit })); },
  pos_me() { const u = curUser(); if (!u || !isStaffU(u.uid)) return { staff: false }; const o = openShiftOf(u.uid); return { staff: true, admin: isAdminU(u.uid), uid: u.uid, name: staffName(u.uid), shift: o ? { id: o[0], ...o[1] } : null }; },
  pos_open_shift({ p_opening }) { const u = curUser(); if (!u || !isStaffU(u.uid)) throw new Error('This account is not a cashier. Ask the owner to add you as staff.');
    const o = openShiftOf(u.uid); if (o) return { id: o[0], ...o[1] }; const id = newId();
    col('shifts')[id] = { staffId: u.uid, staffName: staffName(u.uid), status: 'open', opening: { usd: num(p_opening, 'usd'), lbp: num(p_opening, 'lbp') }, openedAt: { _ts: Date.now() } }; commit(); return { id, ...col('shifts')[id] }; },
  pos_shift_summary({ p_id }) { const sh = col('shifts')[p_id]; if (!sh) throw new Error('Shift not found.'); return { id: p_id, ...sh, summary: shiftSummary(p_id) }; },
  pos_close_shift({ p_id, p_counted, p_note }) { const sh = col('shifts')[p_id]; if (!sh) throw new Error('Shift not found.'); if (sh.status !== 'open') throw new Error('This shift is already closed.');
    const s = shiftSummary(p_id), c = { usd: num(p_counted, 'usd'), lbp: num(p_counted, 'lbp') };
    Object.assign(sh, { status: 'closed', closedAt: { _ts: Date.now() }, closedBy: staffName(curUser().uid), counted: c, summary: s, note: p_note || '', diff: { usd: r2(c.usd - s.expected.usd), lbp: c.lbp - s.expected.lbp } }); commit(); return { id: p_id, ...sh }; },
  pos_find_customer({ p_q }) { const q = String(p_q || '').replace(/\s/g, '').toUpperCase(), d = q.replace(/\D/g, '');
    const hit = Object.entries(col('customers')).find(([, c]) => /^(CR-?)?\d{1,6}$/.test(q) ? c.memberId === 'CR-' + d.padStart(5, '0') : d.length >= 7 && c.phone === (d.startsWith('961') ? '+' + d : '+961' + d.replace(/^0+/, '')));
    return hit ? { uid: hit[0], name: hit[1].name, memberId: hit[1].memberId, points: hit[1].points || 0 } : null; },
  pos_sale({ p }) {
    const u = curUser(); if (!u || !isStaffU(u.uid)) throw new Error('Only cashiers can record sales.');
    if (col('orders')[p.id]) { const ex = col('orders')[p.id]; return { id: p.id, receiptNo: ex.receiptNo, total: ex.total, pointsGiven: ex.pointsGiven, duplicate: true }; }
    const sh = col('shifts')[p.shiftId]; if (!sh || sh.status !== 'open') throw new Error('This shift is closed. Open a new shift to keep selling.');
    if (!p.items || !p.items.length) throw new Error('The sale has no items.');
    const site = col('settings').site || {}; const sub = r2(p.items.reduce((t, l) => t + l.price * l.q, 0)); const d = p.discount || {};
    let damt = 0; if (Number(d.value) > 0) { damt = d.type === 'pct' ? r2(sub * Math.min(d.value, 100) / 100) : Math.min(r2(d.value), sub);
      const maxp = (site.pos || {}).maxDiscountPct ?? 20; if (!isAdminU(u.uid) && damt > r2(sub * maxp / 100) + 0.001) throw new Error(`Discounts above ${maxp} percent need the owner.`);
      if (!String(d.reason || '').trim()) throw new Error('Please write a reason for the discount.'); }
    const tot = r2(sub - damt), pay = p.payment || {}, meth = pay.method || 'cash', rate = Number(pay.rate) || (site.pos || {}).lbpRate || 89500;
    let cin = { usd: num(pay.cashIn, 'usd'), lbp: num(pay.cashIn, 'lbp') }, cout = { usd: num(pay.changeOut, 'usd'), lbp: num(pay.changeOut, 'lbp') };
    if (meth === 'cash') { if (cin.usd + cin.lbp / rate - cout.usd - cout.lbp / rate < tot - 0.15) throw new Error('Cash received is less than the total.'); } else { cin = { usd: 0, lbp: 0 }; cout = { usd: 0, lbp: 0 }; }
    let pts = 0, rp = 0, bal = null, cu = null, rd = null;
    if (p.customerUid) { cu = col('customers')[p.customerUid]; if (!cu) throw new Error('Customer not found.');
      if (p.redeem) { rp = p.redeem.points; if (!(site.rewards || []).some(r => r.label === p.redeem.label && r.points === rp)) throw new Error('This reward does not exist anymore.');
        if ((cu.points || 0) < rp) throw new Error('The customer does not have enough points for this reward.'); rd = p.redeem; }
      pts = Math.floor(tot * (Number(site.pointsPerDollar) || 0)); bal = (cu.points || 0) - rp + pts; cu.points = bal; }
    const c = col('counters'); c.receipts = c.receipts || { next: 1 }; const n = c.receipts.next++; const rno = 'R' + String(n).padStart(6, '0');
    col('orders')[p.id] = { source: 'pos', channel: ['walkin', 'whatsapp', 'phone', 'instagram'].includes(p.channel) ? p.channel : 'walkin', mode: 'Counter', status: 'completed', paid: true, receiptNo: rno, items: p.items, subtotal: sub, total: tot,
      discount: { type: d.type || 'amt', value: d.value || 0, amount: damt, reason: d.reason || '' }, payment: { method: meth, cashIn: cin, changeOut: cout, rate, ref: pay.ref || '' },
      shiftId: p.shiftId, staffId: u.uid, staffName: staffName(u.uid), uid: p.customerUid || '', name: cu ? cu.name : 'Walk-in', memberId: cu ? cu.memberId : '',
      pointsAwarded: true, pointsGiven: pts, redeem: rd, note: p.note || '', offline: !!p.offline, createdAt: { _ts: Number(p.at) || Date.now() } };
    applyStock(p.id, col('orders')[p.id]);
    commit(); return { id: p.id, receiptNo: rno, subtotal: sub, discount: damt, total: tot, pointsGiven: pts, redeemed: rp, customerPoints: bal, customerName: cu && cu.name, memberId: cu && cu.memberId };
  },
  pos_void({ p_id, p_reason }) { const o = col('orders')[p_id]; if (!String(p_reason || '').trim()) throw new Error('Please write why this sale is cancelled.');
    if (!o || o.source !== 'pos') throw new Error('Sale not found.'); if (o.status !== 'completed') throw new Error('This sale is already cancelled.');
    o.status = 'cancelled'; o.void = { by: staffName(curUser().uid), reason: p_reason, at: { _ts: Date.now() } }; if (o.stockApplied) returnStock(p_id, o);
    if (o.uid && col('customers')[o.uid]) { const cu = col('customers')[o.uid]; cu.points = Math.max((cu.points || 0) + ((o.redeem || {}).points || 0) - (o.pointsGiven || 0), 0); }
    commit(); return { ok: true }; }
};
export async function rpc(name, args = {}) {
  if (window.__crunchiOffline && name !== 'pos_me') { const e = new Error('No connection'); e.offline = true; throw e; } // ?offline simulates a cut
  if (!POS[name]) throw new Error('Unknown function ' + name);
  return JSON.parse(JSON.stringify((await POS[name](args)) ?? null));
}
export async function savePushSub() { throw new Error('Phone notifications work in the live app, not in the demo.'); }
export async function removePushSub() {}
export async function uploadPhoto(file) { return shrinkImage(file, 700, false); }
