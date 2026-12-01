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
const addDoc = async (c, data) => { const r = doc(c); setRaw(r, data); commit(); return r; };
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
export async function savePushSub() { throw new Error('Phone notifications work in the live app, not in the demo.'); }
export async function removePushSub() {}
export async function uploadPhoto(file) { return shrinkImage(file, 700, false); }
