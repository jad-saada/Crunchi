import { pushState, turnOnPush, turnOffPush } from './push.js';
import { savePushSub, removePushSub } from './fb.js';
import { auth, db, fs, onAuthStateChanged, signOut, $, money, esc, toast, errMsg, login, adminSetPassword, isAdmin, shortId, ago, stars, normPhone, uploadPhoto, parseLines, toLines, parseSizes, toSizes, parseList, DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS, applyColors, STATUS, todayMMDD } from './fb.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, getDocs, getDoc, setDoc, addDoc, updateDoc, deleteDoc, runTransaction, increment, serverTimestamp, Timestamp, getCountFromServer, writeBatch } = fs;
let me = null, posts = [], pendingPosts = [];

const TABS = [['dash', 'Dashboard'], ['reports', 'Reports'], ['orders', 'Orders'], ['menu', 'Menu'], ['offers', 'Offers'], ['community', 'Community'], ['customers', 'Customers'], ['settings', 'Settings']];
let tab = 'orders', site = {}, builder = {}, items = [], offers = [], live = [], customers = [];
const subs = [];

/* ---------- login ---------- */
$('#fLogin').addEventListener('submit', async e => { e.preventDefault(); $('#loginErr').textContent = ''; try { await login($('#phone').value, $('#pw').value); $('#pw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); } });
$('#logout').addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, async u => {
  subs.splice(0).forEach(f => f());
  const ok = u ? await isAdmin(u.uid) : false;
  $('#gate').hidden = ok; $('#view').hidden = !ok; $('#logout').hidden = !u; $('#tabs').innerHTML = '';
  $('#loginErr').textContent = u && !ok ? 'This account is not an admin. Ask the owner to add you in Settings › Admins.' : '';
  if (!ok) return;
  me = (await getDoc(doc(db, 'customers', u.uid))).data() || { name: 'Crunchi' };
  $('#tabs').innerHTML = TABS.map(([id, l]) => `<button type="button" class="chip" data-tab="${id}" aria-pressed="${tab === id}">${l}</button>`).join('');
  subs.push(onSnapshot(doc(db, 'settings', 'site'), s => { site = s.data() || {}; applyColors(site.colors); rerender(['settings', 'menu', 'customers']); }));
  subs.push(onSnapshot(doc(db, 'settings', 'builder'), s => { builder = s.data() || {}; rerender(['menu']); }));
  subs.push(onSnapshot(query(collection(db, 'items'), orderBy('sort')), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })); rerender(['menu']); }));
  subs.push(onSnapshot(query(collection(db, 'offers'), orderBy('sort')), s => { offers = s.docs.map(d => ({ id: d.id, ...d.data() })); rerender(['offers']); }));
  let known = null;
  subs.push(onSnapshot(query(collection(db, 'orders'), where('status', 'in', ['new', 'preparing', 'ready']), orderBy('createdAt')), s => {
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
function render() { ({ dash, reports, orders: renderOrders, menu, offers: renderOffers, community, customers: renderCustomers, settings })[tab](); }
const V = html => { $('#view').innerHTML = html; };

/* ---------- sheet ---------- */
const openSheet = html => { $('#sheetBox').innerHTML = html; $('#sheet').classList.add('on'); };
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
async function dash() {
  V('<h2>Dashboard</h2><p class="sub">Last 7 days.</p><div class="empty">Loading…</div>');
  const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - 6);
  const [snap, cc] = await Promise.all([getDocs(query(collection(db, 'orders'), where('createdAt', '>=', Timestamp.fromDate(since)))), getCountFromServer(collection(db, 'customers'))]);
  if (tab !== 'dash') return;
  const os = snap.docs.map(d => d.data()).filter(o => o.status !== 'cancelled');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const td = os.filter(o => o.createdAt && o.createdAt.toDate() >= today);
  const rev = a => a.reduce((s, o) => s + (o.total || 0), 0);
  const top = {}; os.forEach(o => o.items.forEach(x => { const k = x.name.split(' · ')[0]; top[k] = (top[k] || 0) + x.q; }));
  const topList = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 8); const max = topList[0]?.[1] || 1;
  const days = [...Array(7)].map((_, i) => { const d = new Date(since); d.setDate(d.getDate() + i); const n = new Date(d); n.setDate(n.getDate() + 1); return [d.toLocaleDateString(undefined, { weekday: 'short' }), rev(os.filter(o => o.createdAt && o.createdAt.toDate() >= d && o.createdAt.toDate() < n))]; });
  const dmax = Math.max(1, ...days.map(d => d[1]));
  V(`<h2>Dashboard</h2><p class="sub">Last 7 days, cancelled orders excluded.</p>
  <div class="stats" style="margin-top:16px"><div class="stat">Today's orders<b>${td.length}</b></div><div class="stat">Today's sales<b>${money(rev(td))}</b></div><div class="stat">7-day sales<b>${money(rev(os))}</b></div><div class="stat">Average order<b>${money(os.length ? rev(os) / os.length : 0)}</b></div><div class="stat">Members<b>${cc.data().count}</b></div></div>
  <div class="two"><div><h3>Sales by day</h3>${days.map(d => `<div style="display:grid;grid-template-columns:48px minmax(0,1fr) 80px;gap:10px;align-items:center;margin:6px 0"><span>${d[0]}</span><div class="bar" style="margin:0;background:var(--card)"><i style="width:${(d[1] / dmax) * 100}%;background:var(--gold)"></i></div><span style="text-align:right">${money(d[1])}</span></div>`).join('')}</div>
  <div><h3>Top items</h3>${topList.length ? topList.map(([k, q]) => `<div style="display:grid;grid-template-columns:minmax(0,1fr) 40px;gap:10px;margin:6px 0"><div><div>${esc(k)}</div><div class="bar" style="margin:2px 0 0;background:var(--card)"><i style="width:${(q / max) * 100}%;background:var(--gold)"></i></div></div><b style="text-align:right">${q}</b></div>`).join('') : '<div class="empty">No orders yet.</div>'}</div></div>`);
}

/* ---------- orders ---------- */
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
  const [os, ss] = await Promise.all([getDocs(query(collection(db, 'orders'), where('createdAt', '>=', Timestamp.fromDate(from)))), getDocs(query(collection(db, 'shifts'), where('openedAt', '>=', Timestamp.fromDate(new Date(from.getTime() - 86400000)))))]);
  if (tab !== 'reports') return;
  const all = os.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => ms(o.createdAt) < to.getTime());
  const done = all.filter(o => o.status === 'completed'), voids = all.filter(o => o.status === 'cancelled' && o.source === 'pos');
  const open = all.filter(o => o.source !== 'pos' && !['completed', 'cancelled'].includes(o.status));
  const shifts = ss.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => ms(x.openedAt) < to.getTime() && (ms(x.closedAt) || Date.now()) >= from.getTime()).sort((a, b) => ms(b.openedAt) - ms(a.openedAt));
  const sum = (a, f) => a.reduce((t, o) => t + (Number(f(o)) || 0), 0);
  const net = sum(done, o => o.total), gross = sum(done, o => o.subtotal ?? o.total), disc = sum(done, o => (o.discount && o.discount.amount) || 0);
  const group = (a, key, val) => { const g = {}; a.forEach(o => { const k = key(o); g[k] = g[k] || { n: 0, v: 0 }; g[k].n++; g[k].v += Number(val(o)) || 0; }); return Object.entries(g).sort((x, y) => y[1].v - x[1].v); };
  const byCh = group(done, o => (o.source === 'pos' ? 'Counter' : 'App'), o => o.total), byPay = group(done, payOf, o => o.total), byStaff = group(done.filter(o => o.source === 'pos'), o => o.staffName || '—', o => o.total);
  const itemsG = {}; done.forEach(o => (o.items || []).forEach(l => { const k = l.name; itemsG[k] = itemsG[k] || { q: 0, v: 0 }; itemsG[k].q += l.q; itemsG[k].v += l.price * l.q; }));
  const topItems = Object.entries(itemsG).sort((a, b) => b[1].v - a[1].v);
  const hours = Array(24).fill(0); done.forEach(o => { hours[new Date(ms(o.createdAt)).getHours()] += Number(o.total) || 0; }); const hmax = Math.max(1, ...hours);
  const tbl = (rows, cols) => `<div class="scroll"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows || `<tr><td colspan="${cols.length}">Nothing in this period.</td></tr>`}</tbody></table></div>`;
  const kv = arr => arr.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.n}</td><td>${money(x.v)}</td></tr>`).join('');
  const fmtL = n => Math.round(n).toLocaleString('en-US');
  V(head + `<div class="stats" style="margin-top:8px"><div class="stat">Net sales<b>${money(net)}</b></div><div class="stat">Sales<b>${done.length}</b></div><div class="stat">Average sale<b>${money(done.length ? net / done.length : 0)}</b></div><div class="stat">Discounts<b>${money(disc)}</b></div><div class="stat">Cancelled<b>${voids.length} · ${money(sum(voids, o => o.total))}</b></div></div>
    ${open.length ? `<p class="note">${open.length} app order(s) in this period are not completed yet and are not counted.</p>` : ''}
    <div class="acts" style="margin:12px 0"><button class="btn small" type="button" id="csvSales">⬇ Sales lines (CSV / Excel)</button><button class="btn ghost small" type="button" id="csvShifts">⬇ Shifts (CSV)</button></div>
    <div class="two"><div><h3>By channel</h3>${tbl(kv(byCh), ['Channel', 'Sales', 'Total'])}<h3>By payment</h3>${tbl(kv(byPay), ['Method', 'Sales', 'Total'])}<h3>By cashier</h3>${tbl(kv(byStaff), ['Cashier', 'Sales', 'Total'])}</div>
    <div><h3>Items</h3>${tbl(topItems.slice(0, 40).map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.q}</td><td>${money(x.v)}</td></tr>`).join(''), ['Item', 'Qty', 'Revenue'])}</div></div>
    <h3>Sales by hour</h3>${hours.map((v, h) => v ? `<div style="display:grid;grid-template-columns:56px minmax(0,1fr) 80px;gap:10px;align-items:center;margin:4px 0"><span>${String(h).padStart(2, '0')}:00</span><div class="bar" style="margin:0;background:var(--card)"><i style="width:${(v / hmax) * 100}%;background:var(--gold)"></i></div><span>${money(v)}</span></div>` : '').join('') || '<p class="note">No sales.</p>'}
    <h3>Shifts</h3>${tbl(shifts.map(x => { const m = x.summary || {}; const d = x.diff || {}; const bad = x.status === 'closed' && (Math.abs(d.usd || 0) >= 0.01 || (d.lbp || 0) !== 0);
      return `<tr><td>${esc(x.staffName || '')}</td><td>${new Date(ms(x.openedAt)).toLocaleString()}</td><td>${x.status === 'open' ? '<span class="pill ready">open</span>' : new Date(ms(x.closedAt)).toLocaleString()}</td><td>${x.status === 'closed' ? money(m.net) : '—'}</td>
      <td>${x.status === 'closed' ? `${money(m.expected.usd)} + ${fmtL(m.expected.lbp)} LBP` : '—'}</td><td>${x.status === 'closed' ? `${money(x.counted.usd)} + ${fmtL(x.counted.lbp)} LBP` : '—'}</td>
      <td style="${bad ? 'color:var(--bad);font-weight:700' : ''}">${x.status === 'closed' ? `${d.usd > 0 ? '+' : ''}${money(d.usd)} · ${d.lbp > 0 ? '+' : ''}${fmtL(d.lbp)} LBP` : '—'}</td><td>${esc(x.note || '')}</td></tr>`; }).join(''), ['Cashier', 'Opened', 'Closed', 'Net', 'Expected cash', 'Counted', 'Difference', 'Note'])}
    <h3>Cancelled sales</h3>${tbl(voids.map(o => `<tr><td>${esc(o.receiptNo || '')}</td><td>${new Date(ms(o.createdAt)).toLocaleString()}</td><td>${money(o.total)}</td><td>${esc(o.staffName || '')}</td><td>${esc((o.void || {}).by || '')}</td><td>${esc((o.void || {}).reason || '')}</td></tr>`).join(''), ['Receipt', 'Time', 'Total', 'Cashier', 'Cancelled by', 'Reason'])}
    <h3>Discounts given</h3>${tbl(done.filter(o => o.discount && o.discount.amount).map(o => `<tr><td>${esc(o.receiptNo || shortId(o.id))}</td><td>${esc(o.staffName || '')}</td><td>${money(o.discount.amount)}</td><td>${esc(o.discount.reason || '')}</td></tr>`).join(''), ['Receipt', 'Cashier', 'Amount', 'Reason'])}`);
  const dl = (name, rows) => { const csv = '﻿' + rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('#csvSales').onclick = () => dl(`crunchi-sales-${iso(from)}_${iso(new Date(to.getTime() - 1))}.csv`, [['date', 'time', 'receipt/order', 'channel', 'status', 'cashier', 'member', 'item', 'detail', 'qty', 'unit price', 'line total', 'sale discount', 'sale total', 'payment'],
    ...all.filter(o => o.status === 'completed' || o.status === 'cancelled').flatMap(o => { const d = new Date(ms(o.createdAt)); return (o.items || []).map(l => [iso(d), d.toTimeString().slice(0, 5), o.receiptNo || shortId(o.id), o.source === 'pos' ? 'Counter' : 'App', o.status, o.staffName || '', o.memberId || '', l.name, l.detail || '', l.q, l.price, (l.price * l.q).toFixed(2), (o.discount && o.discount.amount) || 0, o.total, payOf(o)]); })]);
  $('#csvShifts').onclick = () => dl(`crunchi-shifts-${iso(from)}.csv`, [['cashier', 'opened', 'closed', 'status', 'sales', 'net', 'expected usd', 'expected lbp', 'counted usd', 'counted lbp', 'diff usd', 'diff lbp', 'note'],
    ...shifts.map(x => { const m = x.summary || { expected: {} }; return [x.staffName, new Date(ms(x.openedAt)).toLocaleString(), x.closedAt ? new Date(ms(x.closedAt)).toLocaleString() : '', x.status, m.sales ?? '', m.net ?? '', m.expected.usd ?? '', m.expected.lbp ?? '', (x.counted || {}).usd ?? '', (x.counted || {}).lbp ?? '', (x.diff || {}).usd ?? '', (x.diff || {}).lbp ?? '', x.note || '']; })]);
  $('#view').querySelectorAll('[data-rp]').forEach(b => { b.onclick = () => { rp = { preset: b.dataset.rp }; reports(); }; });
  $('#rpGo').onclick = () => { rp = { preset: 'custom', from: $('#rpFrom').value, to: $('#rpTo').value }; if (rp.from && rp.to) reports(); };
}

function renderOrders() {
  const card = o => `<div class="order ${o.status}"><div class="row"><b>#${shortId(o.id)} · ${esc(o.name)} · ${esc(o.memberId)}</b><span class="pill ${esc(o.status)}">${esc(STATUS[o.status])}</span></div>
  <div class="flav">${o.createdAt ? o.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} · ${esc(o.mode)}${o.address ? ' · ' + esc(o.address) : ''}${/^https:\/\/maps\.google\.com\/\?q=-?[\d.]+,-?[\d.]+$/.test(o.location || '') ? ` · <a style="color:var(--gold)" href="${esc(o.location)}" target="_blank" rel="noopener">📍 Map</a>` : ''} · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}">${esc(o.phone)}</a> · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}?text=${encodeURIComponent(`Hi ${o.name}, your Crunchi order #${shortId(o.id)} is ready!`)}">Send "ready" on WhatsApp</a></div>
  <ul>${o.items.map(x => `<li>${x.q}× ${esc(x.name)}${x.detail ? ` <span class="flav">(${esc(x.detail)})</span>` : ''} — ${money(x.price * x.q)}</li>`).join('')}</ul>
  ${o.notes ? `<div><b>Notes:</b> ${esc(o.notes)}</div>` : ''}${o.area ? `<div><b>Area:</b> ${esc(o.area)} · delivery ${money(o.deliveryFee || 0)}</div>` : ''}
  <div class="row"><b>Total</b><b class="p">${money(o.total)}</b></div>
  <div class="row" style="align-items:center"><span>${o.payment === 'whish' ? `<span class="pill">Whish</span>${o.whishRef ? ` ref <b>${esc(o.whishRef)}</b>` : ''}` : '<span class="pill">Cash</span>'} ${o.paid ? '<span class="pill ready">Paid</span>' : '<span class="pill">Not paid</span>'}</span><button class="btn ghost small" data-paid="${o.id}" data-v="${o.paid ? '' : '1'}">${o.paid ? 'Mark unpaid' : 'Mark paid'}</button></div>
  <div class="acts">${o.status === 'new' ? `<button class="btn small" data-st="preparing" data-id="${o.id}">Start preparing</button>` : ''}${o.status !== 'ready' ? `<button class="btn small" data-st="ready" data-id="${o.id}">Ready</button>` : ''}<button class="btn small" data-done="${o.id}">Complete + points</button><button class="btn danger small" data-st="cancelled" data-id="${o.id}">Cancel</button></div></div>`;
  V(`<h2>Live orders</h2><p class="sub">New orders appear here with a sound while this page is open.</p><div class="pushbox" id="adminPush" style="max-width:560px"></div><div class="grid">${live.length ? live.map(card).join('') : '<div class="empty">No open orders.</div>'}</div>`);
  adminPushBox();
}
$('#view').addEventListener('click', async e => {
  const st = e.target.closest('[data-st]'); const dn = e.target.closest('[data-done]');
  const pd = e.target.closest('[data-paid]'); if (pd) { await updateDoc(doc(db, 'orders', pd.dataset.paid), { paid: !!pd.dataset.v }); return; }
  if (st) { if (st.dataset.st === 'cancelled' && !confirmTwice(st)) return; await updateDoc(doc(db, 'orders', st.dataset.id), { status: st.dataset.st }); toast(STATUS[st.dataset.st]); }
  if (dn) {
    try {
      const o0 = (await getDoc(doc(db, 'orders', dn.dataset.done))).data();
      const c0 = (await getDoc(doc(db, 'customers', o0.uid))).data() || {};
      const rf = site.referral || {};
      let refUid = null;
      if (rf.enabled && c0.referredBy && !c0.referralDone) { const r = (await getDocs(query(collection(db, 'customers'), where('memberId', '==', c0.referredBy)))).docs[0]; if (r && r.id !== o0.uid) refUid = r.id; }
      const res = await runTransaction(db, async t => {
        const oRef = doc(db, 'orders', dn.dataset.done); const o = (await t.get(oRef)).data();
        const cRef = doc(db, 'customers', o.uid); const c = (await t.get(cRef)).data() || {};
        if (o.pointsAwarded) { t.update(oRef, { status: 'completed' }); return { p: 0, ref: false }; }
        const p = Math.floor((o.subtotal ?? o.total ?? 0) * (Number(site.pointsPerDollar) || 0));
        t.update(oRef, { status: 'completed', pointsAwarded: true, pointsGiven: p });
        const ref = !!(refUid && !c.referralDone);
        const cu = { points: increment(p + (ref ? Number(rf.newPoints) || 0 : 0)), phoneVerified: true }; if (ref) cu.referralDone = true;
        t.update(cRef, cu);
        if (ref) t.update(doc(db, 'customers', refUid), { points: increment(Number(rf.referrerPoints) || 0) });
        return { p, ref };
      });
      toast(`Completed · +${res.p} points${res.ref ? ' · referral bonus given to both' : ''}`);
    } catch (err) { toast(errMsg(err)); }
  }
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
    <label class="check"><input type="checkbox" id="posCard" ${(s.pos || {}).card !== false ? 'checked' : ''}> Accept card at the counter</label>`)}
  ${box('Community & registration', `<label class="check"><input type="checkbox" id="sCom" ${s.communityEnabled !== false ? 'checked' : ''}> Show the community wall</label>
    <label class="check"><input type="checkbox" id="sApprove" ${s.communityApproval !== false ? 'checked' : ''}> Customer posts need my approval before they show</label>
    ${pair('sCt', 'Title', s.communityTitle, s.communityTitleAr)}${pair('sCi', 'Intro', s.communityIntro, s.communityIntroAr, true)}${pair('sTerms', 'Terms shown at registration', s.terms, s.termsAr, true)}`)}
  <button class="btn" id="sSave" type="button" style="margin:8px 0 24px">Save settings</button>
  ${box('Admins', `<p class="note">People who can open this panel. They must register in the app first.</p><div id="admins"></div>
    <div class="acts"><input id="aPhone" type="tel" placeholder="Their phone number" style="flex:1"><button class="btn small" id="aAdd" type="button">Add admin</button></div>`)}
  ${box('Staff (cashiers)', `<p class="note">Cashiers can sell at the counter, give discounts up to your limit, and cancel sales in their own open shift. They can't open this admin panel. They must register in the app first.</p><div id="staffList"></div>
    <div class="acts"><input id="stPhone" type="tel" placeholder="Their phone number" style="flex:1"><input id="stName" placeholder="Name on receipts" style="flex:1"><button class="btn small" id="stAdd" type="button">Add cashier</button></div>`)}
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
      referral: { enabled: $('#rOn').checked, referrerPoints: Number(val('rA')) || 0, newPoints: Number(val('rB')) || 0 }, postOfMonthPoints: Number(val('pom')) || 0, emailVerifyEnabled: $('#emOn').checked, emailBonusPoints: Number(val('emPts')) || 0,
      birthdayOffer: { title: val('sBt'), titleAr: val('sBtAr'), desc: val('sBd'), descAr: val('sBdAr') },
      pos: { lbpRate: Number(val('posRate')) || 89500, roundLbp: Number(val('posRound')) || 5000, maxDiscountPct: Math.min(100, Math.max(0, Number(val('posDisc')) || 0)), changeIn: $('#posChange').value, receiptHeader: $('#posHead').value.trim(), receiptFooter: val('posFoot'), card: $('#posCard').checked },
      communityEnabled: $('#sCom').checked, communityApproval: $('#sApprove').checked, communityTitle: val('sCt'), communityTitleAr: val('sCtAr'), communityIntro: val('sCi'), communityIntroAr: val('sCiAr'), terms: val('sTerms'), termsAr: val('sTermsAr')
    }, { merge: true });
    toast('Settings saved');
  };
  const loadAdmins = async () => { const list = (await getDocs(collection(db, 'admins'))).docs.map(d => ({ uid: d.id, ...d.data() })); $('#admins').innerHTML = list.map(a => `<div class="line"><div class="t"><b>${esc(a.name || '')}</b><small>${esc(a.phone || a.uid)}</small></div>${a.uid === auth.currentUser.uid ? '<span class="pill">You</span>' : `<button class="btn danger small" type="button" data-rmadmin="${esc(a.uid)}">Remove</button>`}</div>`).join(''); document.querySelectorAll('[data-rmadmin]').forEach(b => b.onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'admins', b.dataset.rmadmin)); toast('Admin removed'); loadAdmins(); }); };
  loadAdmins();
  const loadStaff = async () => {
    const list = (await getDocs(collection(db, 'staff'))).docs.map(d => ({ uid: d.id, ...d.data() }));
    $('#staffList').innerHTML = list.length ? list.map(a => `<div class="line"><div class="t"><b>${esc(a.name || '')}</b><small>${esc(a.phone || '')} · ${a.active === false ? 'disabled' : 'active'}</small></div><button class="btn ghost small" type="button" data-staff="${esc(a.uid)}" data-on="${a.active === false ? 1 : 0}">${a.active === false ? 'Enable' : 'Disable'}</button></div>`).join('') : '<p class="note">No cashiers yet.</p>';
  };
  loadStaff();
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
let comFilter = 'pending', officialPhoto = '';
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
