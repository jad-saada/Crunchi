// Real backend: Supabase (accounts, database, live updates, photo storage).
// Exposes the same small document API the app already uses, so app.js / admin.js don't change.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { normPhone, phoneEmail, shrinkImage } from './util.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
export const db = { supabase: true };

/* ---------- values ---------- */
const isTs = v => v && typeof v === 'object' && '_ts' in v;
const mkTs = ms => ({ _ts: ms, toDate() { return new Date(this._ts); }, toMillis() { return this._ts; } });
const hydrate = o => { if (!o) return o; const r = {}; for (const [k, v] of Object.entries(o)) r[k] = isTs(v) ? mkTs(Number(v._ts)) : v; return r; };
const enc = v => JSON.parse(JSON.stringify(v ?? null));
const fail = (error, fallback) => { const m = (error && (error.message || error.error_description)) || fallback || 'Something went wrong.'; return new Error(m.replace(/^.*?exception:\s*/i, '')); };

/* ---------- refs ---------- */
const where_ = (col) => { const s = col.split('/'); return s.length >= 3 ? { t: s[2], parent: s[1] } : { t: s[0], parent: null }; };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/-/g, '');
const doc = (a, ...segs) => a && a.type === 'col' ? { type: 'doc', col: a.col, id: newId() } : { type: 'doc', col: segs.slice(0, -1).join('/'), id: segs[segs.length - 1] };
const collection = (_db, ...segs) => ({ type: 'col', col: segs.join('/'), cons: [] });
const where = (f, op, v) => ({ k: 'where', f, op, v });
const orderBy = (f, dir = 'asc') => ({ k: 'order', f, dir });
const limit = n => ({ k: 'limit', n });
const query = (c, ...cons) => ({ type: 'col', col: c.col, cons: [...c.cons, ...cons] });

async function rpcQuery(col, cons) {
  const { t, parent } = where_(col);
  const filters = cons.filter(c => c.k === 'where').map(c => [c.f, c.op, enc(c.v)]);
  const orders = cons.filter(c => c.k === 'order').map(c => [c.f, c.dir]);
  const lim = cons.find(c => c.k === 'limit');
  const { data, error } = await sb.rpc('fs_query', { p_col: t, p_parent: parent, p_filters: filters, p_orders: orders, p_limit: lim ? lim.n : null });
  if (error) throw fail(error);
  return (data || []).map(r => ({ id: r.id, d: r.data }));
}
const snapOf = (col, id, d) => ({ id, ref: { type: 'doc', col, id }, exists: () => !!d, data: () => hydrate(d), get: f => hydrate(d)?.[f] });
async function getDoc(r) { const rows = await rpcQuery(r.col, [where('__id', '==', r.id), limit(1)]); return snapOf(r.col, r.id, rows[0] ? rows[0].d : null); }
async function getDocs(q) { const rows = await rpcQuery(q.col, q.cons); const docs = rows.map(x => snapOf(q.col, x.id, x.d)); return { docs, size: docs.length, empty: !docs.length }; }
async function getCountFromServer(c) { const { data, error } = await sb.rpc('fs_count', { p_col: where_(c.col).t }); if (error) throw fail(error); return { data: () => ({ count: Number(data) || 0 }) }; }

/* ---------- live updates ---------- */
const listeners = {}; const channels = {};
const refresh = t => (listeners[t] || new Set()).forEach(f => f());
const refreshAll = () => Object.keys(listeners).forEach(refresh);
function watchTable(t) {
  if (channels[t]) return;
  channels[t] = sb.channel('crunchi-' + t).on('postgres_changes', { event: '*', schema: 'public', table: t }, () => refresh(t)).subscribe();
}
function onSnapshot(ref, cb) {
  const t = where_(ref.col).t; let timer = null, alive = true, running = false, again = false;
  const run = async () => {
    if (running) { again = true; return; } running = true;
    try { const res = ref.type === 'doc' ? await getDoc(ref) : await getDocs(ref); if (alive) cb(res); }
    catch (e) { console.warn('Live update failed', t, e.message); }
    running = false; if (again && alive) { again = false; run(); }
  };
  const l = () => { clearTimeout(timer); timer = setTimeout(run, 120); };
  (listeners[t] ||= new Set()).add(l); watchTable(t); run();
  return () => { alive = false; listeners[t].delete(l); };
}
// catch up after the phone wakes up or the tab comes back
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAll(); });
setInterval(refreshAll, 60000);

/* ---------- writes ---------- */
async function write(ref, mode, data) {
  const { t, parent } = where_(ref.col);
  const { data: id, error } = await sb.rpc('fs_write', { p_col: t, p_id: ref.id, p_parent: parent, p_mode: mode, p_data: enc(data || {}) });
  if (error) throw fail(error);
  refresh(t); return id;
}
const setDoc = (r, d, opt) => write(r, opt && opt.merge ? 'merge' : 'set', d);
const updateDoc = (r, d) => write(r, 'update', d);
const deleteDoc = r => write(r, 'delete', {});
const addDoc = async (c, d) => { const r = doc(c); r.id = await write(r, 'add', d); return r; };
async function runTransaction(_db, fn) {
  const ops = [];
  const res = await fn({ get: getDoc, set: (r, d, o) => ops.push(() => setDoc(r, d, o)), update: (r, d) => ops.push(() => updateDoc(r, d)) });
  for (const op of ops) await op();
  return res;
}
const writeBatch = () => { const ops = []; return { set: (r, d, o) => ops.push(() => setDoc(r, d, o)), update: (r, d) => ops.push(() => updateDoc(r, d)), delete: r => ops.push(() => deleteDoc(r)), commit: async () => { for (const op of ops) await op(); } }; };
const serverTimestamp = () => ({ __sts: 1 });
const increment = n => ({ __inc: n });
const arrayUnion = (...v) => ({ __union: v });
const arrayRemove = (...v) => ({ __remove: v });
const Timestamp = { fromDate: d => mkTs(d.getTime()), now: () => mkTs(Date.now()) };
export const fs = { doc, collection, query, where, orderBy, limit, onSnapshot, getDoc, getDocs, getCountFromServer, setDoc, updateDoc, addDoc, deleteDoc, runTransaction, writeBatch, serverTimestamp, increment, arrayUnion, arrayRemove, Timestamp };

/* ---------- accounts: phone number + password ---------- */
let cur = null, ready = false; const authL = new Set();
export const auth = { get currentUser() { return cur; } };
sb.auth.onAuthStateChange((_ev, session) => {
  const u = session ? { uid: session.user.id, email: session.user.email } : null;
  if (ready && (u && u.uid) === (cur && cur.uid)) return;
  cur = u; ready = true; authL.forEach(cb => cb(u)); setTimeout(refreshAll, 300);
});
export function onAuthStateChanged(_a, cb) { authL.add(cb); if (ready) setTimeout(() => cb(cur), 0); return () => authL.delete(cb); }
export async function signOut() { await sb.auth.signOut(); }

async function callFn(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) { let msg = error.message; try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) {} throw new Error(msg); }
  if (data && data.error) throw new Error(data.error);
  return data;
}
export async function register({ phone, password, name, birthday, referredBy = '' }) {
  const p = normPhone(phone);
  await callFn('register', { phone: p, password, name, birthday, referredBy, termsAccepted: true });
  await login(p, password);
}
export async function login(phone, password) {
  const { error } = await sb.auth.signInWithPassword({ email: phoneEmail(normPhone(phone)), password });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'Wrong phone number or password.' : error.message);
}
export async function changePassword(oldPw, newPw) {
  if (String(newPw).length < 6) throw new Error('Password must be at least 6 characters.');
  const { error: e1 } = await sb.auth.signInWithPassword({ email: cur.email, password: oldPw });
  if (e1) throw new Error('Your current password is wrong.');
  const { error } = await sb.auth.updateUser({ password: newPw });
  if (error) throw fail(error);
}
export async function adminSetPassword(uid, password) { await callFn('admin-set-password', { uid, password }); }
export async function emailVerify(action, payload = {}) { return callFn('email-verify', { action, ...payload }); }
export async function resetPassword(action, payload = {}) { return callFn('password-reset', { action, ...payload, phone: normPhone(payload.phone) }); }

// Counter (POS) server functions. Errors caused by no connection are marked .offline so sales can be queued.
export async function rpc(name, args = {}) {
  let res;
  try { res = await sb.rpc(name, args); } catch (e) { const err = new Error('No connection'); err.offline = true; throw err; }
  if (res.error) {
    const m = String(res.error.message || '');
    if (!navigator.onLine || /failed to fetch|networkerror|load failed|network request failed|fetch/i.test(m) && !res.error.code) { const err = new Error('No connection'); err.offline = true; throw err; }
    throw fail(res.error);
  }
  return res.data;
}
export async function savePushSub(sub) { const { error } = await sb.rpc('save_push_sub', { p_sub: sub }); if (error) throw fail(error); }
export async function removePushSub(endpoint) { await sb.rpc('remove_push_sub', { p_endpoint: endpoint }); }
export async function uploadPhoto(file, folder = 'photos') {
  const blob = await shrinkImage(file, 1200, true);
  const path = `${folder === 'posts' ? 'posts' : 'photos'}/${cur ? cur.uid : 'anon'}/${Date.now()}.jpg`;
  const { error } = await sb.storage.from('media').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw fail(error, 'Photo upload failed.');
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
}
