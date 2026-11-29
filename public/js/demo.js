// On-device demo backend. Same functions the app uses from Firebase, saved in this browser.
// Open the app and admin.html in two tabs of the same browser to see orders arrive live.
import { DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS } from './defaults.js';

const KEY = 'crunchiDemoDB', UKEY = 'crunchiDemoUser';
let store;
const load = () => { try { store = JSON.parse(localStorage.getItem(KEY)); } catch (e) { store = null; } };
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { console.warn('Demo storage full'); } };
const newId = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
load();
if (!store) {
  store = { settings: { site: DEFAULT_SITE, builder: DEFAULT_BUILDER }, items: {}, offers: {}, customers: {}, orders: {}, counters: { members: { next: 1 } } };
  DEFAULT_ITEMS.forEach(i => store.items[newId()] = i); DEFAULT_OFFERS.forEach(o => store.offers[newId()] = o);
  persist();
}
const col = c => (store[c] ||= {});

/* ---- values: timestamps, increments ---- */
const STS = { __sts: 1 };
const isTs = v => v && typeof v === 'object' && '_ts' in v;
const mkTs = ms => ({ _ts: ms, toDate() { return new Date(this._ts); }, toMillis() { return this._ts; } });
const hydrate = o => { if (!o) return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = isTs(v) ? mkTs(v._ts) : v; return r; };
const norm = v => isTs(v) ? v._ts : v;
function applyData(prev, data) {
  const out = { ...(prev || {}) };
  for (const [k, v] of Object.entries(data)) {
    if (v && v.__sts) out[k] = { _ts: Date.now() };
    else if (v && v.__inc !== undefined) out[k] = (Number(out[k]) || 0) + v.__inc;
    else if (isTs(v)) out[k] = { _ts: v._ts };
    else out[k] = JSON.parse(JSON.stringify(v));
  }
  return out;
}

/* ---- refs + queries ---- */
export const db = { demo: true };
const doc = (a, c, id) => a && a.type === 'col' ? { type: 'doc', col: a.col, id: newId() } : { type: 'doc', col: c, id };
const collection = (_db, c) => ({ type: 'col', col: c, cons: [] });
const where = (f, op, v) => ({ k: 'where', f, op, v });
const orderBy = (f, dir = 'asc') => ({ k: 'order', f, dir });
const limit = n => ({ k: 'limit', n });
const query = (c, ...cons) => ({ type: 'col', col: c.col, cons: [...c.cons, ...cons] });

const docSnap = (c, id) => { const d = col(c)[id]; return { id, exists: () => !!d, data: () => hydrate(d), get: f => hydrate(d)?.[f] }; };
function run(q) {
  let rows = Object.entries(col(q.col)).map(([id, d]) => ({ id, d }));
  for (const c of q.cons) {
    if (c.k === 'where') rows = rows.filter(({ d }) => { const a = norm(d[c.f]), b = norm(c.v); return c.op === '==' ? a === b : c.op === 'in' ? b.includes(a) : c.op === '>=' ? a >= b : c.op === '<=' ? a <= b : true; });
    if (c.k === 'order') rows.sort((x, y) => { const a = norm(x.d[c.f]) ?? 0, b = norm(y.d[c.f]) ?? 0; return (a > b ? 1 : a < b ? -1 : 0) * (c.dir === 'desc' ? -1 : 1); });
    if (c.k === 'limit') rows = rows.slice(0, c.n);
  }
  const docs = rows.map(r => docSnap(q.col, r.id));
  return { docs, size: docs.length, empty: !docs.length };
}

/* ---- live listeners (also across tabs) ---- */
const listeners = new Set();
const notify = () => listeners.forEach(l => { try { l(); } catch (e) { console.error(e); } });
window.addEventListener('storage', e => { if (e.key === KEY) { load(); notify(); } if (e.key === UKEY) { authNotify(); } });
const commit = () => { persist(); setTimeout(notify, 0); };
function onSnapshot(ref, cb) {
  const l = () => cb(ref.type === 'doc' ? docSnap(ref.col, ref.id) : run(ref));
  listeners.add(l); setTimeout(l, 0);
  return () => listeners.delete(l);
}

/* ---- reads + writes ---- */
const getDoc = async r => docSnap(r.col, r.id);
const getDocs = async q => run(q);
const getCountFromServer = async c => ({ data: () => ({ count: Object.keys(col(c.col)).length }) });
const setRaw = (r, data, opt) => { col(r.col)[r.id] = applyData(opt && opt.merge ? col(r.col)[r.id] : null, data); };
const updRaw = (r, data) => { if (!col(r.col)[r.id]) throw new Error('Document not found'); col(r.col)[r.id] = applyData(col(r.col)[r.id], data); };
const setDoc = async (r, data, opt) => { setRaw(r, data, opt); commit(); };
const updateDoc = async (r, data) => { updRaw(r, data); commit(); };
const addDoc = async (c, data) => { const r = doc(c); setRaw(r, data); commit(); return r; };
const deleteDoc = async r => { delete col(r.col)[r.id]; commit(); };
const runTransaction = async (_db, fn) => { const res = await fn({ get: async r => docSnap(r.col, r.id), set: setRaw, update: updRaw }); commit(); return res; };
const writeBatch = () => { const ops = []; return { set: (r, d, o) => ops.push(() => setRaw(r, d, o)), update: (r, d) => ops.push(() => updRaw(r, d)), delete: r => ops.push(() => delete col(r.col)[r.id]), commit: async () => { ops.forEach(f => f()); commit(); } }; };
const serverTimestamp = () => STS;
const increment = n => ({ __inc: n });
const Timestamp = { fromDate: d => mkTs(d.getTime()), now: () => mkTs(Date.now()) };
export const fs = { doc, collection, query, where, orderBy, limit, onSnapshot, getDoc, getDocs, getCountFromServer, setDoc, updateDoc, addDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, increment, Timestamp };

/* ---- auth ---- */
export const auth = { demo: true };
const authL = new Set();
const curUser = () => { try { const u = JSON.parse(localStorage.getItem(UKEY)); return u ? { ...u, getIdTokenResult: async () => ({ claims: { admin: true } }) } : null; } catch (e) { return null; } };
function authNotify() { const u = curUser(); authL.forEach(cb => cb(u)); }
export function onAuthStateChanged(_a, cb) { authL.add(cb); setTimeout(() => cb(curUser()), 0); return () => authL.delete(cb); }
export async function signOut() { localStorage.removeItem(UKEY); authNotify(); }

function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) { d = d.replace(/^0/, ''); d = d.startsWith('961') ? '+' + d : '+961' + d; }
  if (!/^\+\d{8,15}$/.test(d)) throw new Error('Please enter a valid phone number.');
  return d;
}
let pending = null;
export async function sendCode(phone) {
  const p = normPhone(phone); const code = String(Math.floor(100000 + Math.random() * 900000));
  pending = { p, code };
  setTimeout(() => { const c = document.getElementById('code'); if (c) c.value = code; const t = document.getElementById('toast'); if (t) { t.textContent = 'Demo code: ' + code + ' (filled in for you)'; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 4000); } }, 50);
  return p;
}
export async function verifyCode(phone, code) {
  const p = normPhone(phone);
  if (!pending || pending.p !== p || pending.code !== String(code).trim()) throw new Error('Wrong code.');
  pending = null;
  const uid = 'p' + p.replace(/\D/g, '');
  if (!col('customers')[uid]) {
    const n = col('counters').members?.next || 1; col('counters').members = { next: n + 1 };
    col('customers')[uid] = { memberId: 'CR-' + String(n).padStart(5, '0'), phone: p, name: '', birthday: '', points: 0, birthdayUsedYear: 0, createdAt: { _ts: Date.now() } };
    commit();
  }
  localStorage.setItem(UKEY, JSON.stringify({ uid, phone: p })); authNotify();
  return true; // in the demo every number can open the admin panel
}

export async function uploadPhoto(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const s = Math.min(1, 700 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.78);
}
