import { pushState, turnOnPush, turnOffPush } from './push.js';
import { startMonitor } from './monitor.js';
startMonitor('admin');
import { savePushSub, removePushSub } from './fb.js';
import { rpc } from './fb.js';
import { auth, db, fs, onAuthStateChanged, signOut, $, money, esc, toast, errMsg, login, adminSetPassword, isAdmin, shortId, ago, stars, normPhone, uploadPhoto, parseLines, toLines, parseSizes, toSizes, parseList, DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS, applyColors, STATUS, todayMMDD } from './fb.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, getDocs, getDoc, setDoc, addDoc, updateDoc, deleteDoc, runTransaction, increment, serverTimestamp, Timestamp, getCountFromServer, writeBatch } = fs;
let me = null, posts = [], pendingPosts = [];

const TABS = [['dash', 'Dashboard'], ['reports', 'Reports'], ['orders', 'Orders'], ['menu', 'Menu'], ['offers', 'Offers'], ['stock', 'Stock'], ['expenses', 'Expenses'], ['suppliers', 'Suppliers'], ['promos', 'Promotions'], ['community', 'Community'], ['customers', 'Customers'], ['settings', 'Settings']];
let tab = location.hash === '#reviews' ? 'community' : (location.hash.slice(1).match(/^(dash|reports|orders|menu|offers|stock|expenses|suppliers|promos|community|customers|settings)$/) || [])[0] || 'dash', site = {}, builder = {}, items = [], offers = [], live = [], customers = [];
const subs = [];

/* ---------- login ---------- */
$('#fLogin').addEventListener('submit', async e => { e.preventDefault(); $('#loginErr').textContent = ''; try { await login($('#phone').value, $('#pw').value); $('#pw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); } });
$('#logout').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async u => {
  subs.splice(0).forEach(f => f());
  const ok = u ? await isAdmin(u.uid) : false;
  $('#gate').hidden = ok; $('#view').hidden = !ok; $('#logout').hidden = !u; $('#posLink').hidden = !ok; $('#tabs').innerHTML = '';
  $('#loginErr').textContent = u && !ok ? 'This account is not an admin. Ask the owner to add you in Settings › Admins.' : '';
  if (!ok) return;
  me = (await getDoc(doc(db, 'customers', u.uid))).data() || { name: 'Crunchi' };
  $('#tabs').innerHTML = TABS.map(([id, l]) => `<button type="button" class="chip" data-tab="${id}" aria-pressed="${tab === id}">${l}</button>`).join('');
  subs.push(onSnapshot(doc(db, 'settings', 'site'), s => { site = s.data() || {}; applyColors(site.colors); rerender(['settings', 'menu', 'customers']); }));
  subs.push(onSnapshot(doc(db, 'settings', 'builder'), s => { builder = s.data() || {}; rerender(['menu']); }));
  subs.push(onSnapshot(query(collection(db, 'items'), orderBy('sort')), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })); rerender(['menu']); }));
  subs.push(onSnapshot(query(collection(db, 'offers'), orderBy('sort')), s => { offers = s.docs.map(d => ({ id: d.id, ...d.data() })); rerender(['offers']); }));
  let known = null;
  subs.push(onSnapshot(query(collection(db, 'orders'), where('status', 'in', ['new', 'preparing', 'ready', 'out']), orderBy('createdAt')), s => {
    live = s.docs.map(d => ({ id: d.id, ...d.data() }));
    const ids = new Set(live.map(o => o.id));
    if (known && live.some(o => !known.has(o.id))) { beep(); toast('New order!'); }
    known = ids; const n = live.filter(o => o.status === 'new').length;
    document.title = (n ? `(${n}) ` : '') + 'Crunchi Admin'; rerender(['orders']);
  }));
  subs.push(onSnapshot(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(100)), s => {
    posts = s.docs.map(d => ({ id: d.id, ...d.data() })); pendingPosts = posts.filter(p => p.status === 'pending');
    const t = document.querySelector('[data-tab="community"]'); if (t) t.textContent = 'Community' + (pendingPosts.length ? ` (${pendingPosts.length})` : '');
    rerender(['community']);
  }));
  render();
});
$('#tabs').addEventListener('click', e => { const t = e.target.closest('[data-tab]'); if (!t) return; tab = t.dataset.tab; document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-pressed', x === t)); render(); });
const rerender = tabs => { if (tabs.includes(tab) && !$('#sheet').classList.contains('on')) render(); };
function beep() { try { const a = new AudioContext(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.25); } catch (e) {} }
function render() { ({ dash, reports, stock, expenses, suppliers, orders: renderOrders, menu, offers: renderOffers, promos, community, customers: renderCustomers, settings })[tab](); }
const V = html => { $('#view').innerHTML = html; };

/* ---------- sheet ---------- */
const openSheet = html => { const sb = $('#sheetBox'); sb.oninput = sb.onchange = sb.onclick = null; sb.innerHTML = html; $('#sheet').classList.add('on'); };
const closeSheet = () => { $('#sheet').classList.remove('on'); stopScan(); render(); };
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#sheet').classList.contains('on')) closeSheet(); });
const head = t => `<div class="row" style="align-items:center;margin-bottom:8px"><h3 class="big" style="font-size:24px">${esc(t)}</h3><button class="btn ghost small" type="button" data-close aria-label="Close">✕</button></div>`;
const val = id => $('#' + id).value.trim();

/* ---------- phone alerts for new orders ---------- */
async function adminPushBox() {
  const box = $('#adminPush'); if (!box) return; const st = await pushState();
  box.innerHTML = st === 'on' ? '🔔 <b>Phone alerts are on</b> for this device. You get a notification for every new order, even with the app closed. <button type="button" class="btn ghost small" id="aPushOff">Turn off</button>'
    : st === 'off' ? '🔕 Get a phone notification for every new order, even when this page is closed.<br><button type="button" class="btn small" id="aPushOn">🔔 Turn on order alerts on this device</button>'
    : st === 'denied' ? 'Notifications are blocked for this site on this device. Allow them in the browser or phone settings, then reload.'
    : st === 'ios-install' ? 'On iPhone: open the app link in Safari, tap Share ⬆️ → "Add to Home Screen", open Crunchi from the Home Screen, log in, then turn on order alerts in 🔔.'
    : "This browser can't show notifications.";
}
document.addEventListener('click', async e => {
  if (e.target.id !== 'aPushOn' && e.target.id !== 'aPushOff') return;
  try { e.target.disabled = true; if (e.target.id === 'aPushOn') { await turnOnPush(savePushSub); toast('Order alerts on 🔔'); } else await turnOffPush(removePushSub); }
  catch (err) { toast(err.message === 'denied' ? 'Notifications were not allowed.' : errMsg(err)); }
  adminPushBox();
});
try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}

/* ---------- dashboard ---------- */
/* Sales dashboard: live KPIs vs previous period, trend, channel, payment, top items, open shifts. Colors validated (dataviz) on #0E3B2C. */
const C1 = '#C2930C', C2 = '#4F95DD', C3 = '#D06A97', C4 = '#9B7FD1', C5 = '#3FA58A', CPREV = '#9FB5AA';
// Where an order came from. Counter sales carry a channel; everything else is the app. Colours validated (incl. colour-blind) on #0E3B2C, always shown with a label.
const CH_NAMES = { walkin: 'Walk-in', whatsapp: 'WhatsApp', phone: 'Phone', instagram: 'Instagram' };
const chOf = o => (o.source === 'pos' || o.source === 'counter' ? CH_NAMES[o.channel] || 'Walk-in' : 'App');
const CH_COL = { 'Walk-in': C1, App: C2, WhatsApp: C3, Phone: C4, Instagram: C5 };
let dashP = 'today', dashTimer = null, dashBusy = false;
const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month']];
function dashRange() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  if (dashP === 'today') return { from: d0, to: add(d0, 1), pFrom: add(d0, -1), pTo: d0, hourly: true };
  if (dashP === 'yesterday') return { from: add(d0, -1), to: d0, pFrom: add(d0, -2), pTo: add(d0, -1), hourly: true };
  if (dashP === 'month') { const f = new Date(d0.getFullYear(), d0.getMonth(), 1), n = Math.round((add(d0, 1) - f) / 864e5); return { from: f, to: add(d0, 1), pFrom: new Date(f.getFullYear(), f.getMonth() - 1, 1), pTo: add(new Date(f.getFullYear(), f.getMonth() - 1, 1), n), hourly: false }; }
  const n = Number(dashP); return { from: add(d0, 1 - n), to: add(d0, 1), pFrom: add(d0, 1 - 2 * n), pTo: add(d0, 1 - n), hourly: false };
}
const tsOf = o => (o.createdAt && o.createdAt.toDate ? o.createdAt.toDate().getTime() : (o.createdAt && o.createdAt._ts) || 0);
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
const delta = (a, b) => { const d = pct(a, b); return d === null ? '<small class="note" style="display:block;margin:4px 0 0">no data before</small>' : `<small class="note" style="display:block;margin:4px 0 0">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}% vs previous</small>`; };
async function dash() {
  if (dashBusy) return; dashBusy = true;
  try {
    const R = dashRange();
    if (!$('#dashBody')) V(`<div class="row" style="align-items:center;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Sales dashboard</h2><span class="note" id="dashLive" style="margin:0"></span></div>
      <div class="acts" style="margin:12px 0" id="dashFilters">${PERIODS.map(([k, l]) => `<button class="chip" type="button" data-dp="${k}" aria-pressed="${dashP === k}">${l}</button>`).join('')}</div>
      <div id="dashBody"><div class="empty">Loading…</div></div><div id="dashTip" role="tooltip" style="position:fixed;pointer-events:none;background:#06261C;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:13px;display:none;z-index:40;max-width:240px"></div>`);
    const [snap, sh] = await Promise.all([getDocs(query(collection(db, 'orders'), where('createdAt', '>=', Timestamp.fromDate(R.pFrom)))), getDocs(query(collection(db, 'shifts'), where('status', '==', 'open')))]);
    if (tab !== 'dash') return;
    const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const inR = (o, a, b) => { const t = tsOf(o); return t >= a.getTime() && t < b.getTime(); };
    const cur = all.filter(o => o.status === 'completed' && inR(o, R.from, R.to)), prev = all.filter(o => o.status === 'completed' && inR(o, R.pFrom, R.pTo));
    const pending = all.filter(o => o.source !== 'pos' && ['new', 'preparing', 'ready', 'out'].includes(o.status) && inR(o, R.from, R.to));
    const sum = (a, f) => a.reduce((t, o) => t + (Number(f(o)) || 0), 0);
    const sales = sum(cur, o => o.total), pSales = sum(prev, o => o.total), cogs = sum(cur, o => o.cogs || 0), pCogs = sum(prev, o => o.cogs || 0), costed = cur.some(o => o.cogs > 0);
    // buckets
    let keys, label, bucket;
    if (R.hourly) {
      const hs = new Set([15, 16, 17, 18, 19, 20, 21, 22, 23]); [...cur, ...prev].forEach(o => hs.add(new Date(tsOf(o)).getHours()));
      keys = [...hs].sort((a, b) => ((a + 18) % 24) - ((b + 18) % 24)); label = h => `${String(h).padStart(2, '0')}:00`; bucket = o => new Date(tsOf(o)).getHours();
    } else {
      const n = Math.round((R.to - R.from) / 864e5); keys = [...Array(n).keys()]; bucket = o => Math.floor((tsOf(o) - R.from.getTime()) / 864e5);
      label = i => { const d = new Date(R.from); d.setDate(d.getDate() + i); return d.toLocaleDateString(undefined, n > 8 ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' }); };
    }
    const pBucket = R.hourly ? bucket : (o => Math.floor((tsOf(o) - R.pFrom.getTime()) / 864e5));
    const series = keys.map(k => ({ k, l: label(k), c: sum(cur.filter(o => bucket(o) === k && (o.source === 'pos' || o.source === 'counter')), o => o.total), a: sum(cur.filter(o => bucket(o) === k && o.source !== 'pos' && o.source !== 'counter'), o => o.total), p: sum(prev.filter(o => pBucket(o) === k), o => o.total), n: cur.filter(o => bucket(o) === k).length }));
    // trend chart: stacked bars (counter + app), previous period as dashed line
    const W = 760, H = 250, padL = 52, padB = 30, padT = 12, cw = W - padL - 8, ch = H - padB - padT;
    const max = Math.max(1, ...series.map(x => Math.max(x.c + x.a, x.p))); const nice = v => { const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1); };
    const top = nice(max), y = v => padT + ch - (v / top) * ch, bw = cw / series.length, gap = Math.min(10, bw * 0.3);
    const every = Math.ceil(series.length / 12);
    const bars = series.map((x, i) => { const x0 = padL + i * bw + gap / 2, w = Math.max(2, bw - gap), yc = y(x.c), ya = y(x.c + x.a);
      const tip = `<b>${esc(x.l)}</b><br>Sales ${money(x.c + x.a)} (${x.n})<br><span style="color:${C1}">■</span> Counter ${money(x.c)}<br><span style="color:${C2}">■</span> App ${money(x.a)}<br>Previous ${money(x.p)}`;
      return `<g data-tip="${esc(tip)}"><rect x="${x0 - gap / 2}" y="${padT}" width="${bw}" height="${ch}" fill="transparent"/>${x.c ? `<rect x="${x0}" y="${yc}" width="${w}" height="${Math.max(0, padT + ch - yc)}" fill="${C1}" rx="${x.a ? 0 : 3}"/>` : ''}${x.a ? `<rect x="${x0}" y="${ya}" width="${w}" height="${Math.max(0, yc - ya - (x.c ? 2 : 0))}" fill="${C2}" rx="3"/>` : ''}
        ${i % every === 0 ? `<text x="${x0 + w / 2}" y="${H - 10}" fill="var(--mute)" font-size="11" text-anchor="middle">${esc(x.l)}</text>` : ''}</g>`; }).join('');
    const line = series.map((x, i) => `${i ? 'L' : 'M'}${padL + i * bw + bw / 2},${y(x.p)}`).join(' ');
    const grid = [0, 0.5, 1].map(f => `<line x1="${padL}" x2="${W - 8}" y1="${y(top * f)}" y2="${y(top * f)}" stroke="var(--line)" stroke-width="1"/><text x="${padL - 6}" y="${y(top * f) + 4}" fill="var(--mute)" font-size="11" text-anchor="end">$${Math.round(top * f)}</text>`).join('');
    const trend = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Sales ${R.hourly ? 'by hour' : 'by day'}, counter and app, with previous period">${grid}${bars}<path d="${line}" fill="none" stroke="${CPREV}" stroke-width="2" stroke-dasharray="5 4" pointer-events="none"/></svg>`;
    const legend = `<div class="acts" style="gap:16px;font-size:13px;color:var(--soft)"><span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${C1}"></span> Counter</span><span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${C2}"></span> App</span><span><span style="display:inline-block;width:16px;border-top:2px dashed ${CPREV};vertical-align:middle"></span> Previous period</span></div>`;
    // horizontal bar list
    const hbars = (rows, color, fmt) => { const m = Math.max(1, ...rows.map(r => r.v)); return rows.length ? rows.map(r => `<div data-tip="${esc(`<b>${esc(r.k)}</b><br>${fmt(r)}`)}" style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;margin:8px 0"><div><div style="font-size:14px">${esc(r.k)}</div><div style="height:8px;margin-top:4px;border-radius:0 4px 4px 0;width:${Math.max(2, (r.v / m) * 100)}%;background:${r.c || color}"></div></div><div style="text-align:right;font-size:14px">${fmt(r)}</div></div>`).join('') : '<p class="note">No sales yet.</p>'; };
    const counterT = sum(cur.filter(o => o.source === 'pos'), o => o.total), appT = sales - counterT;
    const payG = {}; cur.forEach(o => { const k = (typeof o.payment === 'string' ? o.payment : o.payment && o.payment.method) || 'cash'; payG[k] = (payG[k] || 0) + (Number(o.total) || 0); });
    const PAYC = { cash: C1, whish: C2, card: C3 };
    const itemG = {}; cur.forEach(o => (o.items || []).forEach(l => { itemG[l.name] = itemG[l.name] || { q: 0, v: 0 }; itemG[l.name].q += l.q; itemG[l.name].v += l.price * l.q; }));
    const topItems = Object.entries(itemG).sort((a, b) => b[1].v - a[1].v).slice(0, 8).map(([k, x]) => ({ k, v: x.v, q: x.q }));
    // open shifts (live drawer)
    let shiftsHtml = '<p class="note">No shift open.</p>';
    const open = sh.docs.map(d => ({ id: d.id, ...d.data() }));
    if (open.length) {
      const sums = await Promise.all(open.map(x => rpc('pos_shift_summary', { p_id: x.id }).catch(() => null)));
      shiftsHtml = sums.filter(Boolean).map(x => `<div class="line"><div class="t"><b>${esc(x.staffName)}</b><small>since ${new Date(tsOf({ createdAt: x.openedAt })).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${x.summary.sales} sales · ${money(x.summary.net)}</small></div><div style="text-align:right"><small class="note" style="margin:0">Cash in drawer now</small><br><b>${money(x.summary.expected.usd)} + ${Math.round(x.summary.expected.lbp).toLocaleString('en-US')} LBP</b></div></div>`).join('');
    }
    const kpi = (t, v, d) => `<div class="stat">${t}<b>${v}</b>${d}</div>`;
    if (tab !== 'dash' || !$('#dashBody')) return;
    $('#dashBody').innerHTML = `<div class="stats">${kpi('Sales', money(sales), delta(sales, pSales))}${kpi('Orders', cur.length, delta(cur.length, prev.length))}${kpi('Average sale', money(cur.length ? sales / cur.length : 0), delta(cur.length ? sales / cur.length : 0, prev.length ? pSales / prev.length : 0))}
      ${costed ? kpi('Gross profit', money(sales - cogs), delta(sales - cogs, pSales - pCogs)) : kpi('In progress', pending.length, '<small class="note" style="display:block;margin:4px 0 0">app orders not completed yet</small>')}</div>
      ${pending.length && costed ? `<p class="note">${pending.length} app order(s) still in progress are not counted yet.</p>` : ''}
      <div class="card" style="margin-top:16px;padding:16px"><div class="row" style="align-items:center;flex-wrap:wrap;gap:8px"><h3 style="margin:0">Sales ${R.hourly ? 'by hour' : 'by day'}</h3>${legend}</div>${trend}</div>
      <div class="two" style="margin-top:16px"><div class="card" style="padding:16px"><h3 style="margin-top:0">Where sales come from</h3>${hbars(Object.entries(cur.reduce((g, o) => { const k = chOf(o); g[k] = (g[k] || 0) + (Number(o.total) || 0); return g; }, {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v, c: CH_COL[k] || C1 })), C1, r => `${money(r.v)} · ${sales ? Math.round((r.v / sales) * 100) : 0}%`)}
        <h3>Payment</h3>${hbars(Object.entries(payG).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k: k[0].toUpperCase() + k.slice(1), v, c: PAYC[k] || C3 })), C1, r => money(r.v))}</div>
      <div class="card" style="padding:16px"><h3 style="margin-top:0">Top items</h3>${hbars(topItems, C1, r => `${money(r.v)} · ${r.q}×`)}</div></div>
      <div class="card" style="margin-top:16px;padding:16px"><h3 style="margin-top:0">Counter right now</h3>${shiftsHtml}</div>
      <p class="note">Updates every 30 seconds. Full tables, cashiers, discounts and CSV export are in <b>Reports</b>.</p>`;
    $('#dashLive').textContent = `● Live · updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  } catch (e) { if ($('#dashBody')) $('#dashBody').innerHTML = `<div class="empty">Couldn't load the dashboard: ${esc(errMsg(e))}</div>`; }
  finally { dashBusy = false; }
  clearInterval(dashTimer); dashTimer = setInterval(() => { if (tab === 'dash' && !document.hidden && !$('#sheet').classList.contains('on')) dash(); else if (tab !== 'dash') clearInterval(dashTimer); }, 30000);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-dp]'); if (!b) return; dashP = b.dataset.dp; document.querySelectorAll('[data-dp]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#dashBody').innerHTML = '<div class="empty">Loading…</div>'; dash(); });
document.addEventListener('mousemove', e => { const tip = $('#dashTip'); if (!tip) return; const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tip.style.display = 'none'; return; } tip.innerHTML = t.dataset.tip; tip.style.display = 'block'; const x = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8); tip.style.left = x + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });

/* ---------- orders ---------- */
/* ---------- stock & costs ---------- */
let stockSub = 'ing', ings = [], recipes = null;
const UNITS = ['g', 'ml', 'pcs'];
const qfmt = n => (Math.round((Number(n) || 0) * 1000) / 1000).toLocaleString('en-US');
const ingName = id => (ings.find(i => i.id === id) || {}).name || '(deleted)';
const ingCost = id => Number((ings.find(i => i.id === id) || {}).cost) || 0;
const recCost = rec => (rec || []).reduce((t, e) => t + ingCost(e.ing) * (Number(e.qty) || 0), 0);
async function loadStock() {
  const [a, r] = await Promise.all([getDocs(collection(db, 'ingredients')), getDoc(doc(db, 'recipes', 'all'))]);
  ings = a.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => i.active !== false).sort((x, y) => String(x.name).localeCompare(y.name));
  recipes = r.exists() ? r.data() : {}; recipes.items ||= {}; recipes.builder ||= {}; recipes.offers ||= {}; recipes.rewards ||= {};
  ['bases', 'flavors', 'toppings'].forEach(k => { recipes.builder[k] ||= {}; });
}
async function stock() {
  const vw = $('#view'); vw.onclick = vw.onchange = vw.oninput = null;
  V('<h2>Stock</h2><div class="empty">Loading…</div>');
  await loadStock(); if (tab !== 'stock') return;
  const subs = [['ing', 'Ingredients'], ['rec', 'Recipes & costs'], ['hist', 'History']];
  const head = `<h2>Stock</h2><p class="sub">Stock goes down automatically when a sale is completed (counter or app) using each item's recipe, and comes back if the sale is cancelled.</p>
    <div class="acts" style="margin:12px 0">${subs.map(([k, l]) => `<button class="chip" type="button" data-ss="${k}" aria-pressed="${stockSub === k}">${l}</button>`).join('')}</div>`;
  if (stockSub === 'ing') {
    const value = ings.reduce((t, i) => t + Math.max(Number(i.stock) || 0, 0) * (Number(i.cost) || 0), 0);
    const low = ings.filter(i => i.lowAt != null && i.lowAt !== '' && Number(i.stock) <= Number(i.lowAt));
    V(head + `<div class="stats"><div class="stat">Stock value<b>${money(value)}</b></div><div class="stat">Ingredients<b>${ings.length}</b></div><div class="stat">Low or out<b style="${low.length ? 'color:var(--bad)' : ''}">${low.length}</b></div></div>
      <div class="acts" style="margin:14px 0"><button class="btn small" type="button" id="stRecv">+ Receive stock</button><button class="btn ghost small" type="button" id="stWaste">Waste / adjust</button><button class="btn ghost small" type="button" id="stCount">Stock count</button><button class="btn ghost small" type="button" id="stNew">+ New ingredient</button></div>
      <div class="scroll"><table><thead><tr><th>Ingredient</th><th class="num">In stock</th><th class="num">Low at</th><th class="num">Avg cost</th><th class="num">Value</th><th></th></tr></thead><tbody>
      ${ings.length ? ings.map(i => { const st = Number(i.stock) || 0, isLow = i.lowAt != null && i.lowAt !== '' && st <= Number(i.lowAt);
        return `<tr><td><b>${esc(i.name)}</b> ${st <= 0 ? '<span class="pill cancelled">out</span>' : isLow ? '<span class="pill new">low</span>' : ''}</td><td class="num" style="${st < 0 ? 'color:var(--bad)' : ''}">${qfmt(st)} ${esc(i.unit)}</td><td class="num">${i.lowAt != null && i.lowAt !== '' ? qfmt(i.lowAt) + ' ' + esc(i.unit) : '—'}</td>
        <td class="num">${money((Number(i.cost) || 0) * (i.unit === 'pcs' ? 1 : 1000)).replace('$', '$')}/${i.unit === 'pcs' ? 'pc' : i.unit === 'g' ? 'kg' : 'L'}</td><td class="num">${money(Math.max(st, 0) * (Number(i.cost) || 0))}</td><td><button class="btn ghost small" type="button" data-ied="${esc(i.id)}">Edit</button></td></tr>`; }).join('')
        : '<tr><td colspan="6">No ingredients yet. Add what you buy: Nutella, milk, crepe batter, cups…</td></tr>'}</tbody></table></div>
      <p class="note">Negative stock means more was sold than was recorded as received. Record purchases or do a stock count to fix it.</p>`);
    const ingSel = id => `<select id="${id}">${ings.map(i => `<option value="${esc(i.id)}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select>`;
    const unitHint = () => { const sel = $('#rIng'); const i = ings.find(x => x.id === (sel ? sel.value : ings[0] && ings[0].id)) || {}; return i.unit === 'g' ? 'grams (1 kg = 1000)' : i.unit === 'ml' ? 'ml (1 L = 1000)' : 'pieces'; };
    $('#stNew').onclick = () => ingSheet(null);
    $('#view').querySelectorAll('[data-ied]').forEach(b => { b.onclick = () => ingSheet(ings.find(i => i.id === b.dataset.ied)); });
    $('#stRecv').onclick = () => {
      if (!ings.length) return toast('Add an ingredient first');
      openSheet(head2('Receive stock') + `<label for="rIng">Ingredient</label>${ingSel('rIng')}<label for="rQty">Quantity received, in <span id="rU">${unitHint()}</span></label><input id="rQty" type="number" min="0" step="any" inputmode="decimal">
        <label for="rCost">Total paid ($)</label><input id="rCost" type="number" min="0" step="0.01" inputmode="decimal"><label for="rNote">Note</label><input id="rNote" maxlength="200"><p class="note">Bought from a supplier (paid or on credit)? Use <b>Suppliers → Record purchase</b> instead: it adds the stock and tracks what you owe.</p>
        <p class="note" id="rPer"></p><button class="btn" type="button" id="rOk" style="margin-top:12px">Save purchase</button>`);
      const per = () => { const q = Number($('#rQty').value), c = Number($('#rCost').value); const i = ings.find(x => x.id === $('#rIng').value) || {}; $('#rU').textContent = unitHint(); $('#rPer').textContent = q > 0 && c >= 0 ? `= ${money(c / q * (i.unit === 'pcs' ? 1 : 1000))} per ${i.unit === 'pcs' ? 'piece' : i.unit === 'g' ? 'kg' : 'litre'}` : ''; };
      $('#sheetBox').oninput = per; $('#rIng').onchange = per;
      $('#rOk').onclick = async () => { try { await rpc('stock_receive', { p_ing: $('#rIng').value, p_qty: Number($('#rQty').value), p_total_cost: Number($('#rCost').value), p_note: val('rNote') }); toast('Stock received'); closeSheet(); } catch (e) { toast(errMsg(e)); } };
    };
    $('#stWaste').onclick = () => {
      if (!ings.length) return toast('Add an ingredient first');
      openSheet(head2('Waste / adjust') + `<label for="rIng">Ingredient</label>${ingSel('rIng')}<div class="acts" style="margin-top:10px"><button class="chip" type="button" data-wt="waste" aria-pressed="true">Waste (thrown away)</button><button class="chip" type="button" data-wt="adjust" aria-pressed="false">Correction (+ or −)</button></div>
        <label for="wQty">Quantity, in <span id="rU">${unitHint()}</span></label><input id="wQty" type="number" step="any" inputmode="decimal" placeholder="e.g. 200"><label for="wWhy">Reason</label><input id="wWhy" maxlength="200" placeholder="Expired, dropped, staff meal…">
        <button class="btn" type="button" id="wOk" style="margin-top:12px">Save</button>`);
      let wt = 'waste';
      $('#rIng').onchange = () => { $('#rU').textContent = unitHint(); };
      $('#sheetBox').querySelectorAll('[data-wt]').forEach(b => { b.onclick = () => { wt = b.dataset.wt; $('#sheetBox').querySelectorAll('[data-wt]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#wQty').placeholder = wt === 'waste' ? 'e.g. 200' : 'e.g. -200 or 150'; }; });
      $('#wOk').onclick = async () => { const q = Number($('#wQty').value); if (!q) return toast('Enter a quantity');
        try { await rpc('stock_adjust', { p_ing: $('#rIng').value, p_delta: wt === 'waste' ? -Math.abs(q) : q, p_type: wt, p_note: val('wWhy') }); toast('Saved'); closeSheet(); } catch (e) { toast(errMsg(e)); } };
    };
    $('#stCount').onclick = () => {
      if (!ings.length) return toast('Add an ingredient first');
      openSheet(head2('Stock count') + `<p class="note">Count what is really on the shelves. Leave a line empty to skip it. Differences are saved in History.</p>
        <div class="scroll"><table><thead><tr><th>Ingredient</th><th class="num">System</th><th class="num">Counted</th></tr></thead><tbody>${ings.map(i => `<tr><td>${esc(i.name)}</td><td class="num">${qfmt(i.stock)} ${esc(i.unit)}</td><td class="num"><input data-cnt="${esc(i.id)}" type="number" min="0" step="any" inputmode="decimal" style="width:110px;margin:0"></td></tr>`).join('')}</tbody></table></div>
        <label for="cNote">Note</label><input id="cNote" maxlength="200" placeholder="e.g. Monday count"><button class="btn" type="button" id="cOk" style="margin-top:12px">Save count</button>`);
      $('#cOk').onclick = async () => {
        const counts = [...$('#sheetBox').querySelectorAll('[data-cnt]')].filter(x => x.value !== '').map(x => ({ ing: x.dataset.cnt, qty: Number(x.value) }));
        if (!counts.length) return toast('Enter at least one count');
        try { const r = await rpc('stock_count', { p_counts: counts, p_note: val('cNote') }); toast(`${r.changed} changed · value difference ${money(r.valueDiff)}`); closeSheet(); } catch (e) { toast(errMsg(e)); }
      };
    };
  } else if (stockSub === 'rec') {
    renderRecipes(head);
  } else {
    const ms2 = (await getDocs(query(collection(db, 'stock_moves'), orderBy('at', 'desc'), limit(300)))).docs.map(d => d.data());
    if (tab !== 'stock' || stockSub !== 'hist') return;
    const TYPE = { sale: 'Sale', return: 'Sale cancelled', purchase: 'Purchase', waste: 'Waste', adjust: 'Correction', count: 'Stock count' };
    V(head + `<div class="acts" style="margin-bottom:10px"><select id="hIng" style="width:auto"><option value="">All ingredients</option>${ings.map(i => `<option value="${esc(i.id)}">${esc(i.name)}</option>`).join('')}</select>
      <select id="hType" style="width:auto"><option value="">All types</option>${Object.entries(TYPE).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div><div id="hList"></div><p class="note">Latest 300 movements.</p>`);
    const draw = () => { const fi = $('#hIng').value, ft = $('#hType').value; const l = ms2.filter(m => (!fi || m.ing === fi) && (!ft || m.type === ft));
      $('#hList').innerHTML = `<div class="scroll"><table><thead><tr><th>When</th><th>Ingredient</th><th>Type</th><th class="num">Change</th><th class="num">After</th><th>Note</th><th>By</th></tr></thead><tbody>${l.length ? l.map(m => `<tr><td>${m.at ? m.at.toDate().toLocaleString() : ''}</td><td>${esc(m.ingName)}</td><td>${TYPE[m.type] || esc(m.type)}</td><td class="num" style="color:${m.delta < 0 ? 'var(--bad)' : '#7FE0A8'}">${m.delta > 0 ? '+' : ''}${qfmt(m.delta)} ${esc(m.unit || '')}</td><td class="num">${qfmt(m.after)}</td><td>${esc(m.note || '')}</td><td>${esc(m.by || '')}</td></tr>`).join('') : '<tr><td colspan="7">No movements.</td></tr>'}</tbody></table></div>`; };
    $('#hIng').onchange = draw; $('#hType').onchange = draw; draw();
  }
  $('#view').querySelectorAll('[data-ss]').forEach(b => { b.onclick = () => { stockSub = b.dataset.ss; stock(); }; });
}
const head2 = t => `<div class="row" style="align-items:center;margin-bottom:8px"><h3 class="big" style="font-size:24px">${esc(t)}</h3><button class="btn ghost small" type="button" data-close aria-label="Close">✕</button></div>`;
function ingSheet(i) {
  const x = i || { name: '', unit: 'g', cost: 0, lowAt: '' };
  const per = x.unit === 'pcs' ? 1 : 1000;
  openSheet(head2(i ? 'Edit ingredient' : 'New ingredient') + `<label for="iName">Name</label><input id="iName" value="${esc(x.name)}" placeholder="e.g. Nutella" maxlength="60">
    <label for="iUnit">Counted in</label><select id="iUnit">${UNITS.map(u => `<option value="${u}"${u === x.unit ? ' selected' : ''}>${u === 'g' ? 'grams (g)' : u === 'ml' ? 'millilitres (ml)' : 'pieces (pcs)'}</option>`).join('')}</select>
    <label for="iCost">Cost per <span id="iPer">${x.unit === 'pcs' ? 'piece' : x.unit === 'g' ? 'kg' : 'litre'}</span> ($)</label><input id="iCost" type="number" min="0" step="0.01" value="${x.cost ? Math.round(x.cost * per * 10000) / 10000 : ''}" placeholder="Set automatically when you receive stock">
    <label for="iLow">Warn me when stock falls to (in its unit, optional)</label><input id="iLow" type="number" min="0" step="any" value="${x.lowAt ?? ''}">
    ${i ? `<p class="note">In stock: ${qfmt(x.stock)} ${esc(x.unit)}. Quantities change only through Receive, Waste and Stock count.</p>` : '<p class="note">Starts at 0. Use "Receive stock" or "Stock count" to set what you have.</p>'}
    <div class="acts" style="margin-top:12px"><button class="btn" type="button" id="iOk">Save</button>${i ? '<button class="btn ghost" type="button" id="iOff">Remove</button>' : ''}</div>`);
  $('#iUnit').onchange = () => { const u = $('#iUnit').value; $('#iPer').textContent = u === 'pcs' ? 'piece' : u === 'g' ? 'kg' : 'litre'; };
  $('#iOk').onclick = async () => {
    const name = val('iName'), unit = $('#iUnit').value, c = $('#iCost').value === '' ? null : Number($('#iCost').value) / (unit === 'pcs' ? 1 : 1000), low = $('#iLow').value === '' ? null : Number($('#iLow').value);
    if (!name) return toast('Enter a name');
    if (ings.some(o => o.name.toLowerCase() === name.toLowerCase() && (!i || o.id !== i.id))) return toast('An ingredient with this name already exists');
    try {
      if (i) await updateDoc(doc(db, 'ingredients', i.id), { name, unit, lowAt: low, ...(c != null ? { cost: c } : {}) });
      else await setDoc(doc(collection(db, 'ingredients')), { name, unit, cost: c || 0, lowAt: low, stock: 0, active: true });
      toast('Saved'); closeSheet();
    } catch (e) { toast(errMsg(e)); }
  };
  if ($('#iOff')) $('#iOff').onclick = async e => { if (!confirmTwice(e.target)) return; await updateDoc(doc(db, 'ingredients', i.id), { active: false }); toast('Removed'); closeSheet(); };
}
// Recipe editors. Keys: items|<id>|base, items|<id>|sizes|<label>, items|<id>|flavors|<flavor>, builder|bases|<name>, builder|flavors|<name>, builder|toppings|<name>, offers|<id>
const rGet = path => { const k = path.split('|'); let o = recipes; for (const p of k.slice(0, -1)) { o[p] ||= {}; o = o[p]; } return o[k[k.length - 1]] ||= []; };
const rSet = (path, list) => { const k = path.split('|'); let o = recipes; for (const p of k.slice(0, -1)) { o[p] ||= {}; o = o[p]; } if (list.length) o[k[k.length - 1]] = list; else delete o[k[k.length - 1]]; };
function editor(path, label, price) {
  const rec = rGet(path);
  const opts = id => ings.map(i => `<option value="${esc(i.id)}"${i.id === id ? ' selected' : ''}>${esc(i.name)}</option>`).join('');
  return `<div class="card" style="padding:12px;margin:8px 0" data-ed="${esc(path)}"><div class="row" style="align-items:center"><b>${esc(label)}</b><span class="note" style="margin:0" data-cost="${esc(path)}" data-price="${price ?? ''}"></span></div>
    ${rec.map((e, j) => `<div class="acts" style="margin-top:6px;align-items:center"><select data-ri="${j}" style="flex:2;margin:0"><option value="">— ingredient —</option>${opts(e.ing)}</select><input data-rq="${j}" type="number" min="0" step="any" value="${e.qty ?? ''}" style="flex:1;margin:0" placeholder="qty"><span class="note" style="margin:0;width:34px">${esc((ings.find(i => i.id === e.ing) || {}).unit || '')}</span><button class="btn ghost small" type="button" data-rx="${j}" aria-label="Remove">✕</button></div>`).join('')}
    <button class="btn ghost small" type="button" data-radd style="margin-top:6px">+ ingredient</button></div>`;
}
function costLabel(path) {
  const el = document.querySelector(`[data-cost="${CSS.escape(path)}"]`); if (!el) return;
  const c = recCost(rGet(path)), price = el.dataset.price === '' ? null : Number(el.dataset.price);
  el.textContent = `cost ${money(c)}` + (price ? ` · price ${money(price)} · margin ${Math.round((1 - c / price) * 100)}%` : '');
}
function renderRecipes(head) {
  if (!ings.length) { V(head + '<div class="empty">Add your ingredients first (Ingredients → + New ingredient), then come back to set recipes.</div>'); return; }
  const its = items.slice().sort((a, b) => (a.section || '').localeCompare(b.section || '') || (a.sort ?? 0) - (b.sort ?? 0));
  const enN = s => String(s || '').split(' / ')[0].trim();
  const itemBlock = x => {
    const sz = x.sizes || [], fl = x.flavors || [];
    return `<details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center;gap:10px">${esc(enN(x.name))} <span class="note" style="margin:0" data-sum="items|${esc(x.id)}"></span></summary>
      ${editor(`items|${x.id}|base`, sz.length ? 'Used by every size (cup, lid…)' : 'Recipe', sz.length ? null : x.price)}
      ${sz.map(z => editor(`items|${x.id}|sizes|${enN(z.label)}`, 'Size ' + enN(z.label), z.price)).join('')}
      ${fl.length ? `<p class="note">Extra per flavor (only what changes between flavors):</p>${fl.map(f => editor(`items|${x.id}|flavors|${enN(f)}`, 'Flavor: ' + enN(f))).join('')}` : ''}</details>`;
  };
  const B = builder || {};
  V(head + `<p class="note">For each thing you sell, list what it uses. Costs come from your purchases. Margin = how much of the price is left after ingredients.</p>
    <div class="acts" style="margin:10px 0"><button class="btn" type="button" id="recSave">Save recipes</button></div>
    <h3>Menu items</h3>${its.map(itemBlock).join('')}
    ${(B.bases || []).length ? `<h3>Build your sweet</h3>
      <details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center">Bases</summary>${B.bases.map(b => editor(`builder|bases|${enN(b.name)}`, enN(b.name), b.price)).join('')}</details>
      <details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center">Flavors</summary>${(B.tiers || []).flatMap(t => t.flavors.map(f => editor(`builder|flavors|${enN(f)}`, `${enN(f)} (${enN(t.name)})`, Number(t.fee) || null))).join('')}</details>
      <details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center">Toppings</summary>${(B.toppings || []).map(t => editor(`builder|toppings|${enN(t.name)}`, enN(t.name), t.price)).join('')}</details>` : ''}
    ${(site.rewards || []).length ? `<h3>Rewards (free items given for points)</h3><details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center">Rewards</summary>${site.rewards.map(r => editor(`rewards|${enN(r.label)}`, enN(r.label) + ` (${r.points} pts)`)).join('')}</details>` : ''}
    ${offers.length ? `<h3>Offers</h3><details class="card" style="margin-bottom:10px"><summary style="cursor:pointer;font-weight:700;min-height:40px;display:flex;align-items:center">Offers</summary>${offers.map(o => editor(`offers|${o.id}`, enN(o.title), o.price)).join('')}</details>` : ''}
    <button class="btn" type="button" id="recSave2" style="margin:10px 0 24px">Save recipes</button>`);
  const refreshAll = () => { document.querySelectorAll('[data-cost]').forEach(el => costLabel(el.dataset.cost));
    its.forEach(x => { const el = document.querySelector(`[data-sum="items|${CSS.escape(x.id)}"]`); if (!el) return; const base = recCost(rGet(`items|${x.id}|base`));
      const vs = (x.sizes || []).length ? x.sizes.map(z => [z.price, base + recCost(rGet(`items|${x.id}|sizes|${enN(z.label)}`))]) : [[x.price, base]];
      const fl = (x.flavors || []).map(f => recCost(rGet(`items|${x.id}|flavors|${enN(f)}`))); const flMax = fl.length ? Math.max(...fl) : 0;
      const any = vs.some(v => v[1] > 0) || flMax > 0; el.textContent = any ? vs.map(([p, c]) => `${money(c + flMax)} → ${Math.round((1 - (c + flMax) / p) * 100)}%`).join(' · ') : 'no recipe yet'; }); };
  const box = $('#view');
  const rows = ed => [...ed.querySelectorAll('[data-ri]')].map(s => ({ ing: s.value, qty: Number(ed.querySelector(`[data-rq="${s.dataset.ri}"]`).value) || 0 }));
  const redraw = ed => { ed.outerHTML = editor(ed.dataset.ed, ed.querySelector('b').textContent, ed.querySelector('[data-cost]').dataset.price || null); };
  box.oninput = e => { const ed = e.target.closest('[data-ed]'); if (!ed) return; rSet(ed.dataset.ed, rows(ed)); refreshAll(); };
  box.onchange = e => { const ed = e.target.closest('[data-ed]'); if (!ed) return; rSet(ed.dataset.ed, rows(ed)); if (e.target.matches('[data-ri]')) redraw(ed); refreshAll(); };
  const prune = o => { if (Array.isArray(o)) return o.filter(r => r.ing && Number(r.qty) > 0).map(r => ({ ing: r.ing, qty: Number(r.qty) })); const out = {}; for (const [k, v] of Object.entries(o || {})) { const pv = prune(v); if (Array.isArray(pv) ? pv.length : Object.keys(pv).length) out[k] = pv; } return out; };
  box.onclick = async e => {
    const ed = e.target.closest('[data-ed]');
    if (ed && e.target.matches('[data-radd]')) { const l = rows(ed); l.push({ ing: '', qty: '' }); rSet(ed.dataset.ed, l); redraw(ed); refreshAll(); return; }
    if (ed && e.target.matches('[data-rx]')) { const l = rows(ed); l.splice(+e.target.dataset.rx, 1); rSet(ed.dataset.ed, l); redraw(ed); refreshAll(); return; }
    if (e.target.id === 'recSave' || e.target.id === 'recSave2') {
      document.querySelectorAll('[data-ed]').forEach(x => rSet(x.dataset.ed, rows(x)));
      const clean = prune(recipes);
      try { await setDoc(doc(db, 'recipes', 'all'), { items: clean.items || {}, builder: clean.builder || {}, offers: clean.offers || {}, rewards: clean.rewards || {} }); toast('Recipes saved'); } catch (err) { toast(errMsg(err)); }
    }
  };
  refreshAll();
}

/* ---------- expenses ---------- */
let expMonth = new Date().toISOString().slice(0, 7);
const EXP_CATS_ADMIN = ['Rent', 'Salaries', 'Generator / electricity', 'Water', 'Internet & phone', 'Packaging', 'Delivery', 'Marketing', 'Maintenance', 'Supplies', 'Ingredients (small buy)', 'Taxes & fees', 'Other'];
async function expenses() {
  const vw = $('#view'); vw.onclick = vw.onchange = vw.oninput = null;
  V('<h2>Expenses</h2><div class="empty">Loading…</div>');
  const [y, m] = expMonth.split('-').map(Number); const first = `${expMonth}-01`, last = `${expMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const list = (await getDocs(query(collection(db, 'expenses'), where('date', '>=', first)))).docs.map(d => ({ id: d.id, ...d.data() })).filter(e => e.date <= last).sort((a, b) => b.date.localeCompare(a.date) || ms(b.at) - ms(a.at));
  if (tab !== 'expenses') return;
  const total = list.reduce((t, e) => t + (Number(e.amountUsd) || 0), 0), by = {}; list.forEach(e => { by[e.category] = (by[e.category] || 0) + (Number(e.amountUsd) || 0); });
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), rate = (site.pos || {}).lbpRate || 89500;
  V(`<h2>Expenses</h2><p class="sub">Everything you pay to run the shop, except ingredients (those come from Stock). Cash paid out at the counter shows up here too. Amounts in LBP are converted at the rate of the day you enter them.</p>
    <div class="acts" style="margin:12px 0;align-items:center"><button class="btn ghost small" type="button" data-mo="-1">‹</button><b>${new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="btn ghost small" type="button" data-mo="1">›</button></div>
    <div class="stats"><div class="stat">This month<b>${money(total)}</b></div>${Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `<div class="stat">${esc(k)}<b>${money(v)}</b></div>`).join('')}</div>
    <div class="card" style="margin:16px 0;max-width:760px"><b>Add an expense</b>
      <div class="two" style="margin:0;gap:12px"><div><label for="eDate">Date</label><input id="eDate" type="date" value="${today}"></div><div><label for="eCat">Category</label><input id="eCat" list="eCats" placeholder="e.g. Rent"><datalist id="eCats">${EXP_CATS_ADMIN.map(c => `<option value="${c}">`).join('')}</datalist></div></div>
      <div class="two" style="margin:0;gap:12px"><div><label for="eAmt">Amount</label><input id="eAmt" type="number" min="0" step="any" inputmode="decimal"></div><div><label for="eCur">Currency</label><select id="eCur"><option>USD</option><option>LBP</option></select></div></div>
      <label for="eNote">Note</label><input id="eNote" maxlength="200" placeholder="e.g. December rent">
      <button class="btn small" type="button" id="eAdd" style="margin-top:12px">Add expense</button> <span class="note">LBP rate used: ${Number(rate).toLocaleString('en-US')}</span></div>
    <div class="scroll"><table><thead><tr><th>Date</th><th>Category</th><th>Note</th><th class="num">Amount</th><th class="num">In $</th><th>From</th><th></th></tr></thead><tbody>
    ${list.length ? list.map(e => `<tr><td>${esc(e.date)}</td><td>${esc(e.category)}</td><td>${esc(e.note || '')}</td><td class="num">${e.currency === 'LBP' ? Math.round(e.amount).toLocaleString('en-US') + ' LBP' : money(e.amount)}</td><td class="num">${money(e.amountUsd)}</td><td>${e.paidFrom === 'drawer' ? `Drawer · ${esc(e.by || '')}` : e.paidFrom === 'supplier' ? 'Supplier bill' : 'Owner'}</td><td><button class="btn ghost small" type="button" data-edel="${esc(e.id)}">Delete</button></td></tr>`).join('') : '<tr><td colspan="7">No expenses this month.</td></tr>'}</tbody></table></div>`);
  vw.onclick = async e => {
    const mo = e.target.closest('[data-mo]'); if (mo) { const d = new Date(y, m - 1 + Number(mo.dataset.mo), 1); expMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; expenses(); return; }
    const del = e.target.closest('[data-edel]'); if (del) { if (!confirmTwice(del)) return; try { await deleteDoc(doc(db, 'expenses', del.dataset.edel)); toast('Deleted'); expenses(); } catch (err) { toast(errMsg(err)); } return; }
    if (e.target.id === 'eAdd') {
      const amount = Number(val('eAmt')), cur = $('#eCur').value, cat = val('eCat') || 'Other', date = $('#eDate').value;
      if (!(amount > 0)) return toast('Enter the amount'); if (!date) return toast('Pick a date');
      try { await addDoc(collection(db, 'expenses'), { date, category: cat, amount, currency: cur, rate: Number(rate), amountUsd: Math.round((cur === 'USD' ? amount : amount / rate) * 100) / 100, note: val('eNote'), paidFrom: 'owner', by: (me && me.name) || 'Owner', at: serverTimestamp() });
        toast('Expense added'); expMonth = date.slice(0, 7); expenses(); } catch (err) { toast(errMsg(err)); }
    }
  };
}

/* ---------- reports (counter + app) ---------- */
let rp = { preset: 'today' };
const rpRange = () => {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  switch (rp.preset) {
    case 'yesterday': return [add(d0, -1), d0];
    case 'week': return [add(d0, -6), add(d0, 1)];
    case 'month': return [new Date(d0.getFullYear(), d0.getMonth(), 1), add(d0, 1)];
    case 'lastmonth': return [new Date(d0.getFullYear(), d0.getMonth() - 1, 1), new Date(d0.getFullYear(), d0.getMonth(), 1)];
    case 'custom': return [new Date(rp.from + 'T00:00'), add(new Date(rp.to + 'T00:00'), 1)];
    default: return [d0, add(d0, 1)];
  }
};
const payOf = o => (typeof o.payment === 'string' ? o.payment : (o.payment && o.payment.method)) || 'cash';
const ms = v => (v && v.toDate ? v.toDate().getTime() : v && v._ts) || 0;
async function reports() {
  const [from, to] = rpRange(); const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const head = `<h2>Reports</h2><p class="sub">Counter and app sales together. Cancelled sales are listed separately and not counted.</p>
    <div class="acts" style="margin:12px 0">${[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'This month'], ['lastmonth', 'Last month']].map(([k, l]) => `<button class="chip" type="button" data-rp="${k}" aria-pressed="${rp.preset === k}">${l}</button>`).join('')}
    <input type="date" id="rpFrom" value="${iso(from)}" style="width:auto"> → <input type="date" id="rpTo" value="${iso(new Date(to.getTime() - 1))}" style="width:auto"><button class="btn ghost small" type="button" id="rpGo">Show</button></div>`;
  V(head + '<div class="empty">Loading…</div>');
  const [os, ss, ex, mv] = await Promise.all([getDocs(query(collection(db, 'orders'), where('createdAt', '>=', Timestamp.fromDate(from)))), getDocs(query(collection(db, 'shifts'), where('openedAt', '>=', Timestamp.fromDate(new Date(from.getTime() - 86400000))))),
    getDocs(query(collection(db, 'expenses'), where('date', '>=', iso(from)))), getDocs(query(collection(db, 'stock_moves'), where('at', '>=', Timestamp.fromDate(from))))]);
  if (tab !== 'reports') return;
  const all = os.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => ms(o.createdAt) < to.getTime());
  const done = all.filter(o => o.status === 'completed'), voids = all.filter(o => o.status === 'cancelled' && o.source === 'pos');
  const open = all.filter(o => o.source !== 'pos' && !['completed', 'cancelled'].includes(o.status));
  const shifts = ss.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => ms(x.openedAt) < to.getTime() && (ms(x.closedAt) || Date.now()) >= from.getTime()).sort((a, b) => ms(b.openedAt) - ms(a.openedAt));
  const sum = (a, f) => a.reduce((t, o) => t + (Number(f(o)) || 0), 0);
  const net = sum(done, o => o.total), gross = sum(done, o => o.subtotal ?? o.total), disc = sum(done, o => typeof o.discount === 'number' ? o.discount : (o.discount && o.discount.amount) || 0), cogs = sum(done, o => o.cogs || 0), costed = done.filter(o => o.cogs > 0).length;
  const group = (a, key, val) => { const g = {}; a.forEach(o => { const k = key(o); g[k] = g[k] || { n: 0, v: 0 }; g[k].n++; g[k].v += Number(val(o)) || 0; }); return Object.entries(g).sort((x, y) => y[1].v - x[1].v); };
  const byDrv = group(done.filter(o => o.driver), o => o.driver, o => o.deliveryFee || 0), byPromo = group(done.filter(o => o.promo), o => o.promo, o => o.discount || 0);
  const byCh = group(done, chOf, o => o.total), byPay = group(done, payOf, o => o.total), byStaff = group(done.filter(o => o.source === 'pos'), o => o.staffName || '—', o => o.total);
  const itemsG = {}; done.forEach(o => (o.items || []).forEach(l => { const k = l.name; itemsG[k] = itemsG[k] || { q: 0, v: 0 }; itemsG[k].q += l.q; itemsG[k].v += l.price * l.q; }));
  const topItems = Object.entries(itemsG).sort((a, b) => b[1].v - a[1].v);
  const lastDay = iso(new Date(to.getTime() - 1)), exps = ex.docs.map(d => d.data()).filter(e => e.date <= lastDay);
  const expTotal = sum(exps, e => e.amountUsd), expBy = group(exps, e => e.category || 'Other', e => e.amountUsd);
  const bought = mv.docs.map(d => d.data()).filter(m => m.type === 'purchase' && ms(m.at) < to.getTime()).reduce((t, m) => t + m.delta * (m.unitCost || 0), 0);
  const hours = Array(24).fill(0); done.forEach(o => { hours[new Date(ms(o.createdAt)).getHours()] += Number(o.total) || 0; }); const hmax = Math.max(1, ...hours);
  const tbl = (rows, cols) => `<div class="scroll"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${cols.length}">Nothing in this period.</td></tr>`}</tbody></table></div>`;
  const kv = arr => arr.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${money(x.v)}</td></tr>`).join('');
  const fmtL = n => Math.round(n).toLocaleString('en-US');
  V(head + `<div class="stats" style="margin-top:8px"><div class="stat">Net sales<b>${money(net)}</b></div><div class="stat">Sales<b>${done.length}</b></div><div class="stat">Average sale<b>${money(done.length ? net / done.length : 0)}</b></div><div class="stat">Discounts<b>${money(disc)}</b></div><div class="stat">Ingredient cost<b>${money(cogs)}</b></div><div class="stat">Gross profit<b>${money(net - cogs)}</b></div><div class="stat">Cancelled<b>${voids.length} · ${money(sum(voids, o => o.total))}</b></div></div>
    ${done.length && costed < done.length ? `<p class="note">Ingredient cost covers ${costed} of ${done.length} sales. Sales of items without a recipe (Stock → Recipes & costs), or made before recipes were set, count as $0 cost.</p>` : ''}
    ${open.length ? `<p class="note">${open.length} app order(s) in this period are not completed yet and are not counted.</p>` : ''}
    <div class="acts" style="margin:12px 0"><button class="btn small" type="button" id="csvSales">⬇ Sales lines (CSV / Excel)</button><button class="btn ghost small" type="button" id="csvShifts">⬇ Shifts (CSV)</button></div>
    <h3>Profit & loss</h3><div class="card" style="max-width:560px;padding:16px"><table><tbody>
      <tr><td>Sales</td><td class="num">${money(net)}</td></tr><tr><td>− Ingredient cost</td><td class="num">${money(cogs)}</td></tr><tr><td><b>Gross profit</b></td><td class="num"><b>${money(net - cogs)}</b></td></tr>
      ${expBy.map(([k, x]) => `<tr><td>− ${esc(k)}</td><td class="num">${money(x.v)}</td></tr>`).join('')}<tr><td>− Expenses total</td><td class="num">${money(expTotal)}</td></tr>
      <tr><td><b>Net profit</b></td><td class="num"><b style="color:${net - cogs - expTotal < 0 ? 'var(--bad)' : '#7FE0A8'}">${net - cogs - expTotal < 0 ? '−' : ''}${money(Math.abs(net - cogs - expTotal))}</b>${net ? ` (${Math.round((net - cogs - expTotal) / net * 100)}%)` : ''}</td></tr></tbody></table>
      <p class="note">Stock bought in this period: ${money(bought)} (cash spent on ingredients; profit uses what was actually used). Expenses are entered in the Expenses tab or as paid-outs at the counter.</p></div>
    <div class="two"><div><h3>By source</h3>${tbl(kv(byCh), ['Source', 'Sales', 'Total'])}<h3>By payment</h3>${tbl(kv(byPay), ['Method', 'Sales', 'Total'])}${byDrv.length ? `<h3>By driver</h3>${tbl(kv(byDrv), ['Driver', 'Deliveries', 'Delivery fees'])}` : ''}${byPromo.length ? `<h3>Promo codes</h3>${tbl(kv(byPromo), ['Code', 'Orders', 'Discount given'])}` : ''}<h3>By cashier</h3>${tbl(kv(byStaff), ['Cashier', 'Sales', 'Total'])}</div>
    <div><h3>Items</h3>${tbl(topItems.slice(0, 40).map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.q}</td><td>${money(x.v)}</td></tr>`).join(''), ['Item', 'Qty', 'Revenue'])}</div></div>
    <h3>Sales by hour</h3>${hours.map((v, h) => v ? `<div style="display:grid;grid-template-columns:56px minmax(0,1fr) 80px;gap:10px;align-items:center;margin:4px 0"><span>${String(h).padStart(2, '0')}:00</span><div class="bar" style="margin:0;background:var(--card)"><i style="width:${(v / hmax) * 100}%;background:var(--gold)"></i></div><span>${money(v)}</span></div>` : '').join('') || '<p class="note">No sales.</p>'}
    <h3>Shifts</h3>${tbl(shifts.map(x => { const m = x.summary || {}; const d = x.diff || {}; const bad = x.status === 'closed' && (Math.abs(d.usd || 0) >= 0.01 || (d.lbp || 0) !== 0);
      return `<tr><td>${esc(x.staffName || '')}</td><td>${new Date(ms(x.openedAt)).toLocaleString()}</td><td>${x.status === 'open' ? '<span class="pill ready">open</span>' : new Date(ms(x.closedAt)).toLocaleString()}</td><td>${x.status === 'closed' ? money(m.net) : '—'}</td>
      <td>${x.status === 'closed' ? `${money(m.expected.usd)} + ${fmtL(m.expected.lbp)} LBP` : '—'}</td><td>${x.status === 'closed' ? `${money(x.counted.usd)} + ${fmtL(x.counted.lbp)} LBP` : '—'}</td>
      <td style="${bad ? 'color:var(--bad);font-weight:700' : ''}">${x.status === 'closed' ? `${d.usd > 0 ? '+' : ''}${money(d.usd)} · ${d.lbp > 0 ? '+' : ''}${fmtL(d.lbp)} LBP` : '—'}</td><td>${esc(x.note || '')}</td></tr>`; }).join(''), ['Cashier', 'Opened', 'Closed', 'Net', 'Expected cash', 'Counted', 'Difference', 'Note'])}
    <h3>Cancelled sales</h3>${tbl(voids.map(o => `<tr><td>${esc(o.receiptNo || '')}</td><td>${new Date(ms(o.createdAt)).toLocaleString()}</td><td>${money(o.total)}</td><td>${esc(o.staffName || '')}</td><td>${esc((o.void || {}).by || '')}</td><td>${esc((o.void || {}).reason || '')}</td></tr>`).join(''), ['Receipt', 'Time', 'Total', 'Cashier', 'Cancelled by', 'Reason'])}
    <h3>Discounts given</h3>${tbl(done.filter(o => o.discount && o.discount.amount).map(o => `<tr><td>${esc(o.receiptNo || shortId(o.id))}</td><td>${esc(o.staffName || '')}</td><td>${money(o.discount.amount)}</td><td>${esc(o.discount.reason || '')}</td></tr>`).join(''), ['Receipt', 'Cashier', 'Amount', 'Reason'])}`);
  const dl = (name, rows) => { const csv = '﻿' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('#csvSales').onclick = () => dl(`crunchi-sales-${iso(from)}_${iso(new Date(to.getTime() - 1))}.csv`, [['date', 'time', 'receipt/order', 'source', 'status', 'cashier', 'member', 'item', 'detail', 'qty', 'unit price', 'line total', 'sale discount', 'sale total', 'payment'],
    ...all.filter(o => o.status === 'completed' || o.status === 'cancelled').flatMap(o => { const d = new Date(ms(o.createdAt)); return (o.items || []).map(l => [iso(d), d.toTimeString().slice(0, 5), o.receiptNo || shortId(o.id), chOf(o), o.status, o.staffName || '', o.memberId || '', l.name, l.detail || '', l.q, l.price, (l.price * l.q).toFixed(2), (o.discount && o.discount.amount) || 0, o.total, payOf(o)]); })]);
  $('#csvShifts').onclick = () => dl(`crunchi-shifts-${iso(from)}.csv`, [['cashier', 'opened', 'closed', 'status', 'sales', 'net', 'expected usd', 'expected lbp', 'counted usd', 'counted lbp', 'diff usd', 'diff lbp', 'note'],
    ...shifts.map(x => { const m = x.summary || { expected: {} }; return [x.staffName, new Date(ms(x.openedAt)).toLocaleString(), x.closedAt ? new Date(ms(x.closedAt)).toLocaleString() : '', x.status, m.sales ?? '', m.net ?? '', m.expected.usd ?? '', m.expected.lbp ?? '', (x.counted || {}).usd ?? '', (x.counted || {}).lbp ?? '', (x.diff || {}).usd ?? '', (x.diff || {}).lbp ?? '', x.note || '']; })]);
  $('#view').querySelectorAll('[data-rp]').forEach(b => { b.onclick = () => { rp = { preset: b.dataset.rp }; reports(); }; });
  $('#rpGo').onclick = () => { rp = { preset: 'custom', from: $('#rpFrom').value, to: $('#rpTo').value }; if (rp.from && rp.to) reports(); };
}

function renderOrders() {
  const card = o => `<div class="order ${o.status}"><div class="row"><b>#${shortId(o.id)} · ${esc(o.name)} · ${esc(o.memberId)}</b><span class="pill ${esc(o.status)}">${esc(STATUS[o.status])}</span></div>
  <div class="flav">${o.createdAt ? o.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} · ${esc(o.mode)}${o.address ? ' · ' + esc(o.address) : ''}${/^https:\/\/maps\.google\.com\/\?q=-?[\d.]+,-?[\d.]+$/.test(o.location || '') ? ` · <a style="color:var(--gold)" href="${esc(o.location)}" target="_blank" rel="noopener">📍 Map</a>` : ''} · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}">${esc(o.phone)}</a> · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}?text=${encodeURIComponent(`Hi ${o.name}, your Crunchi order #${shortId(o.id)} is ready!`)}">Send "ready" on WhatsApp</a></div>
  <ul>${o.items.map(x => `<li>${x.q}× ${esc(x.name)}${x.detail ? ` <span class="flav">(${esc(x.detail)})</span>` : ''} — ${money(x.price * x.q)}</li>`).join('')}</ul>
  ${o.status === 'out' ? `<div>🛵 Out with <b>${esc(o.driver || '')}</b>${o.outAt ? ' since ' + new Date(o.outAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</div>` : ''}${o.promo ? `<div><b>Promo:</b> ${esc(o.promo)} −${money(o.discount || 0)}</div>` : ''}
  ${o.notes ? `<div><b>Notes:</b> ${esc(o.notes)}</div>` : ''}${o.area ? `<div><b>Area:</b> ${esc(o.area)} · delivery ${money(o.deliveryFee || 0)}</div>` : ''}
  <div class="row"><b>Total</b><b class="p">${money(o.total)}</b></div>
  <div class="row" style="align-items:center"><span>${o.payment === 'whish' ? `<span class="pill">Whish</span>${o.whishRef ? ` ref <b>${esc(o.whishRef)}</b>` : ''}` : '<span class="pill">Cash</span>'} ${o.paid ? '<span class="pill ready">Paid</span>' : '<span class="pill">Not paid</span>'}</span><button class="btn ghost small" data-paid="${o.id}" data-v="${o.paid ? '' : '1'}">${o.paid ? 'Mark unpaid' : 'Mark paid'}</button></div>
  <div class="acts">${o.status === 'new' ? `<button class="btn small" data-st="preparing" data-id="${o.id}">Start preparing</button>` : ''}${o.status !== 'ready' && o.status !== 'out' ? `<button class="btn small" data-st="ready" data-id="${o.id}">Ready</button>` : ''}<button class="btn small" data-done="${o.id}">Complete + points</button><button class="btn danger small" data-st="cancelled" data-id="${o.id}">Cancel</button></div></div>`;
  V(`<h2>Live orders</h2><p class="sub">New orders appear here with a sound while this page is open.</p><div class="pushbox" id="adminPush" style="max-width:560px"></div><div class="grid">${live.length ? live.map(card).join('') : '<div class="empty">No open orders.</div>'}</div>`);
  adminPushBox();
}
$('#view').addEventListener('click', async e => {
  // Same server rule as the counter (pos_order_action): status, points once, referral bonus, stock.
  const st = e.target.closest('[data-st]'), dn = e.target.closest('[data-done]'), pd = e.target.closest('[data-paid]');
  try {
    if (pd) { await rpc('pos_order_action', { p_id: pd.dataset.paid, p_action: pd.dataset.v ? 'paid' : 'unpaid' }); return; }
    if (st) { if (st.dataset.st === 'cancelled' && !confirmTwice(st)) return; await rpc('pos_order_action', { p_id: st.dataset.id, p_action: st.dataset.st }); toast(STATUS[st.dataset.st]); }
    if (dn) { dn.disabled = true; const r = await rpc('pos_order_action', { p_id: dn.dataset.done, p_action: 'completed' }); toast(r.already ? 'Already completed' : `Completed · +${r.points} points${r.referral ? ' · referral bonus given to both' : ''}`); }
  } catch (err) { if (dn) dn.disabled = false; toast(errMsg(err)); }
});
function confirmTwice(btn) { if (btn.dataset.sure) return true; btn.dataset.sure = '1'; const t = btn.textContent; btn.textContent = 'Tap again to confirm'; setTimeout(() => { delete btn.dataset.sure; btn.textContent = t; }, 3000); return false; }

/* ---------- menu ---------- */
function menu() {
  const secs = site.sections || [];
  V(`<h2>Menu</h2>
  <div class="two"><div><h3>Items</h3><button class="btn small" id="newItem" type="button">+ New item</button>
  ${secs.map(s => `<h3 style="margin:22px 0 4px;color:var(--gold)">${esc(s.title)}</h3>${items.filter(i => i.section === s.id).map(itemRow).join('') || '<div class="empty">No items.</div>'}`).join('')}
  ${items.filter(i => !secs.some(s => s.id === i.section)).length ? `<h3 style="margin:22px 0 4px">Not in a section</h3>${items.filter(i => !secs.some(s => s.id === i.section)).map(itemRow).join('')}` : ''}</div>
  <div><h3>Sections</h3><p class="note">One per line: <code>id | Title / العنوان | Subtitle | الوصف</code>. The order here is the order on the app.</p>
  <textarea id="secs" rows="6">${esc(secs.map(s => `${s.id} | ${s.title} | ${s.subtitle || ''} | ${s.subtitleAr || ''}`).join('\n'))}</textarea><button class="btn small" id="saveSecs" type="button" style="margin-top:8px">Save sections</button>
  <h3 style="margin-top:28px">Build-your-own</h3>
  <label class="check"><input type="checkbox" id="bOn" ${builder.enabled !== false ? 'checked' : ''}> Show the builder</label>
  <label for="bTitle">Title</label><input id="bTitle" value="${esc(builder.title || 'Build your sweet')}">
  <label for="bBases">Bases (<code>Name = price</code>)</label><textarea id="bBases" rows="4">${esc(toLines(builder.bases))}</textarea>
  <label for="bTiers">Flavor levels (<code>Level | extra price | flavor, flavor</code>)</label><textarea id="bTiers" rows="4">${esc((builder.tiers || []).map(t => `${t.name} | ${t.fee} | ${t.flavors.join(', ')}`).join('\n'))}</textarea>
  <label for="bTops">Toppings (<code>Name = price</code>)</label><textarea id="bTops" rows="5">${esc(toLines(builder.toppings))}</textarea>
  <button class="btn small" id="saveBuilder" type="button" style="margin-top:8px">Save builder</button></div></div>`);
  $('#newItem').onclick = () => itemForm({ section: secs[0]?.id || '', active: true, sort: items.length, sizes: [], flavors: [] });
  $('#saveSecs').onclick = async () => { const sections = val('secs').split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([id, title, subtitle, subtitleAr]) => ({ id: id.replace(/[^\w-]/g, ''), title: title || id, subtitle: subtitle || '', subtitleAr: subtitleAr || '' })); await setDoc(doc(db, 'settings', 'site'), { sections }, { merge: true }); toast('Sections saved'); };
  $('#saveBuilder').onclick = async () => { await setDoc(doc(db, 'settings', 'builder'), { enabled: $('#bOn').checked, title: val('bTitle'), bases: parseLines(val('bBases')).map(x => ({ ...x, photo: ((builder.bases || []).find(o => o.name === x.name) || {}).photo || '' })), toppings: parseLines(val('bTops')).map(x => ({ ...x, photo: ((builder.toppings || []).find(o => o.name === x.name) || {}).photo || '' })), flavorPhotos: builder.flavorPhotos || {}, tiers: val('bTiers').split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([name, fee, fl]) => ({ name, fee: Number(fee) || 0, flavors: parseList(fl) })) }); toast('Builder saved'); };
  document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => itemForm(items.find(i => i.id === b.dataset.edit)));
  document.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => { const i = items.find(x => x.id === b.dataset.toggle); await updateDoc(doc(db, 'items', i.id), { active: !i.active }); });
}
const itemRow = i => `<div class="line">${i.photo ? `<img class="thumb" src="${esc(i.photo)}" alt="">` : ''}<div class="t"><b>${esc(i.name)}</b><small>${i.sizes?.length ? esc(toSizes(i.sizes)) : money(i.price)}${i.active ? '' : ' · hidden'}</small></div><button class="btn ghost small" type="button" data-toggle="${i.id}">${i.active ? 'Hide' : 'Show'}</button><button class="btn small" type="button" data-edit="${i.id}">Edit</button></div>`;

function photoField(url) { return `<label for="fPhoto">Photo</label><input id="fPhoto" type="file" accept="image/*"><input type="hidden" id="fPhotoUrl" value="${esc(url || '')}">${url ? `<img class="preview" id="fPrev" src="${esc(url)}" alt=""><button class="btn ghost small" type="button" id="rmPhoto">Remove photo</button>` : '<img class="preview" id="fPrev" alt="" hidden>'}`; }
function wirePhoto() {
  $('#fPhoto').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 3e6) return toast('Photo must be under 3 MB'); toast('Uploading…'); try { const url = await uploadPhoto(f); $('#fPhotoUrl').value = url; $('#fPrev').src = url; $('#fPrev').hidden = false; toast('Photo uploaded'); } catch (err) { toast(errMsg(err)); } };
  const rm = $('#rmPhoto'); if (rm) rm.onclick = () => { $('#fPhotoUrl').value = ''; $('#fPrev').hidden = true; };
}
function itemForm(it) {
  const secs = site.sections || [];
  openSheet(`${head(it.id ? 'Edit item' : 'New item')}
  <label for="fName">Name (<code>English / عربي</code>)</label><input id="fName" value="${esc(it.name || '')}">
  <label for="fSec">Section</label><select id="fSec">${secs.map(s => `<option value="${esc(s.id)}"${s.id === it.section ? ' selected' : ''}>${esc(s.title)}</option>`).join('')}</select>
  <label for="fPrice">Price ($)</label><input id="fPrice" type="number" step="0.01" min="0" value="${it.price ?? ''}">
  <label for="fSizes">Sizes (optional, <code>S:4, M:4.5</code>; replaces price)</label><input id="fSizes" value="${esc(toSizes(it.sizes))}">
  <label for="fFlav">Flavors (optional, comma separated, e.g. <code>Mango / مانجو, Vanilla / فانيلا</code>)</label><input id="fFlav" value="${esc((it.flavors || []).join(', '))}">
  <label for="fDesc">Description</label><textarea id="fDesc" rows="2">${esc(it.desc || '')}</textarea><label for="fDescAr">الوصف بالعربي</label><textarea id="fDescAr" rows="2" dir="rtl">${esc(it.descAr || '')}</textarea>
  ${photoField(it.photo)}
  <label for="fSort">Position (lower shows first)</label><input id="fSort" type="number" value="${it.sort ?? 0}">
  <label class="check"><input type="checkbox" id="fActive" ${it.active ? 'checked' : ''}> Visible on the app</label>
  <div class="acts" style="margin-top:12px"><button class="btn" type="button" id="fSave">Save</button>${it.id ? '<button class="btn danger" type="button" id="fDel">Delete</button>' : ''}</div>`);
  wirePhoto();
  $('#fSave').onclick = async () => {
    const data = { name: val('fName'), section: $('#fSec').value, price: Number(val('fPrice')) || 0, sizes: parseSizes(val('fSizes')), flavors: parseList(val('fFlav')), desc: val('fDesc'), descAr: val('fDescAr'), photo: $('#fPhotoUrl').value, sort: Number(val('fSort')) || 0, active: $('#fActive').checked };
    if (!data.name) return toast('Name is required');
    if (it.id) await setDoc(doc(db, 'items', it.id), data); else await addDoc(collection(db, 'items'), data);
    toast('Saved'); closeSheet();
  };
  if (it.id) $('#fDel').onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'items', it.id)); toast('Deleted'); closeSheet(); };
}

/* ---------- offers ---------- */
function renderOffers() {
  V(`<h2>Offers</h2><p class="sub">Offers show at the top of the app. Set dates to run them automatically.</p><button class="btn small" id="newOffer" type="button" style="margin-top:12px">+ New offer</button>
  <div style="margin-top:12px">${offers.map(o => `<div class="line">${o.photo ? `<img class="thumb" src="${esc(o.photo)}" alt="">` : ''}<div class="t"><b>${esc(o.title)} · ${money(o.price)}</b><small>${esc(o.desc || '')}${o.start || o.end ? ` · ${esc(o.start || '…')} → ${esc(o.end || '…')}` : ''}${o.active ? '' : ' · off'}</small></div><button class="btn small" type="button" data-eo="${o.id}">Edit</button></div>`).join('') || '<div class="empty">No offers.</div>'}</div>`);
  $('#newOffer').onclick = () => offerForm({ active: true, sort: offers.length });
  document.querySelectorAll('[data-eo]').forEach(b => b.onclick = () => offerForm(offers.find(o => o.id === b.dataset.eo)));
}
function offerForm(o) {
  openSheet(`${head(o.id ? 'Edit offer' : 'New offer')}
  <label for="oTitle">Title (<code>English / عربي</code>)</label><input id="oTitle" value="${esc(o.title || '')}">
  <label for="oDesc">What's included</label><input id="oDesc" value="${esc(o.desc || '')}"><label for="oDescAr">بالعربي</label><input id="oDescAr" dir="rtl" value="${esc(o.descAr || '')}">
  <label for="oPrice">Price ($)</label><input id="oPrice" type="number" step="0.01" min="0" value="${o.price ?? ''}">
  <div class="two" style="margin:0;gap:12px"><div><label for="oStart">Starts</label><input id="oStart" type="date" value="${esc(o.start || '')}"></div><div><label for="oEnd">Ends</label><input id="oEnd" type="date" value="${esc(o.end || '')}"></div></div>
  ${photoField(o.photo)}
  <label for="oSort">Position</label><input id="oSort" type="number" value="${o.sort ?? 0}">
  <label class="check"><input type="checkbox" id="oActive" ${o.active ? 'checked' : ''}> Active</label>
  <div class="acts" style="margin-top:12px"><button class="btn" type="button" id="oSave">Save</button>${o.id ? '<button class="btn danger" type="button" id="oDel">Delete</button>' : ''}</div>`);
  wirePhoto();
  $('#oSave').onclick = async () => { const data = { title: val('oTitle'), desc: val('oDesc'), descAr: val('oDescAr'), price: Number(val('oPrice')) || 0, start: $('#oStart').value, end: $('#oEnd').value, photo: $('#fPhotoUrl').value, sort: Number(val('oSort')) || 0, active: $('#oActive').checked }; if (!data.title) return toast('Title is required'); if (o.id) await setDoc(doc(db, 'offers', o.id), data); else await addDoc(collection(db, 'offers'), data); toast('Saved'); closeSheet(); };
  if (o.id) $('#oDel').onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'offers', o.id)); toast('Deleted'); closeSheet(); };
}

/* ---------- customers ---------- */
let custLoaded = false, search = '';
async function loadCustomers() { const s = await getDocs(query(collection(db, 'customers'), orderBy('createdAt', 'desc'), limit(2000))); customers = s.docs.map(d => ({ uid: d.id, ...d.data() })); custLoaded = true; }
async function renderCustomers() {
  if (!custLoaded) { V('<h2>Customers</h2><div class="empty">Loading…</div>'); await loadCustomers(); if (tab !== 'customers') return; }
  const q = search.toLowerCase();
  const list = customers.filter(c => !q || [c.memberId, c.phone, c.name].some(v => String(v || '').toLowerCase().includes(q))).slice(0, 100);
  const bdays = customers.filter(c => c.birthday === todayMMDD());
  V(`<h2>Customers</h2><p class="sub">${customers.length} members${bdays.length ? ` · Birthdays today: ${bdays.map(c => esc(c.name || c.memberId)).join(', ')}` : ''}</p>
  <div class="acts" style="margin-top:12px"><input id="cSearch" placeholder="Search member ID, phone or name" value="${esc(search)}" style="flex:1;min-width:220px"><button class="btn small" id="scan" type="button">Scan member card</button><button class="btn ghost small" id="csv" type="button">Export CSV</button><button class="btn ghost small" id="reload" type="button">Refresh</button></div>
  <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Member</th><th>Name</th><th>Phone</th><th>Email</th><th>Birthday</th><th class="num">Points</th></tr></thead><tbody>
  ${list.map(c => `<tr data-c="${esc(c.uid)}" style="cursor:pointer"><td><b>${esc(c.memberId)}</b>${c.phoneVerified ? ' <span class="pill ready" title="Confirmed by a completed WhatsApp order">✓ Verified</span>' : ''}</td><td>${esc(c.name || '—')}</td><td>${esc(c.phone)}</td><td>${c.email ? esc(c.email) + (c.emailVerified ? ' ✓' : '') : '—'}</td><td>${esc(c.birthday || '—')}</td><td class="num">${c.points || 0}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No match.</td></tr>'}</tbody></table></div>`);
  $('#cSearch').oninput = e => { search = e.target.value; const pos = e.target.selectionStart; renderCustomers().then(() => { const s = $('#cSearch'); s.focus(); s.setSelectionRange(pos, pos); }); };
  $('#reload').onclick = async () => { custLoaded = false; renderCustomers(); };
  $('#scan').onclick = scanCard;
  $('#csv').onclick = () => { const rows = [['memberId', 'name', 'phone', 'email', 'emailVerified', 'birthday', 'points'], ...customers.map(c => [c.memberId, c.name, c.phone, c.email || '', c.emailVerified ? 'yes' : '', c.birthday, c.points || 0])]; const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'crunchi-customers.csv'; a.click(); };
  document.querySelectorAll('[data-c]').forEach(r => r.onclick = () => customerSheet(r.dataset.c));
}
let scanner = null;
function stopScan() { if (scanner) { scanner.stop().catch(() => {}); scanner = null; } }
function scanCard() {
  openSheet(`${head('Scan member card')}<p class="sub">Point the camera at the QR on the customer's phone.</p><div id="reader"></div>`);
  if (!window.Html5Qrcode) return toast('Scanner did not load');
  scanner = new window.Html5Qrcode('reader');
  scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, text => { const c = customers.find(x => x.memberId === text.trim()); stopScan(); if (c) customerSheet(c.uid); else { toast('Member not found: ' + text); closeSheet(); } }).catch(() => toast('Camera not available'));
}
async function customerSheet(uid) {
  stopScan();
  const s = await getDoc(doc(db, 'customers', uid)); const c = { uid, ...s.data() };
  const os = (await getDocs(query(collection(db, 'orders'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(20)))).docs.map(d => d.data());
  const spent = os.filter(o => o.status === 'completed').reduce((t, o) => t + o.total, 0);
  const yr = new Date().getFullYear(); const rewards = (site.rewards || []).slice().sort((a, b) => a.points - b.points);
  openSheet(`${head(c.name || c.memberId)}
  <div class="member" style="grid-template-columns:minmax(0,1fr)"><div><div class="id">${esc(c.memberId)}</div><div>${esc(c.phone)} ${c.phoneVerified ? '· ✓ verified by a completed order' : '· not verified yet (verified on first completed order)'} · birthday ${esc(c.birthday || 'not set')}</div><div style="font-weight:800;font-size:22px;margin-top:6px">${c.points || 0} points</div><div style="font-size:14px">Spent ${money(spent)} in last ${os.length} orders</div></div></div>
  <label for="ptAmt">Add or remove points</label><div class="acts"><input id="ptAmt" type="number" placeholder="e.g. 10 or -10" style="flex:1"><button class="btn small" type="button" id="ptSave">Apply</button></div>
  ${rewards.length ? `<label for="rw">Redeem a reward</label><div class="acts"><select id="rw" style="flex:1">${rewards.map((r, i) => `<option value="${i}"${(c.points || 0) < r.points ? ' disabled' : ''}>${esc(r.label)} (${r.points} pts)</option>`).join('')}</select><button class="btn small" type="button" id="rwSave">Redeem</button></div>` : ''}
  ${c.birthday === todayMMDD() ? (c.birthdayUsedYear === yr ? '<p class="note">Birthday treat already used this year.</p>' : '<button class="btn small" type="button" id="bdUse" style="margin-top:12px">Mark birthday treat as used</button>') : ''}
  <label for="cPw">Set a new password (customer forgot theirs)</label><div class="acts"><input id="cPw" type="text" placeholder="New password, at least 6 characters" style="flex:1"><button class="btn ghost small" type="button" id="pwSet">Set</button></div>
  <label for="cName">Name</label><div class="acts"><input id="cName" value="${esc(c.name || '')}" style="flex:1"><button class="btn ghost small" type="button" id="nameSave">Save</button></div>
  <h3 style="margin:18px 0 4px">Orders</h3>${os.map(o => `<div class="line"><div class="t"><b>${money(o.total)}</b> <span class="pill ${esc(o.status)}">${esc(STATUS[o.status])}</span><small>${o.createdAt ? o.createdAt.toDate().toLocaleString() : ''} · ${o.items.map(x => `${x.q}× ${esc(x.name)}`).join(', ')}</small></div></div>`).join('') || '<div class="empty">No orders.</div>'}`);
  const done = async (upd, msg) => { await updateDoc(doc(db, 'customers', uid), upd); toast(msg); custLoaded = false; customerSheet(uid); };
  $('#ptSave').onclick = () => { const n = parseInt(val('ptAmt'), 10); if (!n) return; if ((c.points || 0) + n < 0) return toast('Not enough points'); done({ points: increment(n) }, `${n > 0 ? '+' : ''}${n} points`); };
  if ($('#rwSave')) $('#rwSave').onclick = () => { const r = rewards[+$('#rw').value]; if ((c.points || 0) < r.points) return toast('Not enough points'); done({ points: increment(-r.points) }, 'Redeemed: ' + r.label); };
  if ($('#bdUse')) $('#bdUse').onclick = () => done({ birthdayUsedYear: yr }, 'Birthday treat used');
  $('#pwSet').onclick = async () => { try { await adminSetPassword(uid, val('cPw')); toast('New password set. Send it to the customer on WhatsApp.'); } catch (e) { toast(errMsg(e)); } };
  $('#nameSave').onclick = () => done({ name: val('cName') }, 'Name saved');
}

/* ---------- settings ---------- */
function settings() {
  const s = { ...DEFAULT_SITE, ...site };
  const pm = { ...DEFAULT_SITE.payments, ...(s.payments || {}) }, dl = { ...DEFAULT_SITE.delivery, ...(s.delivery || {}) }, sc = s.schedule || DEFAULT_SITE.schedule, rf = { ...DEFAULT_SITE.referral, ...(s.referral || {}) }, bo = s.birthdayOffer || {};
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const pair = (id, label, v, vAr, area) => area
    ? `<label for="${id}">${label}</label><textarea id="${id}" rows="3">${esc(v || '')}</textarea><label for="${id}Ar">${label} (عربي)</label><textarea id="${id}Ar" rows="3" dir="rtl">${esc(vAr || '')}</textarea>`
    : `<div class="two" style="margin:0;gap:12px"><div><label for="${id}">${label}</label><input id="${id}" value="${esc(v || '')}"></div><div><label for="${id}Ar">عربي</label><input id="${id}Ar" dir="rtl" value="${esc(vAr || '')}"></div></div>`;
  const box = (title, body, open) => `<details class="card" style="margin-bottom:12px" ${open ? 'open' : ''}><summary style="cursor:pointer;font-weight:800;font-size:18px;min-height:40px;display:flex;align-items:center">${title}</summary>${body}</details>`;
  V(`<h2>Settings</h2><p class="sub">Names can include Arabic after " / ", e.g. <code>Crepe / كريب</code>. Save once at the bottom.</p><div style="margin-top:16px;max-width:860px">
  ${box('Shop & opening hours', `<label class="check"><input type="checkbox" id="sOpen" ${s.open !== false ? 'checked' : ''}> Taking orders (switch off to pause ordering at any time)</label>
    <label class="check"><input type="checkbox" id="sAuto" ${sc.auto ? 'checked' : ''}> Open and close automatically with these hours (Beirut time)</label>
    <div class="scroll"><table><thead><tr><th>Day</th><th>Closed</th><th>Opens</th><th>Closes</th></tr></thead><tbody>${DAYS.map((d, i) => { const x = sc.days?.[i] || { open: '15:00', close: '00:00' }; return `<tr><td>${d}</td><td><input type="checkbox" data-dc="${i}" ${x.closed ? 'checked' : ''} style="width:22px;min-height:22px" aria-label="${d} closed"></td><td><input type="time" data-do="${i}" value="${esc(x.open)}" aria-label="${d} opens"></td><td><input type="time" data-dcl="${i}" value="${esc(x.close)}" aria-label="${d} closes"></td></tr>`; }).join('')}</tbody></table></div>
    <p class="note">A closing time after midnight (like 00:00 or 01:00) counts as the next morning.</p>
    ${pair('sAnn', 'Announcement bar (empty = hidden)', s.announcement, s.announcementAr)}
    <label for="sName">Shop name</label><input id="sName" value="${esc(s.shopName)}">
    ${pair('sTag', 'Tagline', s.tagline, s.taglineAr)}${pair('sAddr', 'Address', s.address, s.addressAr)}
    <label for="sWa">WhatsApp number (orders arrive here)</label><input id="sWa" value="${esc(s.whatsapp)}">
    <label class="check"><input type="checkbox" id="sWaOrders" ${s.sendOrdersToWhatsApp !== false ? 'checked' : ''}> After ordering, ask customers to send the order to our WhatsApp</label>
    <label for="sIg">Instagram (without @)</label><input id="sIg" value="${esc(s.instagram)}">
    <div class="two" style="margin:0;gap:12px"><div><label for="sBg">Background colour</label><input id="sBg" type="color" value="${esc(s.colors?.bg || '#0E3B2C')}"></div><div><label for="sAcc">Accent colour</label><input id="sAcc" type="color" value="${esc(s.colors?.accent || '#F2C230')}"></div></div>`, true)}
  ${box('Payment', `<label class="check"><input type="checkbox" id="pCash" ${pm.cash !== false ? 'checked' : ''}> Cash</label>
    <label class="check"><input type="checkbox" id="pWhish" ${pm.whish ? 'checked' : ''}> Whish Money</label>
    <div class="two" style="margin:0;gap:12px"><div><label for="pNum">Whish number</label><input id="pNum" value="${esc(pm.whishNumber)}"></div><div><label for="pName">Whish account name</label><input id="pName" value="${esc(pm.whishName)}"></div></div>
    ${pair('pNote', 'Whish instructions for customers', pm.whishNote, pm.whishNoteAr, true)}`)}
  ${box('Delivery & pricing', `<label class="check"><input type="checkbox" id="dOn" ${dl.enabled ? 'checked' : ''}> Offer delivery</label>
    <label for="dMin">Minimum order for delivery ($, 0 = none)</label><input id="dMin" type="number" min="0" step="0.5" value="${dl.minOrder || 0}">
    <label for="dAreas">Areas and fees, one per line: <code>Area / المنطقة = fee</code> (0 = free)</label><textarea id="dAreas" rows="6">${esc(toLines(dl.areas.map(a => ({ name: a.name, price: a.fee }))))}</textarea>
    <p class="note">Item prices live in Menu and Offers. Points use the order total before delivery.</p>`)}
  ${box('Loyalty, referrals & awards', `<label for="sRate">Points per $1 spent</label><input id="sRate" type="number" min="0" step="0.5" value="${s.pointsPerDollar}">
    <label for="sRw">Rewards (<code>Reward / المكافأة = points</code>)</label><textarea id="sRw" rows="4">${esc((s.rewards || []).map(r => `${r.label} = ${r.points}`).join('\n'))}</textarea>
    <label class="check"><input type="checkbox" id="rOn" ${rf.enabled ? 'checked' : ''}> Referrals: members invite friends with their member ID</label>
    <div class="two" style="margin:0;gap:12px"><div><label for="rA">Points for the inviter</label><input id="rA" type="number" min="0" value="${rf.referrerPoints}"></div><div><label for="rB">Points for the new member</label><input id="rB" type="number" min="0" value="${rf.newPoints}"></div></div>
    <p class="note">Given once, when the new member's first order is completed.</p>
    <label class="check"><input type="checkbox" id="emOn" ${s.emailVerifyEnabled ? 'checked' : ''}> Ask members to verify their email (needs email sending connected; see README)</label>
    <label class="check"><input type="checkbox" id="emReq" ${s.requireEmail ? 'checked' : ''}> Require a verified email before ordering in the app (counter orders are not affected)</label>
    <p class="note">⚠ Turn this on only after you verified your own email in the app and the code arrived. If emails can't be sent, nobody will be able to order online.</p>
    <label for="emPts">Bonus points for verifying email</label><input id="emPts" type="number" min="0" value="${s.emailBonusPoints ?? 10}">
    <label for="pom">Points for "Post of the month"</label><input id="pom" type="number" min="0" value="${s.postOfMonthPoints ?? 30}">
    <h3 style="margin:18px 0 0">Birthday offer</h3>${pair('sBt', 'Title', bo.title, bo.titleAr)}${pair('sBd', 'Details', bo.desc, bo.descAr, true)}`)}
  ${box('Counter (POS)', `<p class="note">The counter screen is at <a href="pos.html" style="color:var(--gold)">pos.html</a>. Cashiers log in there with their own app account (add them under Staff below).</p>
    <div class="two" style="margin:0;gap:12px"><div><label for="posRate">Exchange rate (LBP per $1)</label><input id="posRate" type="number" min="1" step="100" value="${esc(String((s.pos || {}).lbpRate ?? 89500))}"></div>
    <div><label for="posRound">Round LBP to the nearest</label><input id="posRound" type="number" min="1" step="1000" value="${esc(String((s.pos || {}).roundLbp ?? 5000))}"></div></div>
    <div class="two" style="margin:0;gap:12px"><div><label for="posDisc">Max discount a cashier can give (%)</label><input id="posDisc" type="number" min="0" max="100" value="${esc(String((s.pos || {}).maxDiscountPct ?? 20))}"></div>
    <div><label for="posChange">Give change in</label><select id="posChange"><option value="lbp"${(s.pos || {}).changeIn !== 'mix' ? ' selected' : ''}>LBP</option><option value="mix"${(s.pos || {}).changeIn === 'mix' ? ' selected' : ''}>Whole dollars + LBP</option></select></div></div>
    <label for="posHead">Receipt header (one line each: address, phone…)</label><textarea id="posHead" rows="3">${esc((s.pos || {}).receiptHeader ?? 'Deir Qanoun El Nahr\nWhatsApp 70 628 318 · @crunchi.lb')}</textarea>
    <label for="posFoot">Receipt footer</label><input id="posFoot" value="${esc((s.pos || {}).receiptFooter ?? 'Thank you! Order online & earn points.')}">
    <label class="check"><input type="checkbox" id="posCard" ${(s.pos || {}).card !== false ? 'checked' : ''}> Accept card at the counter</label>
    <label for="posDrv">Delivery orders: driver ticket</label><select id="posDrv">${[['two', 'Two separate tickets (shop + driver)'], ['one', 'One ticket with a tear-off driver copy'], ['none', 'Shop ticket only, no driver copy']].map(([k, l]) => `<option value="${k}"${((s.pos || {}).driverTicket || 'two') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <label for="posLang">Receipt language</label><select id="posLang">${[['en', 'English'], ['ar', 'العربية (Arabic)'], ['both', 'English + العربية']].map(([k, l]) => `<option value="${k}"${((s.pos || {}).receiptLang || 'en') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <label for="drvList">Drivers (one per line: name, phone)</label><textarea id="drvList" rows="3" placeholder="Hassan, 70 111 222"></textarea><p class="note">Saved with "Save settings". Only you and your cashiers can see this list.</p>
    <label class="check"><input type="checkbox" id="posAuto" ${(s.pos || {}).autoSoldOut ? 'checked' : ''}> Show items as sold out automatically when an ingredient in their recipe reaches 0 (only turn on once your stock is accurate)</label>`)}
  ${box('Community & registration', `<label class="check"><input type="checkbox" id="sCom" ${s.communityEnabled !== false ? 'checked' : ''}> Show the community wall</label>
    <label class="check"><input type="checkbox" id="sGames" ${s.gamesEnabled !== false ? 'checked' : ''}> Show the mini games (Topping Rush, Pancake Tower, Flavor Match)</label>
    <label class="check"><input type="checkbox" id="sApprove" ${s.communityApproval !== false ? 'checked' : ''}> Customer posts need my approval before they show</label>
    ${pair('sCt', 'Title', s.communityTitle, s.communityTitleAr)}${pair('sCi', 'Intro', s.communityIntro, s.communityIntroAr, true)}${pair('sTerms', 'Terms shown at registration', s.terms, s.termsAr, true)}`)}
  <button class="btn" id="sSave" type="button" style="margin:8px 0 24px">Save settings</button>
  ${box('Admins', `<p class="note">People who can open this panel. They must register in the app first.</p><div id="admins"></div>
    <div class="acts"><input id="aPhone" type="tel" placeholder="Their phone number" style="flex:1"><button class="btn small" id="aAdd" type="button">Add admin</button></div>`)}
  ${box('Staff (cashiers)', `<p class="note">Cashiers can sell at the counter, give discounts up to your limit, and cancel sales in their own open shift. They can't open this admin panel. They must register in the app first.</p><div id="staffList"></div>
    <div class="acts"><input id="stPhone" type="tel" placeholder="Their phone number" style="flex:1"><input id="stName" placeholder="Name on receipts" style="flex:1"><button class="btn small" id="stAdd" type="button">Add cashier</button></div>`)}
  ${box('Backups', `<p class="note">A full copy of your data (menu, customers, orders, stock, expenses, settings) is saved automatically every Sunday at 4 AM; the last 8 are kept. These copies live in the same database, so they protect you from mistakes. <b>Download one to your laptop every month</b> so you also have a copy outside it.</p>
    <button class="btn small" type="button" id="bkNow">⬇ Download a backup now</button><div id="bkList" style="margin-top:10px"><div class="empty">Loading…</div></div>`)}
  ${box('App errors', `<p class="note">Problems that happened on customers' phones, the counter or this admin in the last 7 days. If something keeps repeating, send me a screenshot of it.</p><div id="errList"><div class="empty">Loading…</div></div>`)}
  ${box('Starter content', `<p class="note">Fills an empty app with the Crunchi menu (English + Arabic), builder and combos. Existing items stay.</p><button class="btn ghost small" id="seed" type="button">Load default menu</button>`)}
  </div>`);
  $('#sSave').onclick = async () => {
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => ({ closed: document.querySelector(`[data-dc="${i}"]`).checked, open: document.querySelector(`[data-do="${i}"]`).value || '15:00', close: document.querySelector(`[data-dcl="${i}"]`).value || '00:00' }));
    if (!$('#pCash').checked && !$('#pWhish').checked) return toast('Keep at least one payment method on');
    await setDoc(doc(db, 'settings', 'site'), {
      open: $('#sOpen').checked, schedule: { auto: $('#sAuto').checked, days },
      announcement: val('sAnn'), announcementAr: val('sAnnAr'), shopName: val('sName'), tagline: val('sTag'), taglineAr: val('sTagAr'), address: val('sAddr'), addressAr: val('sAddrAr'),
      whatsapp: val('sWa'), sendOrdersToWhatsApp: $('#sWaOrders').checked, instagram: val('sIg').replace('@', ''), colors: { bg: $('#sBg').value, accent: $('#sAcc').value },
      payments: { cash: $('#pCash').checked, whish: $('#pWhish').checked, whishNumber: val('pNum'), whishName: val('pName'), whishNote: val('pNote'), whishNoteAr: val('pNoteAr') },
      delivery: { enabled: $('#dOn').checked, minOrder: Number(val('dMin')) || 0, areas: parseLines(val('dAreas')).map(x => ({ name: x.name, fee: x.price })) },
      pointsPerDollar: Number(val('sRate')) || 0, rewards: parseLines(val('sRw')).map(x => ({ label: x.name, points: x.price })),
      referral: { enabled: $('#rOn').checked, referrerPoints: Number(val('rA')) || 0, newPoints: Number(val('rB')) || 0 }, postOfMonthPoints: Number(val('pom')) || 0, emailVerifyEnabled: $('#emOn').checked || $('#emReq').checked, requireEmail: $('#emReq').checked, emailBonusPoints: Number(val('emPts')) || 0,
      birthdayOffer: { title: val('sBt'), titleAr: val('sBtAr'), desc: val('sBd'), descAr: val('sBdAr') },
      pos: { lbpRate: Number(val('posRate')) || 89500, roundLbp: Number(val('posRound')) || 5000, maxDiscountPct: Math.min(100, Math.max(0, Number(val('posDisc')) || 0)), changeIn: $('#posChange').value, receiptHeader: $('#posHead').value.trim(), receiptFooter: val('posFoot'), card: $('#posCard').checked, autoSoldOut: $('#posAuto').checked, driverTicket: $('#posDrv').value, receiptLang: $('#posLang').value },
      communityEnabled: $('#sCom').checked, gamesEnabled: $('#sGames').checked, communityApproval: $('#sApprove').checked, communityTitle: val('sCt'), communityTitleAr: val('sCtAr'), communityIntro: val('sCi'), communityIntroAr: val('sCiAr'), terms: val('sTerms'), termsAr: val('sTermsAr')
    }, { merge: true });
    await setDoc(doc(db, 'config', 'drivers'), { list: val('drvList').split('\n').map(l => { const [n, ...p] = l.split(','); return { name: (n || '').trim().slice(0, 40), phone: p.join(',').trim().slice(0, 30) }; }).filter(d => d.name) });
    toast('Settings saved');
  };
  const loadAdmins = async () => { const list = (await getDocs(collection(db, 'admins'))).docs.map(d => ({ uid: d.id, ...d.data() })); $('#admins').innerHTML = list.map(a => `<div class="line"><div class="t"><b>${esc(a.name || '')}</b><small>${esc(a.phone || a.uid)}</small></div>${a.uid === auth.currentUser.uid ? '<span class="pill">You</span>' : `<button class="btn danger small" type="button" data-rmadmin="${esc(a.uid)}">Remove</button>`}</div>`).join(''); document.querySelectorAll('[data-rmadmin]').forEach(b => b.onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'admins', b.dataset.rmadmin)); toast('Admin removed'); loadAdmins(); }); };
  loadAdmins();
  const loadStaff = async () => {
    const list = (await getDocs(collection(db, 'staff'))).docs.map(d => ({ uid: d.id, ...d.data() }));
    $('#staffList').innerHTML = list.length ? list.map(a => `<div class="line"><div class="t"><b>${esc(a.name || '')}</b><small>${esc(a.phone || '')} · ${a.active === false ? 'disabled' : 'active'}</small></div><button class="btn ghost small" type="button" data-staff="${esc(a.uid)}" data-on="${a.active === false ? 1 : 0}">${a.active === false ? 'Enable' : 'Disable'}</button></div>`).join('') : '<p class="note">No cashiers yet.</p>';
  };
  loadStaff();
  const loadErrs = async () => {
    try {
      const l = (await getDocs(query(collection(db, 'client_errors'), where('at', '>=', Timestamp.fromDate(new Date(Date.now() - 7 * 864e5)))))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => ms(b.last || b.at) - ms(a.last || a.at));
      $('#errList').innerHTML = l.length ? l.slice(0, 50).map(e => `<details class="line" style="display:block"><summary style="cursor:pointer"><b>${esc(e.page)}</b> · ${esc(e.message)} <span class="pill">${e.count || 1}×</span><br><small class="note">last ${new Date(ms(e.last || e.at)).toLocaleString()}${e.user ? ' · ' + esc(e.user) : ''} · ${esc(e.version || '')}</small></summary><pre style="white-space:pre-wrap;font-size:12px;opacity:.8">${esc(e.source)}\n${esc(e.stack)}\n${esc(e.ua)}</pre></details>`).join('') + `<button class="btn ghost small" type="button" id="errClear" style="margin-top:8px">Clear all</button>`
        : '<p class="note">✓ No errors in the last 7 days.</p>';
      if ($('#errClear')) $('#errClear').onclick = async ev => { if (!confirmTwice(ev.target)) return; await Promise.all(l.map(e => deleteDoc(doc(db, 'client_errors', e.id)))); loadErrs(); };
    } catch (err) { $('#errList').innerHTML = `<p class="note">${esc(errMsg(err))}</p>`; }
  };
  loadErrs();
  getDoc(doc(db, 'config', 'drivers')).then(d => { if ($('#drvList')) $('#drvList').value = ((d.exists() && d.data().list) || []).map(x => x.name + (x.phone ? ', ' + x.phone : '')).join('\n'); }).catch(() => {});
  const saveBk = (data, at) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = `crunchi-backup-${new Date(at).toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const loadBk = async () => { try { const l = await rpc('admin_backup_list');
      $('#bkList').innerHTML = l.length ? l.map(b => `<div class="line"><div class="t"><b>${new Date(b.at).toLocaleString()}</b><small>${b.kind === 'auto' ? 'Weekly' : 'Manual'} · ${Math.max(1, Math.round(b.bytes / 1024))} KB</small></div><button class="btn ghost small" type="button" data-bk="${b.id}">⬇ Download</button></div>`).join('') : '<p class="note">No backups yet. The first weekly one runs on Sunday.</p>';
    } catch (err) { $('#bkList').innerHTML = `<p class="note">${esc(errMsg(err))}</p>`; } };
  loadBk();
  $('#bkNow').onclick = async e => { e.target.disabled = true; try { const d = await rpc('admin_backup_get', { p_id: null }); saveBk(d, Date.now()); toast('Backup downloaded'); loadBk(); } catch (err) { toast(errMsg(err)); } e.target.disabled = false; };
  $('#bkList').onclick = async e => { const b = e.target.closest('[data-bk]'); if (!b) return; b.disabled = true; try { const d = await rpc('admin_backup_get', { p_id: Number(b.dataset.bk) }); saveBk(d, d.takenAt || Date.now()); } catch (err) { toast(errMsg(err)); } b.disabled = false; };
  $('#staffList').onclick = async e => { const b = e.target.closest('[data-staff]'); if (!b) return; await updateDoc(doc(db, 'staff', b.dataset.staff), { active: b.dataset.on === '1' }); loadStaff(); };
  $('#stAdd').onclick = async () => {
    try { const p = normPhone(val('stPhone')); const c = (await getDocs(query(collection(db, 'customers'), where('phone', '==', p)))).docs[0];
      if (!c) return toast('No account with this number. Ask them to register in the app first.');
      await setDoc(doc(db, 'staff', c.id), { phone: p, name: val('stName') || c.data().name || '', active: true, addedAt: serverTimestamp() }); $('#stPhone').value = ''; $('#stName').value = ''; toast('Cashier added'); loadStaff();
    } catch (e) { toast(errMsg(e)); }
  };
  $('#aAdd').onclick = async () => {
    try { const p = normPhone(val('aPhone')); const c = (await getDocs(query(collection(db, 'customers'), where('phone', '==', p)))).docs[0];
      if (!c) return toast('No account with this number. Ask them to register in the app first.');
      await setDoc(doc(db, 'admins', c.id), { phone: p, name: c.data().name || '', addedAt: serverTimestamp() }); $('#aPhone').value = ''; toast('Admin added'); loadAdmins();
    } catch (e) { toast(errMsg(e)); }
  };
  $('#seed').onclick = async e => {
    if (!confirmTwice(e.target)) return;
    const b = writeBatch(db);
    if (!site.sections) b.set(doc(db, 'settings', 'site'), DEFAULT_SITE, { merge: true });
    if (!builder.bases) b.set(doc(db, 'settings', 'builder'), DEFAULT_BUILDER);
    if (!items.length) DEFAULT_ITEMS.forEach(i => b.set(doc(collection(db, 'items')), i));
    if (!offers.length) DEFAULT_OFFERS.forEach(o => b.set(doc(collection(db, 'offers')), o));
    await b.commit(); toast('Default menu loaded');
  };
}

/* ---------- community ---------- */
let comFilter = location.hash === '#reviews' ? 'reviews' : 'pending', officialPhoto = '';
async function community() {
  if (comFilter === 'reviews') return reviews();
  const list = comFilter === 'pending' ? pendingPosts : posts.filter(p => p.status === comFilter);
  const card = p => `<div class="order${p.status === 'pending' ? ' new' : ''}"><div class="row"><b>${esc(p.name)}${p.official ? ' <span class="pill new">Crunchi</span>' : ` · ${esc(p.memberId)}`}</b><span class="flav">${p.createdAt ? ago(p.createdAt.toDate()) : ''}</span></div>
  ${stars(p.rating)}${p.text ? `<div style="white-space:pre-line">${esc(p.text)}</div>` : ''}${p.photo ? `<img src="${esc(p.photo)}" alt="" style="width:100%;border-radius:12px">` : ''}
  <div class="flav">♥ ${(p.likes || []).length} · ${p.commentCount || 0} comments${p.pinned ? ' · pinned' : ''}${p.offerId ? ' · linked to an offer' : ''}</div>
  <div class="acts">${p.status !== 'published' ? `<button class="btn small" data-pst="published" data-pid="${p.id}">Approve</button>` : `<button class="btn ghost small" data-pin="${p.id}">${p.pinned ? 'Unpin' : 'Pin to top'}</button>`}
  ${p.status === 'published' && !p.official ? (p.award ? `<span class="badge">★ ${esc(p.award)}</span>` : `<button class="btn ghost small" data-award="${p.id}">Post of the month</button>`) : ''}
  ${p.status !== 'hidden' ? `<button class="btn ghost small" data-pst="hidden" data-pid="${p.id}">Hide</button>` : ''}<button class="btn ghost small" data-pcm="${p.id}">Comments</button><button class="btn danger small" data-pdel="${p.id}">Delete</button></div></div>`;
  V(`<h2>Community</h2><p class="sub">Approve customer posts, reply as Crunchi, and post your own news and offers.</p>
  <div class="two"><div><div class="chips" style="margin:8px 0 14px">${[['pending', `Waiting (${pendingPosts.length})`], ['published', 'Published'], ['hidden', 'Hidden'], ['reviews', 'Order reviews']].map(([k, l]) => `<button type="button" class="chip" data-cf="${k}" aria-pressed="${comFilter === k}">${l}</button>`).join('')}</div>
  <div style="display:grid;gap:12px">${list.map(card).join('') || '<div class="empty">Nothing here.</div>'}</div></div>
  <div><div class="card"><b>Post as Crunchi</b><div class="flav">Marketing posts show with the Crunchi badge. Link an offer to add an "Add to order" button.</div>
  <label for="oText" style="margin:0">Message</label><textarea id="oText" rows="4" maxlength="1500" placeholder="New this week: Dubai chocolate crepe!"></textarea>
  ${photoField('')}
  <label for="oOffer" style="margin:0">Link an offer (optional)</label><select id="oOffer"><option value="">No offer</option>${offers.map(o => `<option value="${esc(o.id)}">${esc(o.title)} · ${money(o.price)}</option>`).join('')}</select>
  <label class="check"><input type="checkbox" id="oPin" checked> Pin to the top</label>
  <button class="btn" type="button" id="oPost">Publish</button></div></div></div>`);
  wirePhoto();
  document.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { comFilter = b.dataset.cf; community(); });
  $('#oPost').onclick = async () => {
    const text = val('oText'), photo = $('#fPhotoUrl').value; if (!text && !photo) return toast('Write a message or add a photo');
    await addDoc(collection(db, 'posts'), { uid: auth.currentUser.uid, name: site.shopName || 'Crunchi', memberId: '', official: true, pinned: $('#oPin').checked, status: 'published', text, photo, rating: 0, likes: [], commentCount: 0, offerId: $('#oOffer').value, award: '', createdAt: serverTimestamp() });
    toast('Published');
  };
  document.querySelectorAll('[data-pst]').forEach(b => b.onclick = async () => { await updateDoc(doc(db, 'posts', b.dataset.pid), { status: b.dataset.pst }); toast(b.dataset.pst === 'published' ? 'Approved' : 'Hidden'); });
  document.querySelectorAll('[data-pin]').forEach(b => b.onclick = async () => { const p = posts.find(x => x.id === b.dataset.pin); await updateDoc(doc(db, 'posts', p.id), { pinned: !p.pinned }); });
  document.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'posts', b.dataset.pdel)); toast('Deleted'); });
  document.querySelectorAll('[data-award]').forEach(b => b.onclick = async e => {
    if (!confirmTwice(e.target)) return;
    const p = posts.find(x => x.id === b.dataset.award); const pts = Number(site.postOfMonthPoints) || 0;
    const label = 'Post of the month · ' + new Date().toLocaleDateString('en', { month: 'long', year: 'numeric' });
    await updateDoc(doc(db, 'posts', p.id), { award: label, pinned: true });
    if (pts) await updateDoc(doc(db, 'customers', p.uid), { points: increment(pts) });
    toast(`Awarded · +${pts} points to ${p.name}`);
  });
  document.querySelectorAll('[data-pcm]').forEach(b => b.onclick = () => commentsSheet(b.dataset.pcm));
}
async function commentsSheet(id) {
  const p = posts.find(x => x.id === id);
  const list = (await getDocs(query(collection(db, 'posts', id, 'comments'), orderBy('createdAt')))).docs.map(d => ({ id: d.id, ...d.data() }));
  openSheet(`${head('Comments')}<div class="flav" style="margin-bottom:8px">On: ${esc((p.text || 'photo').slice(0, 80))}</div>
  ${list.map(c => `<div class="line"><div class="t"><b>${esc(c.name)}</b>${c.official ? ' <span class="pill new">Crunchi</span>' : ''}${c.status === 'hidden' ? ' <span class="pill cancelled">hidden</span>' : ''}<div>${esc(c.text)}</div></div><button class="btn ghost small" type="button" data-ch="${c.id}" data-to="${c.status === 'hidden' ? 'published' : 'hidden'}">${c.status === 'hidden' ? 'Show' : 'Hide'}</button></div>`).join('') || '<div class="empty">No comments.</div>'}
  <label for="rText">Reply as Crunchi</label><div class="acts"><input id="rText" maxlength="500" style="flex:1"><button class="btn small" type="button" id="rSend">Reply</button></div>`);
  document.querySelectorAll('[data-ch]').forEach(b => b.onclick = async () => { await updateDoc(doc(db, 'posts', id, 'comments', b.dataset.ch), { status: b.dataset.to }); commentsSheet(id); });
  $('#rSend').onclick = async () => { const text = val('rText'); if (!text) return; await addDoc(collection(db, 'posts', id, 'comments'), { uid: auth.currentUser.uid, name: site.shopName || 'Crunchi', official: true, text, status: 'published', createdAt: serverTimestamp() }); await updateDoc(doc(db, 'posts', id), { commentCount: increment(1) }); toast('Reply posted'); commentsSheet(id); };
}

async function reviews() {
  V('<h2>Community</h2><div class="empty">Loading reviews…</div>');
  const list = (await getDocs(query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(200)))).docs.map(d => ({ id: d.id, ...d.data() }));
  if (tab !== 'community' || comFilter !== 'reviews') return;
  const avg = list.length ? list.reduce((t, r) => t + (r.rating || 0), 0) / list.length : 0;
  const dist = [5, 4, 3, 2, 1].map(n => [n, list.filter(r => r.rating === n).length]);
  V(`<h2>Community</h2><p class="sub">Ratings customers gave their completed orders (private unless they chose to share).</p>
  <div class="chips" style="margin:8px 0 14px">${[['pending', `Waiting (${pendingPosts.length})`], ['published', 'Published'], ['hidden', 'Hidden'], ['reviews', 'Order reviews']].map(([k, l]) => `<button type="button" class="chip" data-cf="${k}" aria-pressed="${comFilter === k}">${l}</button>`).join('')}</div>
  <div class="two"><div>${list.map(r => `<div class="line"><div class="t"><b>${esc(r.name)} · ${esc(r.memberId)}</b> ${stars(r.rating)}<small>Order #${shortId(r.orderId)} · ${r.createdAt ? ago(r.createdAt.toDate()) : ''}</small>${r.text ? `<div style="white-space:pre-line">${esc(r.text)}</div>` : ''}</div></div>`).join('') || '<div class="empty">No reviews yet. Customers are asked after an order is completed.</div>'}</div>
  <div><div class="stat">Average rating<b>${avg ? avg.toFixed(1) : '—'} / 5</b>${list.length} reviews</div>${dist.map(([n, c]) => `<div style="display:grid;grid-template-columns:40px minmax(0,1fr) 30px;gap:8px;align-items:center;margin:6px 0"><span>${n}★</span><div class="bar" style="margin:0;background:var(--card)"><i style="width:${list.length ? (c / list.length) * 100 : 0}%;background:var(--gold)"></i></div><span>${c}</span></div>`).join('')}</div></div>`);
  document.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { comFilter = b.dataset.cf; community(); });
}

/* ---------- promotions: promo codes, win-back message, rating requests ---------- */
async function promos() {
  V('<h2>Promotions</h2><div class="empty">Loading…</div>');
  const [ps, wb, rt] = await Promise.all([getDocs(collection(db, 'promos')), getDoc(doc(db, 'config', 'winback')), getDoc(doc(db, 'config', 'ratings'))]);
  if (tab !== 'promos') return;
  const list = ps.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
  const w = wb.exists() ? wb.data() : {}, r = rt.exists() ? rt.data() : {};
  const used = {}; try { (await getDocs(query(collection(db, 'orders'), where('promo', 'in', list.map(p => p.id).slice(0, 30))))).docs.forEach(d => { const o = d.data(); if (o.status !== 'cancelled') used[o.promo] = (used[o.promo] || 0) + 1; }); } catch (e) {}
  if (tab !== 'promos') return;
  const desc = p => `${p.type === 'amount' ? money(p.value) : p.value + '%'} off${p.minOrder ? ` · min ${money(p.minOrder)}` : ''}${p.expires ? ` · until ${esc(p.expires)}` : ''}${p.maxUses ? ` · max ${p.maxUses} uses` : ''} · ${Number(p.perCustomer ?? 1) ? `${p.perCustomer ?? 1}× per customer` : 'unlimited per customer'}`;
  V(`<h2>Promotions</h2><p class="sub">Codes customers type at checkout in the app. The discount is checked and calculated by the server, so it can't be faked. Codes are private: only you see this list.</p>
    <div class="grid" style="margin:12px 0">${list.map(p => `<div class="card"><div class="row"><b style="font-size:20px" dir="ltr">${esc(p.id)}</b><span class="pill ${p.active === false ? 'cancelled' : 'ready'}">${p.active === false ? 'Off' : 'On'}</span></div>
      <div class="flav">${desc(p)}</div><div class="flav">Used ${used[p.id] || 0} time(s)</div>${p.note ? `<div class="flav">📝 ${esc(p.note)}</div>` : ''}
      <div class="acts"><button class="btn ghost small" type="button" data-pe="${esc(p.id)}">Edit</button><button class="btn ghost small" type="button" data-pt="${esc(p.id)}">${p.active === false ? 'Turn on' : 'Turn off'}</button><button class="btn ghost small" type="button" data-px="${esc(p.id)}">Delete</button></div></div>`).join('') || '<div class="empty">No codes yet.</div>'}</div>
    <button class="btn" type="button" id="pNew">+ New promo code</button>
    <h3 style="margin-top:28px">💛 "We miss you" message</h3><div class="card" style="max-width:640px">
      <p class="note">Sent automatically every day at 3 PM to customers who ordered before but not in the last X days (each person at most once every X days). It arrives as a phone notification and in the app's bell.</p>
      <label class="check"><input type="checkbox" id="wbOn" ${w.enabled ? 'checked' : ''}> Turn on</label>
      <div class="two"><div><label for="wbDays">Days without an order</label><input id="wbDays" type="number" min="7" value="${esc(String(w.days ?? 30))}"></div><div><label for="wbCode">Promo code to include (optional)</label><input id="wbCode" dir="ltr" value="${esc(w.code || '')}" placeholder="MISSYOU10" style="text-transform:uppercase"></div></div>
      <div class="two"><div><label for="wbT">Title (English)</label><input id="wbT" maxlength="60" value="${esc(w.title || 'We miss you! 💛')}"></div><div><label for="wbTa">Title (Arabic)</label><input id="wbTa" dir="rtl" maxlength="60" value="${esc(w.titleAr || 'اشتقنالك! 💛')}"></div></div>
      <div class="two"><div><label for="wbB">Message (English)</label><textarea id="wbB" rows="2" maxlength="160">${esc(w.body || 'Come back for something sweet.')}</textarea></div><div><label for="wbBa">Message (Arabic)</label><textarea id="wbBa" dir="rtl" rows="2" maxlength="160">${esc(w.bodyAr || 'تعال لشي حلو.')}</textarea></div></div>
      <p class="note" id="wbHint"></p><button class="btn small" type="button" id="wbSave">Save</button></div>
    <h3 style="margin-top:28px">⭐ Rating requests</h3><div class="card" style="max-width:640px">
      <p class="note">After an order is completed, the customer gets "How was your order?" and rates it in the app. Requests are only sent between 10 AM and 11 PM; late orders are asked the next morning. Ratings of 3 stars or less alert you. Read them in Community → Order reviews.</p>
      <label class="check"><input type="checkbox" id="rtOn" ${r.enabled !== false ? 'checked' : ''}> Turn on</label>
      <label for="rtDelay">Minutes after the order is completed</label><input id="rtDelay" type="number" min="10" max="600" value="${esc(String(r.delayMin ?? 60))}" style="max-width:160px">
      <div><button class="btn small" type="button" id="rtSave" style="margin-top:10px">Save</button></div></div>`);
  const wbHint = () => { const c = val('wbCode').toUpperCase(); $('#wbHint').innerHTML = c && !list.find(p => p.id === c) ? `⚠ There's no promo code <b>${esc(c)}</b> yet. Create it above, or customers will get an invalid code.` : ''; };
  $('#wbCode').oninput = wbHint; wbHint();
  $('#wbSave').onclick = async () => { await setDoc(doc(db, 'config', 'winback'), { enabled: $('#wbOn').checked, days: Math.max(7, Number(val('wbDays')) || 30), code: val('wbCode').toUpperCase(), title: val('wbT'), titleAr: val('wbTa'), body: val('wbB'), bodyAr: val('wbBa') }); toast('Saved'); };
  $('#rtSave').onclick = async () => { await setDoc(doc(db, 'config', 'ratings'), { enabled: $('#rtOn').checked, delayMin: Math.min(600, Math.max(10, Number(val('rtDelay')) || 60)) }); toast('Saved'); };
  $('#pNew').onclick = () => promoSheet(null);
  $('#view').querySelectorAll('[data-pe]').forEach(b => { b.onclick = () => promoSheet(list.find(p => p.id === b.dataset.pe)); });
  $('#view').querySelectorAll('[data-pt]').forEach(b => { b.onclick = async () => { const p = list.find(x => x.id === b.dataset.pt); await updateDoc(doc(db, 'promos', p.id), { active: p.active === false }); promos(); }; });
  $('#view').querySelectorAll('[data-px]').forEach(b => { b.onclick = async () => { if (!confirmTwice(b)) return; await deleteDoc(doc(db, 'promos', b.dataset.px)); promos(); }; });
}
function promoSheet(p) {
  const x = p || { type: 'pct', value: 10, minOrder: 0, maxUses: 0, perCustomer: 1, expires: '', active: true, note: '' };
  openSheet(head(p ? 'Edit code' : 'New promo code') + `<label for="pcId">Code (letters and numbers)</label><input id="pcId" dir="ltr" maxlength="20" value="${esc(p ? p.id : '')}" ${p ? 'disabled' : ''} style="text-transform:uppercase" placeholder="SUMMER10">
    <div class="two"><div><label for="pcType">Type</label><select id="pcType"><option value="pct"${x.type !== 'amount' ? ' selected' : ''}>% off the order</option><option value="amount"${x.type === 'amount' ? ' selected' : ''}>$ off the order</option></select></div>
      <div><label for="pcVal">Value</label><input id="pcVal" type="number" min="0" step="any" value="${esc(String(x.value))}"></div></div>
    <div class="two"><div><label for="pcMin">Minimum order ($, 0 = none)</label><input id="pcMin" type="number" min="0" step="any" value="${esc(String(x.minOrder || 0))}"></div><div><label for="pcExp">Last day (empty = no end)</label><input id="pcExp" type="date" value="${esc(x.expires || '')}"></div></div>
    <div class="two"><div><label for="pcMax">Total uses allowed (0 = unlimited)</label><input id="pcMax" type="number" min="0" value="${esc(String(x.maxUses || 0))}"></div><div><label for="pcPer">Uses per customer (0 = unlimited)</label><input id="pcPer" type="number" min="0" value="${esc(String(x.perCustomer ?? 1))}"></div></div>
    <label for="pcNote">Note for you (where you posted it…)</label><input id="pcNote" maxlength="100" value="${esc(x.note || '')}">
    <p class="note">The discount applies to the items, not the delivery fee. Points are earned on the amount after the discount.</p>
    <button class="btn" type="button" id="pcSave" style="margin-top:8px">Save</button>`);
  $('#pcSave').onclick = async () => {
    const id = (p ? p.id : val('pcId')).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (id.length < 3) return toast('Code needs at least 3 letters/numbers'); const v = Number(val('pcVal'));
    if (!(v > 0) || ($('#pcType').value === 'pct' && v > 100)) return toast('Enter a valid value');
    if (!p && (await getDoc(doc(db, 'promos', id))).exists()) return toast('This code already exists');
    await setDoc(doc(db, 'promos', id), { type: $('#pcType').value, value: v, minOrder: Number(val('pcMin')) || 0, expires: val('pcExp'), maxUses: Math.max(0, parseInt(val('pcMax')) || 0), perCustomer: Math.max(0, parseInt(val('pcPer')) || 0), note: val('pcNote'), active: p ? p.active !== false : true });
    $('#sheet').classList.remove('on'); toast('Saved'); promos();
  };
}

/* ---------- suppliers: purchases (stock + expenses), payments, balance owed ---------- */
let supOpen = null;
const PAY_METHODS = [['cash', 'Cash'], ['whish', 'Whish'], ['bank', 'Bank transfer'], ['cheque', 'Cheque']];
const mUsd = m => (m.type === 'bill' ? 1 : -1) * (Number(m.amountUsd) || 0);
const amtTxt = m => (m.currency === 'LBP' ? `${Math.round(m.amount).toLocaleString('en-US')} LBP <span class="flav">(${money(m.amountUsd)})</span>` : money(m.amount));
async function suppliers() {
  V('<h2>Suppliers</h2><div class="empty">Loading…</div>');
  const [ss, ms_, is] = await Promise.all([getDocs(collection(db, 'suppliers')), getDocs(collection(db, 'supplier_moves')), getDocs(collection(db, 'ingredients'))]);
  if (tab !== 'suppliers') return;
  const sups = ss.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.name).localeCompare(b.name));
  const moves = ms_.docs.map(d => ({ id: d.id, ...d.data() }));
  ings = is.docs.map(d => ({ id: d.id, ...d.data() })).filter(i => i.active !== false).sort((x, y) => String(x.name).localeCompare(y.name));
  const bal = id => moves.filter(m => m.supplierId === id).reduce((t, m) => t + mUsd(m), 0) + (Number((sups.find(s => s.id === id) || {}).opening) || 0);
  const owed = sups.reduce((t, s) => t + Math.max(0, bal(s.id)), 0);
  const month = new Date().toISOString().slice(0, 7), boughtM = moves.filter(m => m.type === 'bill' && String(m.date).startsWith(month)).reduce((t, m) => t + (Number(m.amountUsd) || 0), 0);
  const paidM = moves.filter(m => m.type === 'payment' && String(m.date).startsWith(month)).reduce((t, m) => t + (Number(m.amountUsd) || 0), 0);
  V(`<h2>Suppliers</h2><p class="sub">Record what you buy and what you pay. Ingredients go straight into Stock (and your recipe costs); other things (cups, gas, cleaning…) go into Expenses. The balance is what you still owe.</p>
    <div class="stats" style="margin:12px 0"><div class="stat">You owe suppliers<b style="color:${owed > 0.005 ? 'var(--bad)' : 'inherit'}">${money(owed)}</b></div><div class="stat">Bought this month<b>${money(boughtM)}</b></div><div class="stat">Paid this month<b>${money(paidM)}</b></div></div>
    <div class="acts" style="margin:12px 0"><button class="btn" type="button" id="spBuy">+ Record purchase</button><button class="btn ghost" type="button" id="spPay">💸 Pay a supplier</button><button class="btn ghost" type="button" id="spNew">+ New supplier</button></div>
    <div class="grid">${sups.map(s => { const b = bal(s.id); const last = moves.filter(m => m.supplierId === s.id).sort((x, y) => String(y.date).localeCompare(String(x.date)))[0];
      return `<div class="card"><div class="row"><b style="font-size:18px">${esc(s.name)}</b>${b > 0.005 ? `<b style="color:var(--bad)">Owe ${money(b)}</b>` : b < -0.005 ? `<b style="color:#7FE0A8">Credit ${money(-b)}</b>` : '<span class="pill ready">Settled</span>'}</div>
        <div class="flav">${s.supplies ? esc(s.supplies) + ' · ' : ''}${s.phone ? `<a style="color:var(--gold)" href="https://wa.me/${esc(normWa(s.phone))}" target="_blank" rel="noopener">${esc(s.phone)}</a>` : ''}${s.terms ? ' · ' + esc(s.terms) : ''}</div>
        <div class="flav">${last ? `Last: ${last.type === 'bill' ? 'purchase' : 'payment'} ${money(last.amountUsd)} on ${esc(last.date)}` : 'No purchases yet'}</div>
        <div class="acts"><button class="btn small" type="button" data-sst="${esc(s.id)}">Statement</button><button class="btn ghost small" type="button" data-sbuy="${esc(s.id)}">+ Purchase</button><button class="btn ghost small" type="button" data-spay="${esc(s.id)}">Pay</button><button class="btn ghost small" type="button" data-sed="${esc(s.id)}">Edit</button></div></div>`; }).join('') || '<div class="empty">No suppliers yet. Add your first one.</div>'}</div>`);
  $('#spNew').onclick = () => supSheet(null);
  $('#spBuy').onclick = () => (sups.length ? buySheet(sups, null) : toast('Add a supplier first'));
  $('#spPay').onclick = () => (sups.length ? paySheet(sups, null, bal) : toast('Add a supplier first'));
  $('#view').querySelectorAll('[data-sed]').forEach(b => { b.onclick = () => supSheet(sups.find(s => s.id === b.dataset.sed)); });
  $('#view').querySelectorAll('[data-sbuy]').forEach(b => { b.onclick = () => buySheet(sups, b.dataset.sbuy); });
  $('#view').querySelectorAll('[data-spay]').forEach(b => { b.onclick = () => paySheet(sups, b.dataset.spay, bal); });
  $('#view').querySelectorAll('[data-sst]').forEach(b => { b.onclick = () => statement(sups.find(s => s.id === b.dataset.sst), moves); });
  if (supOpen) { const s = sups.find(x => x.id === supOpen); supOpen = null; if (s) statement(s, moves); }
}
const normWa = p => { const d = String(p).replace(/\D/g, ''); return d.startsWith('961') ? d : '961' + d.replace(/^0+/, ''); };
const sid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Date.now().toString(36) + Math.random().toString(36).slice(2));
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const supSel = (sups, cur) => `<select id="spSup">${sups.map(s => `<option value="${esc(s.id)}"${s.id === cur ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
function supSheet(s) {
  const x = s || {};
  openSheet(head(s ? 'Edit supplier' : 'New supplier') + `<label for="suN">Name</label><input id="suN" maxlength="60" value="${esc(x.name || '')}">
    <div class="two"><div><label for="suP">Phone</label><input id="suP" type="tel" maxlength="30" value="${esc(x.phone || '')}"></div><div><label for="suC">Contact person</label><input id="suC" maxlength="60" value="${esc(x.contact || '')}"></div></div>
    <label for="suS">What they supply</label><input id="suS" maxlength="120" value="${esc(x.supplies || '')}" placeholder="Milk, cream, cheese">
    <label for="suT">Payment terms</label><input id="suT" maxlength="60" value="${esc(x.terms || '')}" placeholder="Pay weekly / cash on delivery / 30 days">
    <label for="suO">Amount you already owed them before using this ($)</label><input id="suO" type="number" step="0.01" value="${esc(String(x.opening || 0))}">
    <label for="suNote">Notes</label><input id="suNote" maxlength="200" value="${esc(x.notes || '')}">
    <button class="btn" type="button" id="suOk" style="margin-top:12px">Save</button>`);
  $('#suOk').onclick = async () => { const name = val('suN'); if (!name) return toast('Enter the name');
    try { await setDoc(doc(db, 'suppliers', s ? s.id : sid()), { name, phone: val('suP'), contact: val('suC'), supplies: val('suS'), terms: val('suT'), opening: Number(val('suO')) || 0, notes: val('suNote'), active: true }, { merge: true }); toast('Saved'); closeSheet(); } catch (e) { toast(errMsg(e)); } };
}
function buySheet(sups, cur) {
  const rate = (site.pos || {}).lbpRate || 89500, ingOpts = `<option value="">— choose —</option>${ings.map(i => `<option value="${esc(i.id)}" data-u="${esc(i.unit)}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}`;
  const ingRow = () => `<div class="two" data-bl style="margin:0;gap:8px;grid-template-columns:2fr 1fr 1fr"><select data-bi>${ingOpts}</select><input data-bq type="number" min="0" step="any" placeholder="Qty (g/ml/pcs)"><input data-bc type="number" min="0" step="any" placeholder="Cost"></div>`;
  const othRow = () => `<div class="two" data-bo style="margin:0;gap:8px;grid-template-columns:1fr 2fr 1fr"><input data-oc list="eCats2" placeholder="Category"><input data-on placeholder="What (e.g. 500 cups)"><input data-oa type="number" min="0" step="any" placeholder="Cost"></div>`;
  openSheet(head('Record purchase') + `<label for="spSup">Supplier</label>${supSel(sups, cur)}
    <div class="two"><div><label for="bDate">Date</label><input id="bDate" type="date" value="${todayIso()}"></div><div><label for="bInv">Invoice / receipt no.</label><input id="bInv" maxlength="60"></div></div>
    <div class="two"><div><label for="bCur">Currency</label><select id="bCur"><option>USD</option><option>LBP</option></select></div><div><label for="bRate">LBP rate</label><input id="bRate" type="number" value="${rate}"></div></div>
    <h3 style="margin:14px 0 4px;font-size:16px">Ingredients (go into Stock)</h3><p class="note" style="margin:0 0 6px">Quantity in the ingredient's unit: grams, ml or pieces (1 kg = 1000 g). Cost = total for that line.</p><div id="bLines">${ings.length ? ingRow() : '<p class="note">No ingredients yet (Stock tab).</p>'}</div>${ings.length ? '<button class="btn ghost small" type="button" id="bAddL">+ Ingredient line</button>' : ''}
    <h3 style="margin:14px 0 4px;font-size:16px">Other things (go into Expenses)</h3><div id="bOthers"></div><button class="btn ghost small" type="button" id="bAddO">+ Other line</button>
    <datalist id="eCats2">${['Packaging', 'Supplies', 'Cleaning', 'Gas', 'Maintenance', 'Other'].map(c => `<option value="${c}">`).join('')}</datalist>
    <div class="row" style="margin-top:14px;font-size:18px"><b>Total</b><b id="bTot">$0.00</b></div>
    <label>Paid now</label><div class="chips2" style="gap:8px">${[['all', 'All of it'], ['none', 'Nothing (on credit)'], ['part', 'Part']].map(([k, l], i) => `<button type="button" class="chip" data-bp="${k}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div>
    <div id="bPartBox" hidden><label for="bPart">Amount paid now (same currency)</label><input id="bPart" type="number" min="0" step="any"></div>
    <div id="bMethBox"><label for="bMeth">Paid with</label><select id="bMeth">${PAY_METHODS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
    <label for="bNote">Note</label><input id="bNote" maxlength="200">
    <button class="btn" type="button" id="bOk" style="margin-top:12px;width:100%">Save purchase</button>`);
  let payMode = 'all'; const box = $('#sheetBox');
  const total = () => [...box.querySelectorAll('[data-bc]')].reduce((t, i) => t + (Number(i.value) || 0), 0) + [...box.querySelectorAll('[data-oa]')].reduce((t, i) => t + (Number(i.value) || 0), 0);
  const upd = () => { const t = total(), lbp = $('#bCur').value === 'LBP'; $('#bTot').textContent = lbp ? `${Math.round(t).toLocaleString('en-US')} LBP (${money(t / (Number($('#bRate').value) || 1))})` : money(t);
    $('#bPartBox').hidden = payMode !== 'part'; $('#bMethBox').hidden = payMode === 'none'; };
  box.oninput = upd; box.onchange = upd;
  if ($('#bAddL')) $('#bAddL').onclick = () => { $('#bLines').insertAdjacentHTML('beforeend', ingRow()); };
  $('#bAddO').onclick = () => { $('#bOthers').insertAdjacentHTML('beforeend', othRow()); };
  if (!ings.length) $('#bAddO').click();
  box.querySelectorAll('[data-bp]').forEach(b => { b.onclick = () => { payMode = b.dataset.bp; box.querySelectorAll('[data-bp]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); upd(); }; });
  const id = sid();
  $('#bOk').onclick = async e => {
    const lines = [...box.querySelectorAll('[data-bl]')].map(r => ({ ing: r.querySelector('[data-bi]').value, qty: Number(r.querySelector('[data-bq]').value), cost: Number(r.querySelector('[data-bc]').value) })).filter(l => l.ing || l.qty || l.cost);
    const others = [...box.querySelectorAll('[data-bo]')].map(r => ({ category: r.querySelector('[data-oc]').value.trim(), note: r.querySelector('[data-on]').value.trim(), amount: Number(r.querySelector('[data-oa]').value) })).filter(o => o.amount || o.note);
    if (lines.some(l => !l.ing || !(l.qty > 0) || !(l.cost >= 0))) return toast('Each ingredient line needs the ingredient, quantity and cost');
    if (others.some(o => !(o.amount > 0))) return toast('Each other line needs a cost');
    if (!lines.length && !others.length) return toast('Add at least one line');
    const t = total(), paid = payMode === 'all' ? t : payMode === 'none' ? 0 : Number(val('bPart')) || 0;
    if (paid > t + 0.001) return toast('Paid now is more than the total');
    e.target.disabled = true;
    try { const r = await rpc('supplier_purchase', { p: { id, supplierId: $('#spSup').value, date: $('#bDate').value, invoice: val('bInv'), note: val('bNote'), currency: $('#bCur').value, rate: Number($('#bRate').value) || null, lines, others, paid, method: $('#bMeth').value } });
      toast(`Purchase saved · ${money(r.totalUsd)}${r.totalUsd - r.paidUsd > 0.005 ? ` · you owe ${money(r.totalUsd - r.paidUsd)} more` : ' · paid'}`); supOpen = $('#spSup').value; closeSheet(); }
    catch (err) { e.target.disabled = false; toast(errMsg(err)); }
  };
}
function paySheet(sups, cur, bal) {
  const rate = (site.pos || {}).lbpRate || 89500;
  openSheet(head('Pay a supplier') + `<label for="spSup">Supplier</label>${supSel(sups, cur)}<p class="note" id="pyOwe"></p>
    <div class="two"><div><label for="pyAmt">Amount</label><input id="pyAmt" type="number" min="0" step="any" inputmode="decimal"></div><div><label for="pyCur">Currency</label><select id="pyCur"><option>USD</option><option>LBP</option></select></div></div>
    <div class="two"><div><label for="pyDate">Date</label><input id="pyDate" type="date" value="${todayIso()}"></div><div><label for="pyMeth">Paid with</label><select id="pyMeth">${PAY_METHODS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div></div>
    <label for="pyRate">LBP rate</label><input id="pyRate" type="number" value="${rate}"><label for="pyNote">Note</label><input id="pyNote" maxlength="200">
    <button class="btn" type="button" id="pyOk" style="margin-top:12px;width:100%">Save payment</button>`);
  const owe = () => { const b = bal($('#spSup').value); $('#pyOwe').innerHTML = b > 0.005 ? `You owe <b>${money(b)}</b>. <button class="btn ghost small" type="button" id="pyAll">Pay all</button>` : 'Nothing owed right now.'; if ($('#pyAll')) $('#pyAll').onclick = () => { $('#pyCur').value = 'USD'; $('#pyAmt').value = b.toFixed(2); }; };
  $('#spSup').onchange = owe; owe();
  const id = sid();
  $('#pyOk').onclick = async e => { const amount = Number(val('pyAmt')); if (!(amount > 0)) return toast('Enter the amount'); e.target.disabled = true;
    try { await rpc('supplier_payment', { p: { id, supplierId: $('#spSup').value, amount, currency: $('#pyCur').value, rate: Number(val('pyRate')) || null, date: $('#pyDate').value, method: $('#pyMeth').value, note: val('pyNote') } });
      toast('Payment saved'); supOpen = $('#spSup').value; closeSheet(); } catch (err) { e.target.disabled = false; toast(errMsg(err)); } };
}
function statement(s, moves) {
  const list = moves.filter(m => m.supplierId === s.id).sort((a, b) => String(a.date).localeCompare(String(b.date)) || ms(a.at) - ms(b.at));
  let run = Number(s.opening) || 0;
  const rows = list.map(m => { run += mUsd(m); const what = m.type === 'bill' ? `Purchase${m.invoice ? ' · inv ' + esc(m.invoice) : ''}${(m.lines || []).length ? `<br><small class="flav">${m.lines.map(l => esc(l.name || l.category || '') + (l.qty ? ` ${l.qty}` : '') + (l.note ? ` ${esc(l.note)}` : '')).join(', ')}</small>` : ''}` : `Payment · ${esc((PAY_METHODS.find(x => x[0] === m.method) || [, m.method])[1])}${m.note ? `<br><small class="flav">${esc(m.note)}</small>` : ''}`;
    return { m, html: `<tr><td>${esc(m.date)}</td><td>${what}</td><td class="num">${m.type === 'bill' ? amtTxt(m) : ''}</td><td class="num">${m.type === 'payment' ? amtTxt(m) : ''}</td><td class="num"><b>${money(run)}</b></td><td><button class="btn ghost small" type="button" data-smdel="${esc(m.id)}">✕</button></td></tr>` }; });
  openSheet(head(s.name) + `<p class="flav">${esc([s.supplies, s.phone, s.terms].filter(Boolean).join(' · '))}</p>
    <div class="stat" style="margin:10px 0">Balance<b style="color:${run > 0.005 ? 'var(--bad)' : 'inherit'}">${run > 0.005 ? 'You owe ' + money(run) : run < -0.005 ? 'Credit ' + money(-run) : 'Settled'}</b></div>
    <div class="scroll"><table><thead><tr><th>Date</th><th>What</th><th class="num">Bought</th><th class="num">Paid</th><th class="num">Balance $</th><th></th></tr></thead><tbody>
    ${(Number(s.opening) ? `<tr><td></td><td>Opening balance</td><td class="num">${money(s.opening)}</td><td></td><td class="num"><b>${money(s.opening)}</b></td><td></td></tr>` : '') + rows.map(r => r.html).join('') || '<tr><td colspan="6">Nothing yet.</td></tr>'}</tbody></table></div>
    <p class="note">Deleting a purchase removes it from what you owe and from Expenses, but not from Stock (use Stock → Waste / adjust for that).</p>
    <button class="btn ghost small" type="button" id="stCsv">⬇ Statement (CSV / Excel)</button>`);
  $('#stCsv').onclick = () => { let r2 = Number(s.opening) || 0; const rowsCsv = [['date', 'type', 'invoice', 'details', 'currency', 'amount', 'amount usd', 'balance usd'], ...list.map(m => { r2 += mUsd(m); return [m.date, m.type === 'bill' ? 'purchase' : 'payment', m.invoice || '', (m.lines || []).map(l => (l.name || l.category || '') + (l.qty ? ' ' + l.qty : '')).join('; ') || m.note || '', m.currency, m.amount, m.amountUsd, r2.toFixed(2)]; })];
    const csv = '﻿' + rowsCsv.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `crunchi-supplier-${s.name.replace(/\W+/g, '-')}.csv`; a.click(); };
  $('#sheetBox').querySelectorAll('[data-smdel]').forEach(b => { b.onclick = async () => { if (!confirmTwice(b)) return; const m = list.find(x => x.id === b.dataset.smdel);
    try { for (const l of (m.lines || [])) if (l.expenseId) await deleteDoc(doc(db, 'expenses', l.expenseId)); for (const x of list.filter(y => y.billId === m.id)) await deleteDoc(doc(db, 'supplier_moves', x.id)); await deleteDoc(doc(db, 'supplier_moves', m.id)); toast('Deleted'); supOpen = s.id; closeSheet(); } catch (err) { toast(errMsg(err)); } }; });
}
