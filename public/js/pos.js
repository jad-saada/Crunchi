// Crunchi counter (POS). Money rules are enforced by the database (pos_* functions); this screen only collects input.
import { pushState, turnOnPush, turnOffPush } from './push.js';
import { startMonitor } from './monitor.js';
startMonitor('counter');
import { DEMO, db, fs, onAuthStateChanged, signOut, login, rpc, savePushSub, removePushSub, $, money, esc, toast, errMsg, DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS, offerLive } from './fb.js';
const { doc, collection, query, where, getDoc, getDocs, onSnapshot } = fs;

/* ---------- helpers ---------- */
const en = s => String(s || '').split(' / ')[0].trim();
const ar = s => { const p = String(s || '').split(' / '); return (p[1] || p[0]).trim(); };
const LS = { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const K = { drivers: 'crunchiPosDrivers', members: 'crunchiPosMembers', ings: 'crunchiPosIngs', menu: 'crunchiPosMenu', queue: 'crunchiPosQueue', failed: 'crunchiPosFailed', me: 'crunchiPosMe', prefs: 'crunchiPosPrefs' };
const r2 = n => Math.round(n * 100) / 100;
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2)).toLowerCase();
const show = id => ['sLoad', 'sLogin', 'sNoStaff', 'sOpen', 'sReg'].forEach(s => { $('#' + s).hidden = s !== id; });
const fmtL = n => Math.round(n).toLocaleString('en-US') + ' LBP';
const nowStr = ms => new Date(ms || Date.now()).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* ---------- state ---------- */
let user = null, me = null, shift = null, site = DEFAULT_SITE, builder = DEFAULT_BUILDER, items = [], offers = [], tab = null;
let tk = { lines: [], customer: null, redeem: null, discount: null, note: '', channel: 'walkin', mode: 'now', delivery: null }, soldMode = false;
const CHANNELS = [['walkin', '🚶 Walk-in'], ['whatsapp', '💬 WhatsApp'], ['phone', '📞 Phone'], ['instagram', '📸 Instagram']];
const chLabel = k => (CHANNELS.find(c => c[0] === k) || CHANNELS[0])[1];
let queue = LS.get(K.queue, []), failed = LS.get(K.failed, []), prefs = LS.get(K.prefs, { autoPrint: true });
let online = navigator.onLine;
const pos = () => site.pos || {};
const rate = () => Number(pos().lbpRate) || 89500;
const roundL = () => Number(pos().roundLbp) || 5000;
const toLbpUp = usd => Math.ceil((usd * rate()) / roundL()) * roundL();
const roundNearL = lbp => Math.round(lbp / roundL()) * roundL();

/* ---------- modal ---------- */
const openModal = html => { const box = $('#mbox'); if (!$('#modal').classList.contains('on')) { box.onclick = null; box.oninput = null; } box.innerHTML = html; $('#modal').classList.add('on'); const f = $('#mbox').querySelector('[autofocus]'); if (f) setTimeout(() => f.focus(), 30); };
const closeModal = () => { $('#modal').classList.remove('on'); $('#mbox').onclick = null; $('#mbox').oninput = null; };
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* ---------- connection + offline queue ---------- */
function renderNet() {
  const n = queue.length;
  $('#net').className = 'netpill' + (!online ? ' off' : n ? ' wait' : '');
  $('#net').textContent = !online ? `● Offline${n ? ' · ' + n + ' waiting' : ''}` : n ? `⟳ Syncing ${n}` : '● Online';
  if (failed.length) $('#net').textContent += ` · ⚠ ${failed.length}`;
}
function markOnline(v) { if (online !== v) { online = v; renderNet(); if (v) { flush(); loadMenu(); refreshMembers(); } } }
window.addEventListener('online', () => markOnline(true));
window.addEventListener('offline', () => markOnline(false));
let flushing = false;
async function flush() {
  if (flushing || !queue.length) return; flushing = true;
  try {
    while (queue.length) {
      try { const q = queue[0]; if (q.kind === 'paidout') await rpc('pos_paid_out', q.args); else if (q.kind === 'waste') await rpc('stock_adjust', q.args); else await rpc('pos_sale', { p: q }); queue.shift(); LS.set(K.queue, queue); markOnline(true); }
      catch (e) {
        if (e.offline) { markOnline(false); break; }
        failed.push({ sale: queue.shift(), error: e.message }); LS.set(K.queue, queue); LS.set(K.failed, failed);
        toast('⚠ An offline sale could not be saved. Open Sales to see it.');
      }
    }
  } finally { flushing = false; renderNet(); }
}
setInterval(flush, 15000);
window.addEventListener('beforeunload', e => { if (queue.length) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- menu (cached for offline) ---------- */
async function loadMenu() {
  try {
    const [s, b, is, os] = await Promise.all([getDoc(doc(db, 'settings', 'site')), getDoc(doc(db, 'settings', 'builder')), getDocs(collection(db, 'items')), getDocs(collection(db, 'offers'))]);
    site = { ...DEFAULT_SITE, ...(s.exists() ? s.data() : {}) }; builder = b.exists() ? b.data() : DEFAULT_BUILDER;
    items = is.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active !== false).sort((a, b2) => (a.sort ?? 0) - (b2.sort ?? 0));
    offers = os.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.active && (!offerLive || offerLive(o))).sort((a, b2) => (a.sort ?? 0) - (b2.sort ?? 0));
    LS.set(K.menu, { site, builder, items, offers, at: Date.now() });
    if (user) getDoc(doc(db, 'config', 'drivers')).then(d => { drivers = d.exists() ? (d.data().list || []).filter(x => x && x.name) : []; LS.set(K.drivers, drivers); }).catch(() => {});
  } catch (e) {
    const c = LS.get(K.menu, null);
    if (c) ({ site, builder, items, offers } = c); else if (!items.length) { items = DEFAULT_ITEMS.map((x, i) => ({ id: 'd' + i, ...x })); offers = []; }
  }
  if (!$('#sReg').hidden) renderReg();
}
setInterval(() => { if (online) loadMenu(); }, 180000);

/* ---------- boot / auth ---------- */
onAuthStateChanged(null, async u => {
  user = u; if (onlineUnsub) { onlineUnsub(); onlineUnsub = null; } if (!u) { me = null; shift = null; show('sLogin'); $('#who').textContent = 'POS'; $('#salesBtn').hidden = $('#shiftBtn').hidden = $('#onlineBtn').hidden = $('#orderAlert').hidden = true; online0 = null; onlineOrders = []; return; }
  show('sLoad'); await loadMenu();
  try { me = await rpc('pos_me'); LS.set(K.me, { uid: u.uid, me }); markOnline(true); }
  catch (e) { const c = LS.get(K.me, null); if (e.offline && c && c.uid === u.uid) { me = c.me; markOnline(false); } else { toast(errMsg(e)); me = { staff: false }; } }
  route();
});
function route() {
  if (!me || !me.staff) { show('sNoStaff'); return; }
  shift = me.shift || null; watchOnline(); renderOnlineBtn(); refreshMembers();
  $('#who').textContent = `${me.name}${me.admin ? ' (owner)' : ''}${shift ? ' · shift open' : ''}`;
  $('#salesBtn').hidden = $('#shiftBtn').hidden = !shift;
  if (!shift) { show('sOpen'); return; }
  show('sReg'); renderReg(); flush();
  if (location.hash === '#online') onlinePanel();
}
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); const b = e.submitter || $('#fLogin button'); b.disabled = true;
  try { await login($('#lPhone').value, $('#lPw').value); } catch (err) { toast(errMsg(err)); } b.disabled = false;
});
document.addEventListener('click', async e => {
  if (!e.target.closest('[data-logout]')) return;
  if (queue.length) return toast('Wait until the offline sales are synced before logging out.');
  closeModal(); await signOut();
});
$('#openBtn').addEventListener('click', async () => {
  try {
    $('#openBtn').disabled = true;
    shift = await rpc('pos_open_shift', { p_opening: { usd: Number($('#oUsd').value) || 0, lbp: Number($('#oLbp').value) || 0 } });
    me.shift = shift; LS.set(K.me, { uid: user.uid, me }); route(); toast('Shift opened');
  } catch (e) { toast(e.offline ? 'You need internet to open a shift.' : errMsg(e)); }
  $('#openBtn').disabled = false;
});

/* ---------- register (menu + ticket) ---------- */
function tabs() {
  const secs = (site.sections || []).filter(s => items.some(i => i.section === s.id)).map(s => ({ id: s.id, label: en(s.title) }));
  if (builder && builder.enabled !== false && (builder.bases || []).length) secs.push({ id: '__build', label: '🧇 ' + en(builder.title || 'Build') });
  if (offers.length) secs.push({ id: '__offers', label: '🏷️ Offers' });
  return secs;
}
function renderReg() {
  const ts = tabs(); if (!tab || !ts.some(x => x.id === tab)) tab = ts[0] ? ts[0].id : null;
  $('#tabs').innerHTML = ts.map(x => `<button type="button" class="chip" data-tab="${esc(x.id)}" aria-pressed="${x.id === tab}">${esc(x.label)}</button>`).join('');
  const img = p => p ? `<img src="${esc(p)}" alt="" loading="lazy" onerror="this.remove()">` : '';
  if (tab === '__offers') $('#grid').innerHTML = offers.map(o => `<button type="button" class="it" data-offer="${esc(o.id)}">${img(o.photo)}<b>${esc(en(o.title))}</b><span class="pr">${money(o.price)}</span></button>`).join('');
  else if (tab === '__build') $('#grid').innerHTML = (builder.bases || []).map((x, i) => `<button type="button" class="it" data-base="${i}">${img(x.photo)}<b>${esc(en(x.name))}</b><span class="pr">from ${money(x.price)}</span></button>`).join('');
  else $('#grid').innerHTML = items.filter(i => i.section === tab).map(x => { const out = x.soldOut || x.autoOut; return `<button type="button" class="it${out ? ' out' : ''}" data-item="${esc(x.id)}">${img(x.photo)}<b>${esc(en(x.name))}</b><span class="pr">${out ? (x.autoOut && !x.soldOut ? 'SOLD OUT (stock)' : 'SOLD OUT') : x.sizes && x.sizes.length ? 'from ' + money(Math.min(...x.sizes.map(z => z.price))) : money(x.price)}</span></button>`; }).join('');
  $('#soldBar').hidden = !soldMode;
  renderTicket();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderReg(); } });

function addLine(l) {
  const f = tk.lines.find(x => x.name === l.name && x.detail === l.detail && x.price === l.price && !x.reward && !l.reward);
  if (f) f.q = Math.min(99, f.q + (l.q || 1)); else tk.lines.push({ q: 1, ...l });
  renderTicket();
}
$('#grid').addEventListener('click', e => {
  const it = e.target.closest('[data-item]'), of = e.target.closest('[data-offer]'), bs = e.target.closest('[data-base]');
  if (of) { const o = offers.find(x => x.id === of.dataset.offer); addLine({ name: en(o.title), nameAr: ar(o.title), detail: 'Offer', price: Number(o.price) || 0, ref: { k: 'o', id: o.id } }); return; }
  if (bs) return builderPicker(+bs.dataset.base);
  if (!it) return; const x = items.find(i => i.id === it.dataset.item);
  if (soldMode) { const v = !x.soldOut; rpc('pos_set_sold_out', { p_item: x.id, p_sold: v }).then(() => { x.soldOut = v; renderReg(); toast(`${en(x.name)}: ${v ? 'sold out' : 'available again'}`); }).catch(e => toast(e.offline ? 'Needs internet.' : errMsg(e))); return; }
  if (x.soldOut || x.autoOut) return toast(`${en(x.name)} is sold out${x.autoOut && !x.soldOut ? ' (an ingredient is at 0 in stock)' : ''}`);
  if (!(x.sizes && x.sizes.length) && !(x.flavors && x.flavors.length)) { addLine({ name: en(x.name), nameAr: ar(x.name), detail: '', price: Number(x.price) || 0, ref: { k: 'i', id: x.id, size: null, flavor: null } }); return; }
  itemPicker(x);
});
function itemPicker(x) {
  let size = x.sizes && x.sizes.length ? (x.sizes.length > 2 ? 1 : 0) : -1, flav = x.flavors && x.flavors.length ? x.flavors[0] : '';
  const draw = () => openModal(`<h3>${esc(en(x.name))}</h3>
    ${size >= 0 ? `<div class="sub">Size</div><div class="chips2">${x.sizes.map((z, j) => `<button type="button" class="chip" data-sz="${j}" aria-pressed="${j === size}">${esc(en(z.label))} · ${money(z.price)}</button>`).join('')}</div>` : ''}
    ${flav ? `<div class="sub">Flavor</div><div class="chips2">${x.flavors.map(f => `<button type="button" class="chip" data-fl="${esc(f)}" aria-pressed="${f === flav}">${esc(en(f))}</button>`).join('')}</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="pkAdd" style="flex:1">Add · ${money(size >= 0 ? x.sizes[size].price : x.price)}</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  draw();
  $('#mbox').onclick = e => {
    const z = e.target.closest('[data-sz]'), f = e.target.closest('[data-fl]');
    if (z) { size = +z.dataset.sz; draw(); } else if (f) { flav = f.dataset.fl; draw(); }
    else if (e.target.id === 'pkAdd') {
      const parts = [size >= 0 ? en(x.sizes[size].label) : '', flav ? en(flav) : ''].filter(Boolean);
      addLine({ name: en(x.name), nameAr: ar(x.name), detail: parts.join(', '), price: Number(size >= 0 ? x.sizes[size].price : x.price) || 0, ref: { k: 'i', id: x.id, size: size >= 0 ? en(x.sizes[size].label) : null, flavor: flav ? en(flav) : null } }); closeModal(); $('#mbox').onclick = null;
    }
  };
}
function builderPicker(bi) {
  // stays open after "Add" so several sweets can be built in a row; "Done" closes it
  const base = builder.bases[bi]; let fl = null, fee = 0, tops = new Set(), last = null; const added = [];
  const price = () => r2(Number(base.price) + fee + [...tops].reduce((t, i) => t + Number(builder.toppings[i].price || 0), 0));
  const line = () => { const parts = [fl ? en(fl) : '', ...[...tops].map(i => '+' + en(builder.toppings[i].name))].filter(Boolean);
    return { name: en(base.name), nameAr: ar(base.name), detail: parts.join(', '), price: price(), ref: { k: 'b', base: en(base.name), flavor: fl ? en(fl) : null, tops: [...tops].map(i => en(builder.toppings[i].name)) } }; };
  const draw = () => openModal(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">${esc(en(base.name))}${added.length ? ` <span class="pill ready">${added.length} added</span>` : ''}</h3></div>
    ${added.length ? `<div class="sub" style="margin:6px 0">✓ ${added.map(x => esc(x.detail || x.name)).join(' · ')}</div>` : ''}
    ${(builder.tiers || []).map(tr => `<div class="sub">${esc(en(tr.name))} ${tr.fee ? '+' + money(tr.fee) : '· included'}</div><div class="chips2">${tr.flavors.map(f => `<button type="button" class="chip" data-bf="${esc(f)}" data-fee="${Number(tr.fee) || 0}" aria-pressed="${fl === f}">${esc(en(f))}</button>`).join('')}</div>`).join('')}
    ${(builder.toppings || []).length ? `<div class="sub">Toppings</div><div class="chips2">${builder.toppings.map((t, i) => `<button type="button" class="chip" data-bt="${i}" aria-pressed="${tops.has(i)}">${esc(en(t.name))} +${money(t.price)}</button>`).join('')}</div>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="bkAdd" style="flex:1">Add · ${money(price())}</button>${last ? `<button class="btn ghost" type="button" id="bkAgain">+1 same</button>` : ''}<button class="btn ghost" type="button" id="bkDone">${added.length ? '✓ Done' : 'Cancel'}</button></div>`);
  draw();
  $('#mbox').onclick = e => {
    const f = e.target.closest('[data-bf]'), t = e.target.closest('[data-bt]');
    if (f) { fl = f.dataset.bf; fee = Number(f.dataset.fee) || 0; draw(); }
    else if (t) { const i = +t.dataset.bt; tops.has(i) ? tops.delete(i) : tops.add(i); draw(); }
    else if (e.target.id === 'bkAdd') {
      if ((builder.tiers || []).length && !fl) return toast('Pick a flavor');
      last = line(); addLine({ ...last }); added.push(last);
      fl = null; fee = 0; tops = new Set(); draw(); toast(`Added: ${en(base.name)}${last.detail ? ' · ' + last.detail : ''}`);
    }
    else if (e.target.id === 'bkAgain' && last) { addLine({ ...last }); added.push(last); draw(); toast(`Added again: ${last.detail || last.name}`); }
    else if (e.target.id === 'bkDone') { closeModal(); $('#mbox').onclick = null; }
  };
}

/* ---------- ticket ---------- */
const subtotal = () => r2(tk.lines.reduce((t, l) => t + l.price * l.q, 0));
const discAmt = () => { const d = tk.discount, s = subtotal(); if (!d || !(d.value > 0)) return 0; return d.type === 'pct' ? r2(s * Math.min(d.value, 100) / 100) : Math.min(r2(d.value), s); };
const total = () => r2(subtotal() - discAmt());
function renderTicket() {
  const c = tk.customer;
  $('#memberBox').innerHTML = c
    ? `<div class="memb">⭐ <span><b>${esc(c.name)}</b> · ${esc(c.memberId)}<br><small>${c.offline ? `offline · ~${c.points} pts as of ${new Date(c.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : `${c.points} pts`}${tk.redeem ? ` · redeeming ${tk.redeem.points}` : ''}</small></span>${!c.offline && (site.rewards || []).some(r => r.points <= c.points) && !tk.redeem ? '<button class="btn ghost small" type="button" id="rwBtn">🎁 Reward</button>' : ''}<button class="btn ghost small x" type="button" id="mClear" aria-label="Remove member">✕</button></div>`
    : `<label for="mq" style="margin:0 0 4px;font-weight:700">⭐ Customer ID (for points)</label><form class="mrow" id="mForm"><input id="mq" placeholder="e.g. CR-00042 or phone" autocomplete="off" inputmode="text" style="font-size:17px;padding:12px"><button class="btn small" type="submit">Find</button></form>`;
  const dup = c && onlineOrders.find(o => o.uid && o.uid === c.uid);
  const dl = tk.delivery;
  $('#srcBox').innerHTML = `<div class="chips2" style="margin:0 0 6px;gap:6px">${[['now', '✓ Now'], ['Delivery', '🛵 Delivery'], ['Pickup', '🕒 Pickup later']].map(([k, l]) => `<button type="button" class="chip" data-md="${k}" aria-pressed="${tk.mode === k}" style="padding:7px 10px;font-size:13px">${l}</button>`).join('')}</div>
    ${tk.mode !== 'now' ? `<div class="memb" style="margin-bottom:6px;font-size:13px">${tk.mode === 'Delivery' ? '🛵' : '🕒'} <span>${dl ? `<b>${esc(dl.name)}</b> · ${esc(dl.phone)}${tk.mode === 'Delivery' ? `<br><small>${esc(dl.area)} · ${esc(dl.address)}</small>` : ''}` : '<b>Add the customer details</b>'}</span><button class="btn ghost small x" type="button" id="dlEdit">${dl ? 'Edit' : 'Add'}</button></div>` : ''}
    <div class="chips2" style="margin:0;gap:6px">${CHANNELS.map(([k, l]) => `<button type="button" class="chip" data-ch="${k}" aria-pressed="${tk.channel === k}" style="padding:7px 10px;font-size:13px">${l}</button>`).join('')}</div>
    ${tk.channel === 'whatsapp' ? `<div class="sub" style="margin:6px 0 0;font-size:13px">If the WhatsApp message starts with <b>“New order #…”</b>, it came from the app and is already in 🛎 Online. Don't enter it again:</div><form class="mrow" id="waFind" style="margin-top:6px"><input id="waNo" placeholder="Order # e.g. A1B2C" autocomplete="off" style="padding:8px"><button class="btn ghost small" type="submit">Open</button></form>` : ''}
    ${dup ? `<div class="warn" style="margin:6px 0 0">⚠ <b>${esc(c.name)}</b> already has an app order <b>#${esc(dup.id.slice(-5).toUpperCase())}</b> (${money(dup.total)}, ${esc(ST[dup.status] || dup.status)}). Don't enter it twice. <button class="btn ghost small" type="button" id="dupOpen">Open it</button></div>` : ''}`;
  $('#lines').innerHTML = tk.lines.length ? tk.lines.map((l, i) => `<div class="ln"><div><b>${esc(l.name)}</b>${l.detail ? `<small>${esc(l.detail)}</small>` : ''}${tk.note && i === 0 ? '' : ''}</div>
    <div class="qty">${l.reward ? '<span>1</span>' : `<button type="button" data-dec="${i}" aria-label="Less">−</button><span>${l.q}</span><button type="button" data-inc="${i}" aria-label="More">+</button>`}</div><b>${l.reward ? 'FREE' : money(l.price * l.q)}</b></div>`).join('')
    + (tk.note ? `<div class="sub" style="margin-top:6px">📝 ${esc(tk.note)}</div>` : '')
    : '<div class="empty" style="margin-top:20px">Tap items to start a sale.</div>';
  const d = discAmt(), t = total();
  $('#tot').innerHTML = `<div class="row"><span>Subtotal</span><span>${money(subtotal())}</span></div>
    ${d ? `<div class="row"><span>Discount${tk.discount.type === 'pct' ? ' ' + tk.discount.value + '%' : ''} <small>(${esc(tk.discount.reason)})</small></span><span>−${money(d)}</span></div>` : ''}
    ${tk.mode === 'Delivery' && dlFee() ? `<div class="row"><span>Delivery (${esc((tk.delivery || {}).area || '')})</span><span>${money(dlFee())}</span></div>` : ''}
    <div class="row" style="align-items:baseline"><span>Total</span><span class="big">${money(t + (tk.mode === 'Delivery' ? dlFee() : 0))}</span></div>
    <div class="row"><small>${fmtL(toLbpUp(t))}</small><small>rate ${rate().toLocaleString('en-US')}</small></div>`;
  const empty = !tk.lines.length; ['#payCash', '#payWhish', '#payCard'].forEach(s => { $(s).disabled = empty; });
  const later = tk.mode !== 'now'; $('#payNow').hidden = later; $('#paySend').hidden = !later;
  $('#paySend').disabled = empty; $('#paySend').textContent = tk.mode === 'Delivery' ? `🛵 Send delivery order · ${money(total() + dlFee())}` : `🕒 Save pickup order · ${money(total())}`;
  $('#payWhish').hidden = !(site.payments || {}).whish && !(site.pos || {}).whish;
  $('#payCard').hidden = pos().card === false;
}
const areas = () => ((site.delivery || {}).areas || []);
const dlFee = () => { const a = areas().find(x => en(x.name) === (tk.delivery || {}).area); return a ? Number(a.fee) || 0 : 0; };
function deliveryModal() {
  const d = tk.delivery || { name: tk.customer ? tk.customer.name : '', phone: '', area: areas()[0] ? en(areas()[0].name) : '', address: '', location: '' }, dlv = tk.mode === 'Delivery';
  let saved = [];
  openModal(`<h3>${dlv ? '🛵 Delivery details' : '🕒 Pickup details'}</h3>
    <form id="dFind" class="memb" style="margin-bottom:6px">⭐ <input id="dq" value="${esc(tk.customer ? tk.customer.memberId : '')}" placeholder="Customer ID (CR-00042) or phone" autocomplete="off" style="flex:1;min-width:0"><button class="btn small" type="submit">Find</button></form>
    <div id="dWho" class="sub" style="margin:0 0 6px">${tk.customer ? '' : 'Registered? Enter their ID to fill everything in. Not registered: type the details below.'}</div>
    <div id="dSaved" class="chips2" style="margin:0 0 6px;gap:6px"></div>
    <div class="two"><div><label for="dName">Customer name</label><input id="dName" value="${esc(d.name)}" maxlength="60"></div><div><label for="dPhone">Phone</label><input id="dPhone" value="${esc(d.phone)}" inputmode="tel" maxlength="30" placeholder="70 123 456"></div></div>
    ${dlv ? `${areas().length ? `<label for="dArea">Area</label><select id="dArea">${areas().map(a => `<option value="${esc(en(a.name))}"${en(a.name) === d.area ? ' selected' : ''}>${esc(en(a.name))} · ${money(Number(a.fee) || 0)}</option>`).join('')}</select>` : ''}
      <label for="dAddr">Address (building, floor, landmark)</label><textarea id="dAddr" rows="2" maxlength="300">${esc(d.address)}</textarea>
      <label for="dLoc">Location link (optional, paste from WhatsApp)</label><input id="dLoc" value="${esc(d.location)}" placeholder="https://maps.google.com/…">` : ''}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="dOk2" style="flex:1">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  const useAddr = i => { const a = saved[i]; if (!a || !dlv) return;
    if ($('#dArea') && areas().some(x => en(x.name) === a.area)) $('#dArea').value = a.area; else if (a.area) toast(`${a.area} isn't in your delivery areas, pick the closest one.`);
    $('#dAddr').value = [a.details].filter(Boolean).join(''); $('#dLoc').value = a.lat != null && a.lng != null ? `https://maps.google.com/?q=${a.lat},${a.lng}` : '';
    $('#dSaved').querySelectorAll('[data-sa]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.sa === i))); };
  const load = async q => {
    try { const f = await findMember(q); if (!f) return toast('No member found. Type the details by hand.');
      if (f.offline) return toast('Saved addresses need internet. Type the details by hand.');
      const c = await rpc('pos_customer_delivery', { p_uid: f.uid }); if (!c) return toast('No member found');
      tk.customer = { uid: c.uid, name: c.name, memberId: c.memberId, points: c.points };
      $('#dName').value = c.name || ''; if (c.phone) $('#dPhone').value = c.phone; saved = c.addresses || [];
      $('#dWho').innerHTML = `⭐ <b>${esc(c.name)}</b> · ${esc(c.memberId)} · ${c.points} pts${dlv ? (saved.length ? ' · pick an address:' : ' · no saved address, type it below') : ''}`;
      $('#dSaved').innerHTML = dlv ? saved.map((a, i) => `<button type="button" class="chip" data-sa="${i}" aria-pressed="false" style="padding:7px 10px;font-size:13px">📍 ${esc(a.label || 'Address')} · ${esc(a.area || '')}</button>`).join('') : '';
      if (dlv && saved.length && !(tk.delivery && tk.delivery.address)) useAddr(0);
    } catch (err) { toast(err.quiet ? err.message : errMsg(err)); }
  };
  $('#dFind').onsubmit = e => { e.preventDefault(); const q = $('#dq').value.trim(); if (q) load(q); };
  $('#dSaved').onclick = e => { const b = e.target.closest('[data-sa]'); if (b) useAddr(+b.dataset.sa); };
  if (tk.customer && !tk.delivery) load(tk.customer.memberId); else (tk.customer ? $('#dName') : $('#dq')).focus();
  $('#dOk2').onclick = () => {
    const v = { name: $('#dName').value.trim(), phone: $('#dPhone').value.trim(), area: dlv && $('#dArea') ? $('#dArea').value : '', address: dlv ? $('#dAddr').value.trim() : '', location: dlv ? $('#dLoc').value.trim() : '' };
    if (!v.name) return toast('Enter the customer name'); if (v.phone.replace(/\D/g, '').length < 7) return toast('Enter the phone number'); if (dlv && !v.address) return toast('Enter the address');
    if (v.location && !/^https:\/\/(maps\.google\.com|www\.google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)\//.test(v.location)) return toast('The location must be a Google Maps link (or leave it empty)');
    tk.delivery = v; closeModal(); renderTicket();
  };
}
async function sendLaterOrder() {
  if (tk.discount || tk.redeem) return toast('Discounts and rewards can only be used on orders paid now.');
  if (!tk.delivery) return deliveryModal();
  const id = uuid(), o = { id, source: 'counter', channel: tk.channel === 'walkin' ? 'phone' : tk.channel, mode: tk.mode, ...tk.delivery, memberId: tk.customer ? tk.customer.memberId : '',
    items: tk.lines.map(l => ({ name: l.name, nameAr: l.nameAr || '', detail: l.detail || '', price: r2(l.price), q: l.q, ref: l.ref || null })), deliveryFee: tk.mode === 'Delivery' ? dlFee() : 0,
    notes: tk.note, paid: false, payment: 'cash', takenBy: me.name, createdAt: { _ts: Date.now() } };
  o.total = r2(subtotal() + o.deliveryFee);
  printNow(orderTicketHTML(o)); // print inside the tap
  try { await rpc('pos_create_order', { p: { id, mode: tk.mode, channel: o.channel, delivery: tk.delivery, items: o.items, customerUid: tk.customer ? tk.customer.uid : '', note: tk.note } });
    toast(`${tk.mode === 'Delivery' ? '🛵 Delivery' : '🕒 Pickup'} order #${id.slice(-5).toUpperCase()} saved. It's in 🛎 Online: complete it when paid.`); resetTicket(); }
  catch (e) { openModal(`<h3>⚠ Order NOT saved</h3><p>${esc(e.offline ? 'No internet. Orders for later need a connection.' : errMsg(e))}</p><p class="sub">The ticket printed, but the order isn't in the system. Fix the problem and tap Send again.</p><button class="btn" type="button" data-close>OK</button>`); }
}
$('#paySend').addEventListener('click', sendLaterOrder);
$('#srcBox').addEventListener('click', e => {
  const md = e.target.closest('[data-md]'); if (md) { tk.mode = md.dataset.md; if (tk.mode !== 'now' && tk.channel === 'walkin') tk.channel = 'whatsapp'; renderTicket(); if (tk.mode !== 'now' && !tk.delivery) deliveryModal(); return; }
  if (e.target.id === 'dlEdit') return deliveryModal();
  const b = e.target.closest('[data-ch]'); if (b) { tk.channel = b.dataset.ch; renderTicket(); if (tk.channel === 'whatsapp') setTimeout(() => $('#waNo') && $('#waNo').focus(), 30); return; }
  if (e.target.id === 'dupOpen') onlinePanel();
});
$('#srcBox').addEventListener('submit', e => {
  if (e.target.id !== 'waFind') return; e.preventDefault(); const q = $('#waNo').value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(-5); if (!q) return;
  const o = onlineOrders.find(x => x.id.slice(-5).toUpperCase() === q);
  if (o) { toast(`Found #${q} · ${o.name} · already in Online orders`); onlinePanel(); } else toast(`No open app order #${q}. It may already be completed; check Sales or Admin → Orders.`);
});
$('#lines').addEventListener('click', e => {
  const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
  if (inc) { const l = tk.lines[+inc.dataset.inc]; l.q = Math.min(99, l.q + 1); }
  if (dec) { const i = +dec.dataset.dec; tk.lines[i].q--; if (tk.lines[i].q <= 0) tk.lines.splice(i, 1); }
  renderTicket();
});
$('#clearBtn').addEventListener('click', () => { if (!tk.lines.length && !tk.customer) return; if (confirmClear()) { resetTicket(); } });
const confirmClear = () => window.confirm('Clear this sale?');
function resetTicket() { tk = { lines: [], customer: null, redeem: null, discount: null, note: '', channel: 'walkin', mode: 'now', delivery: null }; renderTicket(); }

// member: online lookup, or the saved list when offline (phones stored only as SHA-256 hashes)
async function refreshMembers() { if (!online || !me || !me.staff) return; try { const l = await rpc('pos_member_list'); LS.set(K.members, { at: Date.now(), list: l }); } catch (e) {} }
setInterval(refreshMembers, 30 * 60000);
const sha = async t => { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); };
async function localFind(q0) {
  const c = LS.get(K.members, null); if (!c) return null; const q = String(q0).replace(/\s/g, '').toUpperCase(), d = q.replace(/\D/g, '');
  let hit = null;
  if (/^(CR-?)?\d{1,6}$/.test(q)) hit = c.list.find(m => m.memberId === 'CR-' + d.padStart(5, '0'));
  else if (d.length >= 7 && crypto.subtle) { const h = await sha(d.startsWith('961') ? '+' + d : '+961' + d.replace(/^0+/, '')); hit = c.list.find(m => m.ph === h); }
  return hit ? { uid: hit.uid, name: hit.name, memberId: hit.memberId, points: hit.points, offline: true, asOf: c.at } : null;
}
async function findMember(q) {
  try { return await rpc('pos_find_customer', { p_q: q }); }
  catch (err) { if (!err.offline) throw err; markOnline(false); const c = await localFind(q); if (!c) { const e2 = new Error(LS.get(K.members, null) ? 'No member found in the saved list (offline).' : 'Member lookup needs internet.'); e2.quiet = true; throw e2; } return c; }
}
$('#memberBox').addEventListener('submit', async e => {
  e.preventDefault(); const q = $('#mq').value.trim(); if (!q) return;
  try { const c = await findMember(q); if (!c) return toast('No member found'); tk.customer = c; renderTicket(); toast(`⭐ ${c.name}${c.offline ? ' (offline · points added when back online)' : ` · ${c.points} pts`}`); }
  catch (err) { toast(err.quiet ? err.message : errMsg(err)); }
});
$('#memberBox').addEventListener('click', e => {
  if (e.target.id === 'mClear') { tk.lines = tk.lines.filter(l => !l.reward); tk.customer = null; tk.redeem = null; renderTicket(); }
  if (e.target.id === 'rwBtn') {
    const rs = (site.rewards || []).filter(r => r.points <= tk.customer.points);
    openModal(`<h3>Redeem a reward</h3><p class="sub">${esc(tk.customer.name)} has ${tk.customer.points} points.</p><div class="chips2">${rs.map((r, i) => `<button type="button" class="chip" data-rw="${i}">🎁 ${esc(en(r.label))} · ${r.points} pts</button>`).join('')}</div><button class="btn ghost" type="button" data-close>Cancel</button>`);
    $('#mbox').onclick = ev => { const b = ev.target.closest('[data-rw]'); if (!b) return; const r = rs[+b.dataset.rw];
      tk.redeem = { label: r.label, points: r.points }; tk.lines.push({ name: '🎁 ' + en(r.label), nameAr: ar(r.label), detail: `Reward · ${r.points} pts`, price: 0, q: 1, reward: true, ref: { k: 'r', label: en(r.label) } });
      closeModal(); $('#mbox').onclick = null; renderTicket(); };
  }
});
// discount + note
$('#discBtn').addEventListener('click', () => {
  const d = tk.discount || { type: 'pct', value: 0, reason: '' }, maxp = pos().maxDiscountPct ?? 20;
  openModal(`<h3>Discount</h3>${me.admin ? '' : `<p class="sub">Up to ${maxp}% without the owner.</p>`}
    <div class="chips2"><button type="button" class="chip" data-dt="pct" aria-pressed="${d.type === 'pct'}">%</button><button type="button" class="chip" data-dt="amt" aria-pressed="${d.type === 'amt'}">$ amount</button>
    ${[5, 10, 15, 20].map(v => `<button type="button" class="chip" data-dq="${v}">${v}%</button>`).join('')}</div>
    <label for="dVal">Value</label><input id="dVal" type="number" min="0" step="0.5" value="${d.value || ''}" autofocus>
    <label for="dWhy">Reason (required)</label><input id="dWhy" maxlength="120" value="${esc(d.reason)}" placeholder="e.g. Regular customer, staff meal">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="dOk" style="flex:1">Apply</button><button class="btn ghost" type="button" id="dOff">Remove</button></div>`);
  let type = d.type;
  $('#mbox').onclick = e => {
    const t = e.target.closest('[data-dt]'), q = e.target.closest('[data-dq]');
    if (t) { type = t.dataset.dt; $('#mbox').querySelectorAll('[data-dt]').forEach(b => b.setAttribute('aria-pressed', b.dataset.dt === type)); }
    if (q) { type = 'pct'; $('#dVal').value = q.dataset.dq; $('#mbox').querySelectorAll('[data-dt]').forEach(b => b.setAttribute('aria-pressed', b.dataset.dt === 'pct')); }
    if (e.target.id === 'dOff') { tk.discount = null; closeModal(); renderTicket(); }
    if (e.target.id === 'dOk') {
      const value = Number($('#dVal').value) || 0, reason = $('#dWhy').value.trim();
      if (value <= 0) return toast('Enter a discount');
      if (!reason) return toast('Write a reason for the discount');
      const amt = type === 'pct' ? subtotal() * Math.min(value, 100) / 100 : value;
      if (!me.admin && amt > subtotal() * maxp / 100 + 0.001) return toast(`Above ${maxp}% needs the owner`);
      tk.discount = { type, value, reason }; closeModal(); $('#mbox').onclick = null; renderTicket();
    }
  };
});
$('#noteBtn').addEventListener('click', () => {
  openModal(`<h3>Note</h3><input id="nTxt" maxlength="200" value="${esc(tk.note)}" placeholder="e.g. table 3, no nuts" autofocus><div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="nOk" style="flex:1">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('#nOk').onclick = () => { tk.note = $('#nTxt').value.trim(); closeModal(); renderTicket(); };
});

/* ---------- payment ---------- */
$('#payCash').addEventListener('click', () => cashModal());
$('#payWhish').addEventListener('click', () => refModal('whish'));
$('#payCard').addEventListener('click', () => refModal('card'));
const memberStrip = () => tk.customer
  ? `<div class="memb" style="margin-bottom:10px">⭐ <span><b>${esc(tk.customer.name)}</b> · ${esc(tk.customer.memberId)} · ${tk.customer.points} pts<br><small>Points will be added to this customer</small></span></div>`
  : `<form class="mrow" id="payMemForm" style="margin-bottom:10px;align-items:center"><span style="white-space:nowrap">⭐</span><input id="payMq" placeholder="Customer ID for points (optional)" autocomplete="off"><button class="btn ghost small" type="submit">Add</button></form>`;
$('#mbox').addEventListener('submit', async e => {
  if (e.target.id !== 'payMemForm') return; e.preventDefault(); const q = $('#payMq').value.trim(); if (!q) return;
  try { const c = await findMember(q); if (!c) return toast('No member found');
    tk.customer = c; renderTicket(); e.target.outerHTML = memberStrip(); toast(`⭐ ${c.name}${c.offline ? ' (offline)' : ` · ${c.points} pts`}`); }
  catch (err) { toast(err.quiet ? err.message : errMsg(err)); }
});
function refModal(method) {
  const t = total();
  openModal(`<h3>${method === 'whish' ? 'Whish' : 'Card'} payment</h3>${memberStrip()}<div class="due"><span>Total</span><b>${money(t)}</b></div>
    <label for="pRef">Reference (optional)</label><input id="pRef" maxlength="60" placeholder="${method === 'whish' ? 'Whish transfer ref' : 'Card slip / last 4'}">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="pOk" style="flex:1">Complete sale</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('#pOk').onclick = () => complete({ method, ref: $('#pRef').value.trim(), rate: rate() });
}
function cashModal(tIn, onDone, head) {
  const t = tIn ?? total(), dueL = toLbpUp(t); let mode = pos().changeIn === 'mix' ? 'mix' : 'lbp';
  openModal(`<h3>Cash</h3>${head ?? memberStrip()}<div class="due"><span>Total</span><span><b>${money(t)}</b> &nbsp;·&nbsp; <b>${fmtL(dueL)}</b></span></div>
    <div class="two"><div><label for="cUsd">Received USD</label><input id="cUsd" type="number" min="0" step="1" inputmode="decimal" autofocus></div>
    <div><label for="cLbp">Received LBP</label><input id="cLbp" type="number" min="0" step="1000" inputmode="numeric"></div></div>
    <div class="keys"><button type="button" data-ex="usd">Exact $</button><button type="button" data-ex="lbp">Exact LBP</button><button type="button" data-au="5">+$5</button><button type="button" data-au="10">+$10</button>
    <button type="button" data-au="20">+$20</button><button type="button" data-au="50">+$50</button><button type="button" data-al="500000">+500k</button><button type="button" data-al="1000000">+1M</button></div>
    <div class="chips2"><span class="sub" style="align-self:center">Change in:</span><button type="button" class="chip" data-cm="lbp">LBP</button><button type="button" class="chip" data-cm="mix">USD + LBP</button><button type="button" class="chip" id="cClr">Clear</button></div>
    <div class="chg" id="chg"></div>
    <div style="display:flex;gap:8px"><button class="btn" type="button" id="cOk" style="flex:1">Complete sale</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  const calc = () => {
    const u = Number($('#cUsd').value) || 0, l = Number($('#cLbp').value) || 0, paid = u + l / rate(), ch = r2(paid - t);
    let out = { usd: 0, lbp: 0 };
    if (ch > 0.004) { if (mode === 'mix') { out.usd = Math.floor(ch); out.lbp = roundNearL((ch - out.usd) * rate()); } else out.lbp = roundNearL(ch * rate()); }
    const short = paid < t - 0.01;
    $('#chg').className = 'chg' + (short ? ' bad' : '');
    $('#chg').textContent = !u && !l ? 'Enter the cash received' : short ? `Still due: ${money(t - paid)} · ${fmtL(toLbpUp(t - paid))}` : `Change: ${out.usd ? '$' + out.usd + (out.lbp ? ' + ' : '') : ''}${out.lbp || !out.usd ? fmtL(out.lbp) : ''}`;
    $('#mbox').querySelectorAll('[data-cm]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cm === mode));
    $('#cOk').disabled = (!u && !l) || short;
    return { cashIn: { usd: u, lbp: l }, changeOut: out };
  };
  calc();
  $('#mbox').oninput = calc;
  $('#mbox').onclick = e => {
    const b = e.target;
    if (b.dataset.ex === 'usd') { $('#cUsd').value = t; $('#cLbp').value = ''; }
    if (b.dataset.ex === 'lbp') { $('#cLbp').value = dueL; $('#cUsd').value = ''; }
    if (b.dataset.au) $('#cUsd').value = (Number($('#cUsd').value) || 0) + Number(b.dataset.au);
    if (b.dataset.al) $('#cLbp').value = (Number($('#cLbp').value) || 0) + Number(b.dataset.al);
    if (b.dataset.cm) mode = b.dataset.cm;
    if (b.id === 'cClr') { $('#cUsd').value = ''; $('#cLbp').value = ''; }
    if (b.id === 'cOk') { const c = calc(); const pay = { method: 'cash', rate: rate(), ...c }; return onDone ? onDone(pay) : complete(pay); }
    calc();
  };
}

let busy = false, lastReceipt = null;
async function complete(payment) {
  if (busy) return; busy = true;
  const sale = { id: uuid(), shiftId: shift.id, at: Date.now(), items: tk.lines.map(l => ({ name: l.name, nameAr: l.nameAr || '', detail: l.detail || '', price: r2(l.price), q: l.q, ref: l.ref || null })),
    discount: tk.discount ? { type: tk.discount.type, value: tk.discount.value, reason: tk.discount.reason } : null,
    customerUid: tk.customer ? tk.customer.uid : '', redeem: tk.redeem, payment, note: tk.note, channel: tk.channel };
  const view = { ...sale, subtotal: subtotal(), discountAmt: discAmt(), total: total(), staffName: me.name, customer: tk.customer };
  let res = null;
  try { res = await rpc('pos_sale', { p: sale }); markOnline(true); }
  catch (e) {
    if (!e.offline) { busy = false; return toast(errMsg(e)); }
    markOnline(false); queue.push({ ...sale, offline: true }); LS.set(K.queue, queue); renderNet();
  }
  busy = false;
  lastReceipt = { ...view, receiptNo: res ? res.receiptNo : 'OFFLINE-' + sale.id.slice(0, 6).toUpperCase(), pointsGiven: res ? res.pointsGiven : null, customerPoints: res ? res.customerPoints : null, offline: !res };
  resetTicket(); closeModal();
  if (prefs.autoPrint) printReceipt(lastReceipt);
  const ch = payment.changeOut;
  openModal(`<h3>✓ Sale complete</h3><p class="sub">${esc(lastReceipt.receiptNo)} · ${money(lastReceipt.total)}${lastReceipt.offline ? ' · saved offline, will sync automatically' : ''}</p>
    ${payment.method === 'cash' && (ch.usd || ch.lbp) ? `<div class="due"><span>Give change</span><b>${ch.usd ? '$' + ch.usd + (ch.lbp ? ' + ' : '') : ''}${ch.lbp ? fmtL(ch.lbp) : ''}</b></div>` : ''}
    ${lastReceipt.customer && res ? `<p>⭐ ${esc(lastReceipt.customer.name)}: +${res.pointsGiven} points · balance ${res.customerPoints}</p>` : ''}
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" data-close style="flex:1">New sale</button><button class="btn ghost" type="button" id="rePrint">🖨 Print receipt</button></div>`);
  $('#rePrint').onclick = () => printReceipt(lastReceipt);
}


/* ---------- online (app) orders at the counter ---------- */
let onlineUnsub = null, online0 = null, onlineOrders = [], alarm = null, drivers = LS.get(K.drivers, []);
const ST = { new: 'New', preparing: 'Preparing', ready: 'Ready', out: '🛵 Out' };
function ring() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.35, 0.7].forEach(d => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0.25, a.currentTime + d); o.start(a.currentTime + d); o.stop(a.currentTime + d + 0.22); }); } catch (e) {} }
function watchOnline() {
  if (onlineUnsub) return;
  onlineUnsub = onSnapshot(query(collection(db, 'orders'), where('status', 'in', ['new', 'preparing', 'ready', 'out'])), snap => {
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(o => o.source !== 'pos').sort((a, b) => (a.createdAt ? a.createdAt.toMillis() : 0) - (b.createdAt ? b.createdAt.toMillis() : 0));
    const fresh = online0 ? list.filter(o => o.status === 'new' && !online0.has(o.id)) : [];
    online0 = new Set(list.map(o => o.id)); onlineOrders = list; renderOnlineBtn(); if (!$('#sReg').hidden) renderTicket();
    if (fresh.length) {
      ring(); clearInterval(alarm); alarm = setInterval(() => { if (onlineOrders.some(o => o.status === 'new')) ring(); else clearInterval(alarm); }, 20000);
      const o = fresh[fresh.length - 1];
      $('#orderAlert').innerHTML = `🛎 <b>New online order #${esc(o.id.slice(-5).toUpperCase())}</b> · ${esc(o.name || '')} · ${esc(o.mode || '')} · ${money(o.total)} <span style="margin-inline-start:auto;text-decoration:underline">Open</span>`;
      $('#orderAlert').hidden = false;
    }
    if ($('#modal').classList.contains('on') && $('#mbox [data-online]')) onlinePanel(true);
  }, () => {});
}
function renderOnlineBtn() {
  const n = onlineOrders.filter(o => o.status === 'new').length, all = onlineOrders.length;
  $('#onlineBtn').hidden = !me || !me.staff;
  $('#onlineBtn').innerHTML = `🛎 Online${all ? ` <span class="count" style="background:${n ? '#e5484d' : 'var(--card)'};color:#fff;border-radius:999px;padding:0 7px;margin-inline-start:4px">${n || all}</span>` : ''}`;
  if (!n) { $('#orderAlert').hidden = true; clearInterval(alarm); }
}
$('#onlineBtn').addEventListener('click', () => onlinePanel());
$('#orderAlert').addEventListener('click', () => { $('#orderAlert').hidden = true; onlinePanel(); });
const payLabel = o => (o.payment === 'whish' ? `Whish${o.whishRef ? ' · ref ' + esc(o.whishRef) : ''}` : 'Cash') + (o.paid ? ' · <b style="color:#7FE0A8">PAID</b>' : ' · not paid');
function onlinePanel(refresh) {
  const card = o => `<div class="card" style="padding:12px;margin:10px 0;border-inline-start:4px solid ${o.status === 'new' ? '#e5484d' : o.status === 'out' ? '#9FD0FF' : o.status === 'ready' ? '#7FE0A8' : 'var(--gold)'}">
    <div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><b>#${esc(o.id.slice(-5).toUpperCase())} · ${esc(o.name || '')}${o.memberId ? ' · ' + esc(o.memberId) : ''}</b>${o.source === 'counter' ? `<span class="pill">${chLabel(o.channel)} · by ${esc(o.takenBy || '')}</span>` : '<span class="pill">📱 App</span>'}<span class="pill">${ST[o.status] || esc(o.status)}</span></div>
    <div class="sub" style="margin:4px 0">${o.createdAt ? o.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} · <b>${esc(o.mode || '')}</b>${o.area ? ' · ' + esc(o.area) : ''}${o.address ? ' · ' + esc(o.address) : ''}${/^https:\/\/maps\.google\.com\/\?q=-?[\d.]+,-?[\d.]+$/.test(o.location || '') ? ` · <a href="${esc(o.location)}" target="_blank" rel="noopener" style="color:var(--gold)">📍 Map</a>` : ''}${o.phone ? ` · <a href="tel:${esc(o.phone)}" style="color:var(--gold)">${esc(o.phone)}</a>` : ''}</div>
    ${(o.items || []).map(l => `<div>${l.q}× <b>${esc(String(l.name).split(' / ')[0])}</b>${l.detail ? ` <span class="sub">(${esc(String(l.detail).split(' / ')[0])})</span>` : ''}</div>`).join('')}
    ${o.notes ? `<div class="warn" style="margin:6px 0">📝 ${esc(o.notes)}</div>` : ''}
    ${o.status === 'out' ? `<div class="memb" style="margin:6px 0">🛵 With <b>${esc(o.driver || '')}</b> since ${o.outAt ? new Date(o.outAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</div>` : ''}
    <div class="row" style="margin-top:6px"><span>${payLabel(o)}</span><b style="color:var(--gold)">${money(o.total)}</b></div>
    <div class="acts" style="margin-top:8px;flex-wrap:wrap;gap:6px">${o.status === 'new' ? `<button class="btn small" type="button" data-oa="preparing" data-oid="${esc(o.id)}">✓ Accept & print ticket</button>` : ''}${o.status !== 'ready' && o.status !== 'out' ? `<button class="btn ${o.status === 'new' ? 'ghost ' : ''}small" type="button" data-oa="ready" data-oid="${esc(o.id)}">Ready</button>` : ''}${o.mode === 'Delivery' && o.status !== 'out' && o.status !== 'new' ? `<button class="btn ${o.status === 'ready' ? '' : 'ghost '}small" type="button" data-oa="out" data-oid="${esc(o.id)}">🛵 Out for delivery</button>` : ''}
      <button class="btn ${o.status === 'out' || (o.status === 'ready' && o.mode !== 'Delivery') ? '' : 'ghost '}small" type="button" data-oa="complete" data-oid="${esc(o.id)}">${o.status === 'out' ? '✓ Delivered: take the cash' : 'Complete + points'}</button><button class="btn ghost small" type="button" data-oa="print" data-oid="${esc(o.id)}">🖨 Ticket</button><button class="btn ghost small" type="button" data-oa="cancelled" data-oid="${esc(o.id)}">Cancel</button></div></div>`;
  const html = `<div data-online style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">🛎 Online orders</h3><button class="btn ghost small" type="button" data-close>Close</button></div>
    ${onlineOrders.length ? onlineOrders.map(card).join('') : '<div class="empty" style="margin-top:20px">No open online orders.</div>'}`;
  if (refresh) { $('#mbox').innerHTML = html; return; }
  openModal(html);
  $('#mbox').onclick = async e => {
    const b = e.target.closest('[data-oa]'); if (!b) return; const o = onlineOrders.find(x => x.id === b.dataset.oid); if (!o) return; const a = b.dataset.oa;
    if (a === 'print') return printHTML(orderTicketHTML(o));
    if (a === 'cancelled') { if (!window.confirm(`Cancel order #${o.id.slice(-5).toUpperCase()} from ${o.name}?`)) return; }
    if (a === 'complete') return completeOnline(o);
    if (a === 'out') return driverPick(o);
    if (a === 'preparing') printNow(orderTicketHTML(o)); // print right away, inside the tap, so no browser blocks it
    try { b.disabled = true; await rpc('pos_order_action', { p_id: o.id, p_action: a }); toast(a === 'preparing' ? 'Accepted' : a === 'ready' ? 'Marked ready' : 'Cancelled'); }
    catch (err) { b.disabled = false; toast(err.offline ? 'Needs internet.' : errMsg(err)); }
  };
}
function completeOnline(o) {
  const done = async settle => {
    try { const r = await rpc('pos_order_action', { p_id: o.id, p_action: 'completed', p_settle: settle }); closeModal();
      toast(`Order #${o.id.slice(-5).toUpperCase()} completed${r.points ? ` · +${r.points} points to ${o.name}` : ''}${r.referral ? ' · referral bonus given' : ''}`);
      if (settle && settle.method === 'cash' && (settle.changeOut.usd || settle.changeOut.lbp)) setTimeout(() => toast(`Give change: ${settle.changeOut.usd ? '$' + settle.changeOut.usd + ' ' : ''}${settle.changeOut.lbp ? fmtL(settle.changeOut.lbp) : ''}`), 1800);
    } catch (err) { toast(err.offline ? 'Needs internet.' : errMsg(err)); }
  };
  const head = `<p class="sub">Order #${esc(o.id.slice(-5).toUpperCase())} · ${esc(o.name || '')}</p>`;
  if (o.paid) { openModal(`<h3>Complete order</h3>${head}<p>Already paid (${o.payment === 'whish' ? 'Whish' : 'cash'}). Points will be added to ${esc(o.name || 'the customer')}.</p><div style="display:flex;gap:8px"><button class="btn" type="button" id="ocOk" style="flex:1">Complete + points</button><button class="btn ghost" type="button" data-close>Back</button></div>`);
    $('#ocOk').onclick = () => done(null); return; }
  openModal(`<h3>Complete order</h3>${head}<div class="due"><span>To collect</span><b>${money(o.total)}</b></div><p class="sub">How is it being paid?</p>
    <div class="acts" style="flex-wrap:wrap;gap:8px"><button class="btn" type="button" id="ocCash">Cash at the counter</button>${o.payment === 'whish' ? '<button class="btn ghost" type="button" id="ocWhish">Whish received</button>' : ''}<button class="btn ghost" type="button" id="ocCard">Card</button>
    ${o.mode === 'Delivery' && o.status !== 'out' ? '<button class="btn ghost" type="button" id="ocLater">🛵 Send with a driver (cash later)</button>' : ''}</div><button class="btn ghost small" type="button" data-close style="margin-top:12px">Back</button>`);
  $('#ocCash').onclick = () => { if (!shift) return toast('Open a shift first.'); cashModal(Number(o.total) || 0, done, head); };
  if ($('#ocWhish')) $('#ocWhish').onclick = () => done({ method: 'whish', rate: rate(), ref: o.whishRef || '' });
  $('#ocCard').onclick = () => done({ method: 'card', rate: rate() });
  if ($('#ocLater')) $('#ocLater').onclick = () => driverPick(o);
}
function driverPick(o) {
  openModal(`<h3>🛵 Out for delivery</h3><p class="sub">Order #${esc(o.id.slice(-5).toUpperCase())} · ${esc(o.name || '')} · ${esc(o.area || '')} · to collect ${o.paid ? 'nothing (paid)' : money(o.total)}</p>
    <p class="sub" style="margin-top:8px">Who is taking it?</p>
    <div class="chips2" style="gap:8px">${drivers.map((d, i) => `<button type="button" class="chip" data-drv="${i}" style="padding:12px 16px;font-size:16px">🛵 ${esc(d.name)}</button>`).join('') || '<span class="sub">No drivers saved yet (Admin → Settings → Counter → Drivers). Type a name:</span>'}</div>
    <div class="acts" style="margin-top:10px"><input id="drvOther" maxlength="40" placeholder="Other driver name" style="flex:1;min-width:0"><button class="btn ghost" type="button" id="drvGo">Send</button></div>
    <button class="btn ghost small" type="button" data-close style="margin-top:12px">Back</button>`);
  const go = async name => {
    if (!name) return toast('Choose the driver');
    try { await rpc('pos_order_action', { p_id: o.id, p_action: 'out', p_settle: { driver: name } }); toast(`🛵 #${o.id.slice(-5).toUpperCase()} is out with ${name}${o.paid ? '' : ` · collect ${money(o.total)}`}`); onlinePanel(); }
    catch (err) { toast(err.offline ? 'Needs internet.' : errMsg(err)); }
  };
  $('#mbox').onclick = e => { const b = e.target.closest('[data-drv]'); if (b) go(drivers[+b.dataset.drv].name); };
  $('#drvGo').onclick = () => go($('#drvOther').value.trim());
}
async function driversPanel() {
  openModal('<h3>🛵 Drivers</h3><div class="empty">Loading…</div>');
  let done = [];
  try { const since = new Date(); since.setHours(since.getHours() < 5 ? -19 : 5, 0, 0, 0); // business day starts 5 AM
    done = (await getDocs(query(collection(db, 'orders'), where('mode', '==', 'Delivery'), where('completedAt', '>=', since.getTime())))).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.driver && x.status === 'completed'); } catch (e) {}
  const names = [...new Set([...drivers.map(d => d.name), ...onlineOrders.filter(x => x.status === 'out').map(x => x.driver), ...done.map(x => x.driver)])].filter(Boolean);
  const rows = names.map(n => { const out = onlineOrders.filter(x => x.status === 'out' && x.driver === n), dl = done.filter(x => x.driver === n);
    const owe = out.filter(x => !x.paid).reduce((t, x) => t + (Number(x.total) || 0), 0), fees = dl.reduce((t, x) => t + (Number(x.deliveryFee) || 0), 0);
    return `<div class="card" style="padding:12px;margin:8px 0"><div class="row"><b>🛵 ${esc(n)}</b><span>${out.length ? `<b style="color:var(--gold)">Carrying ${money(owe)}</b>` : 'At the shop'}</span></div>
      ${out.map(x => `<div class="sub">#${esc(x.id.slice(-5).toUpperCase())} · ${esc(x.area || '')} · ${x.paid ? 'paid' : money(x.total)} · out since ${x.outAt ? new Date(x.outAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</div>`).join('')}
      <div class="sub" style="margin-top:4px">Today: ${dl.length} delivered · delivery fees ${money(fees)}</div></div>`; }).join('');
  openModal(`<div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">🛵 Drivers</h3><button class="btn ghost small" type="button" data-close>Close</button></div>
    <p class="sub">"Carrying" is cash for orders still out. When a driver is back, open 🛎 Online → the order → "Delivered: take the cash".</p>${rows || '<div class="empty">No deliveries today.</div>'}`);
}
/* receipt language: Admin → Settings → Counter → Receipt language (en | ar | both) */
const RCPT_AR = { Receipt: 'إيصال', Date: 'التاريخ', Cashier: 'الكاشير', 'Order via': 'الطلب عبر', Member: 'رقم العضو', Subtotal: 'المجموع الفرعي', Discount: 'حسم', TOTAL: 'المجموع',
  Rate: 'سعر الصرف', 'Paid by': 'طريقة الدفع', Cash: 'نقداً', Card: 'بطاقة', 'Received USD': 'المستلم $', 'Received LBP': 'المستلم ل.ل', 'Change USD': 'الباقي $', 'Change LBP': 'الباقي ل.ل', Ref: 'المرجع',
  'Points earned': 'النقاط المكتسبة', 'Points balance': 'رصيد النقاط', Note: 'ملاحظة', 'DELIVERY ORDER': 'طلب توصيل', 'PICKUP ORDER': 'طلب استلام', ORDER: 'طلب', Order: 'الطلب', 'Taken by': 'استلمه',
  'DELIVER TO': 'التوصيل إلى', CUSTOMER: 'الزبون', Name: 'الاسم', Phone: 'الهاتف', Area: 'المنطقة', Address: 'العنوان', 'Delivery fee': 'رسم التوصيل', 'PAY ON DELIVERY': 'الدفع عند الاستلام',
  'TO PAY': 'المطلوب', PAID: 'مدفوع', FREE: 'مجاناً', 'Points are added once the order is paid.': 'تُضاف النقاط بعد الدفع.', 'Points will be added when synced.': 'تُضاف النقاط عند عودة الإنترنت.',
  'DRIVER TICKET': 'ورقة السائق', Items: 'عدد القطع', Time: 'الوقت', 'Scan for location': 'امسح للموقع', 'Call the customer when you arrive.': 'اتصل بالزبون عند الوصول.' };
const rLang = () => pos().receiptLang || 'en';
const T = k => { const a = RCPT_AR[k]; return !a ? k : rLang() === 'ar' ? a : rLang() === 'both' ? `${k} / ${a}` : k; };
const W = html => (rLang() === 'ar' ? `<div dir="rtl">${html}</div>` : html);
const pick = (enTxt, arTxt) => { const e = esc(String(enTxt || '').split(' / ')[0]), a = esc(arTxt || String(enTxt || '').split(' / ')[1] || ''); return rLang() === 'ar' ? (a || e) : rLang() === 'both' && a && a !== e ? `${e}<br>${a}` : e; };
const itemName = l => pick(l.name, l.nameAr);
const itemDetail = l => pick(l.detail, l.detailAr);
function orderTicketHTML(o) {
  const L = (a, b) => `<div class="r"><span>${a}</span><span>${b}</span></div>`, no = esc(o.id.slice(-5).toUpperCase()), dlv = o.mode === 'Delivery', pa = pos();
  const via = o.source === 'counter' ? chLabel(o.channel).replace(/^\S+ /, '') : 'App';
  const t = Number(o.total) || 0, lbp = Math.ceil((t * rate()) / roundL()) * roundL(), at = o.createdAt ? (o.createdAt.toMillis ? o.createdAt.toMillis() : o.createdAt._ts) : Date.now();
  const nItems = (o.items || []).reduce((n, l) => n + l.q, 0);
  const collect = o.paid ? `<div class="r bigp"><span>${T('PAID')}</span><span>${o.payment === 'whish' ? 'Whish' : T('Cash')}</span></div>` : `<div class="c bigp" style="border:2px solid #000;padding:4px;margin:4px 0">${dlv ? T('PAY ON DELIVERY') : T('TO PAY')}: ${money(t)}<br>${fmtL(lbp)}</div>`;
  const items = (o.items || []).map(l => `<div>${l.q} x ${itemName(l)}</div>${l.detail ? `<div style="padding-inline-start:10px">${itemDetail(l)}</div>` : ''}<div class="r"><span></span><span>${l.price ? money(l.price * l.q) : T('FREE')}</span></div>`).join('');
  const addr = `${L(T('Name'), esc(o.name || ''))}${o.phone ? L(T('Phone'), esc(o.phone)) : ''}${dlv ? `${L(T('Area'), esc(o.area || ''))}<div>${T('Address')}: ${esc(o.address || '')}</div>` : ''}`;
  // 1) customer receipt: same look as a counter receipt, marked DELIVERY / PICKUP with the details
  const receipt = `<div class="c"><h1>${esc(site.shopName || 'Crunchi')}</h1>${(pa.receiptHeader || '').split('\n').filter(Boolean).map(x => `<div>${esc(x)}</div>`).join('')}
      <div class="bigp" style="font-size:18px;margin-top:4px">${dlv ? T('DELIVERY ORDER') : o.mode === 'Pickup' ? T('PICKUP ORDER') : T('ORDER')}</div></div><hr>
    ${L(T('Order'), '#' + no)}${L(T('Date'), nowStr(at))}${L(T('Order via'), esc(via))}${o.takenBy ? L(T('Taken by'), esc(o.takenBy)) : ''}${o.memberId ? L(T('Member'), esc(o.memberId)) : ''}<hr>
    <div class="bigp" style="font-size:13px">${dlv ? T('DELIVER TO') : T('CUSTOMER')}</div>${addr}<hr>
    ${items}<hr>
    ${L(T('Subtotal'), money(o.subtotal != null ? o.subtotal : t - (Number(o.deliveryFee) || 0)))}${o.discount ? L(T('Discount') + (o.promo ? ` (${esc(o.promo)})` : ''), '-' + money(o.discount)) : ''}${dlv ? L(T('Delivery fee'), money(Number(o.deliveryFee) || 0)) : ''}<div class="r bigp"><span>${T('TOTAL')}</span><span>${money(t)}</span></div>
    ${L('', fmtL(lbp))}${L(T('Rate'), rate().toLocaleString('en-US'))}<hr>${collect}
    ${o.memberId && !o.paid ? `<div>${T('Points are added once the order is paid.')}</div>` : ''}
    ${o.notes ? `<hr><div>${T('Note')}: ${esc(o.notes)}</div>` : ''}<hr>
    <div class="c">${esc(pa.receiptFooter || 'Thank you! Order online & earn points.')}</div><br>`;
  if (!dlv) return W(receipt);
  // 2) driver ticket
  const mapQ = /^https:\/\//.test(o.location || '') ? o.location : `https://maps.google.com/?q=${encodeURIComponent([o.address, o.area, 'Lebanon'].filter(Boolean).join(', '))}`;
  const mode = pa.driverTicket || 'two';
  if (mode === 'none') return W(receipt);
  return W(receipt + `${mode === 'two' ? '<div class="pgcut"></div>' : '<div class="c">- - - - - - ✂ DRIVER COPY - - - - - -</div><br>'}
    <div class="c"><div class="bigp">DRIVER TICKET</div><div class="bigp" style="font-size:20px">#${no}</div></div><hr>
    <div class="bigp" style="font-size:14px">${esc(o.name || '')}</div>${o.phone ? `<div class="bigp" style="font-size:16px">📞 ${esc(o.phone)}</div>` : ''}<hr>
    <div class="bigp">${esc(o.area || '')}</div><div style="font-size:14px;font-weight:700">${esc(o.address || '')}</div>
    <div class="c" style="margin-top:4px"><span data-qr="${esc(mapQ)}"></span><div>${T('Scan for location')}</div></div><hr>
    ${L(T('Items'), nItems)}${L(T('Time'), nowStr(at))}${o.notes ? `<div>${T('Note')}: ${esc(o.notes)}</div>` : ''}${collect}<div class="c">${T('Call the customer when you arrive.')}</div><br>`);
}
async function pushBoxHTML() { const st = await pushState(); return st === 'on' ? '🔔 Order alerts are on for this device. <button class="btn ghost small" type="button" id="pPushOff">Turn off</button>' : st === 'off' ? '<button class="btn ghost" type="button" id="pPushOn">🔔 Turn on order alerts on this device</button>' : st === 'denied' ? 'Notifications are blocked for this site in the browser settings.' : st === 'ios-install' ? 'On iPhone/iPad: install the counter (Share → Add to Home Screen) to get alerts.' : ''; }

/* ---------- receipts ---------- */
function receiptHTML(r) {
  const p = r.payment || {}, pa = pos(), L = (a, b) => `<div class="r"><span>${a}</span><span>${b}</span></div>`;
  const disc = r.discountAmt ?? (r.discount && r.discount.amount) ?? 0;
  return W(`<div class="c"><h1>${esc(site.shopName || 'Crunchi')}</h1>${(pa.receiptHeader || '').split('\n').filter(Boolean).map(x => `<div>${esc(x)}</div>`).join('')}</div><hr>
    ${L(T('Receipt'), esc(r.receiptNo))}${L(T('Date'), nowStr(r.at))}${L(T('Cashier'), esc(r.staffName || ''))}${r.channel && r.channel !== 'walkin' ? L(T('Order via'), chLabel(r.channel).replace(/^\S+ /, '')) : ''}${r.customer ? L(T('Member'), esc(r.customer.memberId || r.customer.name || '')) : ''}<hr>
    ${r.items.map(l => `<div>${l.q} x ${itemName(l)}</div>${l.detail ? `<div style="padding-inline-start:10px">${itemDetail(l)}</div>` : ''}<div class="r"><span></span><span>${l.price ? money(l.price * l.q) : T('FREE')}</span></div>`).join('')}<hr>
    ${L(T('Subtotal'), money(r.subtotal))}${disc ? L(T('Discount'), '-' + money(disc)) : ''}<div class="r bigp"><span>${T('TOTAL')}</span><span>${money(r.total)}</span></div>
    ${L('', fmtL(Math.ceil((r.total * (p.rate || rate())) / roundL()) * roundL()))}${L(T('Rate'), (p.rate || rate()).toLocaleString('en-US'))}<hr>
    ${L(T('Paid by'), p.method === 'cash' ? T('Cash') : p.method === 'whish' ? 'Whish' : T('Card'))}
    ${p.method === 'cash' ? `${p.cashIn.usd ? L(T('Received USD'), money(p.cashIn.usd)) : ''}${p.cashIn.lbp ? L(T('Received LBP'), fmtL(p.cashIn.lbp)) : ''}${p.changeOut.usd ? L(T('Change USD'), money(p.changeOut.usd)) : ''}${p.changeOut.lbp ? L(T('Change LBP'), fmtL(p.changeOut.lbp)) : ''}` : p.ref ? L(T('Ref'), esc(p.ref)) : ''}
    ${r.customer && r.pointsGiven != null ? `<hr>${L(T('Points earned'), '+' + r.pointsGiven)}${L(T('Points balance'), r.customerPoints)}` : r.customer ? `<hr><div>${T('Points will be added when synced.')}</div>` : ''}
    ${r.note ? `<hr><div>${T('Note')}: ${esc(r.note)}</div>` : ''}<hr>
    <div class="c">${esc(pa.receiptFooter || 'Thank you! Order online & earn points.')}</div>${r.offline ? '<div class="c">(saved offline)</div>' : ''}<br>`);
}
function renderQRs() {
  $('#receipt').querySelectorAll('[data-qr]').forEach(el => {
    try { el.outerHTML = `<img src="${window.crunchiQR(el.dataset.qr, 132)}" width="132" height="132" alt="">`; }
    catch (e) { el.outerHTML = '<div>(open the map link on the order)</div>'; }
  });
}
function printHTML(html) { $('#receipt').innerHTML = html; renderQRs(); setTimeout(() => window.print(), 30); }
function printNow(html) { $('#receipt').innerHTML = html; renderQRs(); try { window.print(); } catch (e) {} }
const printReceipt = r => printHTML(receiptHTML(r));

/* ---------- sales list (this shift) ---------- */
$('#salesBtn').addEventListener('click', salesPanel);
async function salesPanel() {
  openModal('<h3>Sales this shift</h3><div class="empty">Loading…</div>');
  let list = [];
  try { list = (await getDocs(query(collection(db, 'orders'), where('shiftId', '==', shift.id)))).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt ? b.createdAt.toMillis() : 0) - (a.createdAt ? a.createdAt.toMillis() : 0)); }
  catch (e) { /* offline: show the queue only */ }
  const row = (o, extra) => `<div class="ln"><div><b>${esc(o.receiptNo || 'Waiting to sync')}</b> · ${money(o.total ?? r2(o.items.reduce((t, l) => t + l.price * l.q, 0)))} · ${esc((o.payment || {}).method || '')}${o.channel && o.channel !== 'walkin' ? ' · ' + chLabel(o.channel) : ''}${o.name && o.name !== 'Walk-in' ? ' · ⭐ ' + esc(o.name) : ''}
    <small>${o.createdAt ? nowStr(o.createdAt.toMillis()) : nowStr(o.at)} · ${o.items.map(l => l.q + '× ' + esc(l.name)).join(', ')}${o.status === 'cancelled' ? ` · <b style="color:var(--bad)">CANCELLED</b> (${esc((o.void || {}).reason || '')})` : ''}</small></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${extra}</div></div>`;
  $('#mbox').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h3>Sales this shift</h3><button class="btn ghost small" type="button" data-close>Close</button></div>
    ${failed.length ? `<div class="warn"><b>${failed.length} offline sale(s) could not be saved.</b> Show this to the owner.${failed.map((f, i) => `<div style="margin-top:6px">${f.sale.kind ? esc(f.sale.kind) : money(r2(f.sale.items.reduce((t, l) => t + l.price * l.q, 0)))} · ${nowStr(f.sale.at)} · ${esc(f.error)} <button class="btn ghost small" type="button" data-fretry="${i}">Retry</button></div>`).join('')}</div>` : ''}
    ${queue.length ? `<p class="sub">${queue.length} item(s) waiting for internet${queue.some(q => q.kind) ? ` (incl. ${queue.filter(q => q.kind).length} paid-out/waste)` : ''}:</p><div class="slist">${queue.filter(q => !q.kind).map(q => row(q, '')).join('')}</div>` : ''}
    <div class="slist">${list.length ? list.map(o => row(o, `<button class="btn ghost small" type="button" data-rp="${esc(o.id)}">🖨</button>${o.status === 'completed' ? `<button class="btn ghost small" type="button" data-void="${esc(o.id)}">Cancel</button>` : ''}`)).join('') : (queue.length ? '' : '<div class="empty">No sales yet.</div>')}</div>`;
  $('#mbox').onclick = async e => {
    const rp = e.target.closest('[data-rp]'), vd = e.target.closest('[data-void]'), fr = e.target.closest('[data-fretry]');
    if (rp) { const o = list.find(x => x.id === rp.dataset.rp); printReceipt({ ...o, at: o.createdAt ? o.createdAt.toMillis() : Date.now(), customer: o.uid ? { name: o.name, memberId: o.memberId } : null, customerPoints: '—' }); }
    if (vd) {
      const why = window.prompt('Why is this sale cancelled?'); if (!why || !why.trim()) return;
      try { await rpc('pos_void', { p_id: vd.dataset.void, p_reason: why.trim() }); toast('Sale cancelled'); salesPanel(); } catch (err) { toast(err.offline ? 'Cancelling needs internet.' : errMsg(err)); }
    }
    if (fr) { const f = failed.splice(+fr.dataset.fretry, 1)[0]; LS.set(K.failed, failed); queue.push(f.sale); LS.set(K.queue, queue); await flush(); salesPanel(); }
  };
}

/* ---------- shift close (cash-up) ---------- */
$('#shiftBtn').addEventListener('click', shiftPanel);
async function shiftPanel() {
  openModal('<h3>Shift</h3><div class="empty">Loading…</div>');
  if (queue.length) { await flush(); if (queue.length) { $('#mbox').innerHTML = `<h3>Shift</h3><div class="warn">${queue.length} sale(s) are waiting for internet. Connect to close the shift.</div><button class="btn ghost" type="button" data-close>OK</button>`; return; } }
  let s;
  try { s = await rpc('pos_shift_summary', { p_id: shift.id }); } catch (e) { $('#mbox').innerHTML = `<h3>Shift</h3><div class="warn">${e.offline ? 'You need internet to see the shift totals.' : esc(errMsg(e))}</div><button class="btn ghost" type="button" data-close>OK</button>`; return; }
  const m = s.summary, by = m.byMethod || {};
  $('#mbox').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h3>Shift · ${esc(s.staffName)}</h3><button class="btn ghost small" type="button" data-close>Close</button></div>
    <p class="sub">Opened ${nowStr(s.openedAt && (s.openedAt._ts || (s.openedAt.toMillis && s.openedAt.toMillis())))}</p>
    <div class="sum"><span>Sales</span><b>${m.sales}</b><span>Gross</span><b>${money(m.gross)}</b><span>Discounts</span><b>−${money(m.discounts)}</b><span>Net sales</span><b>${money(m.net)}</b>${m.online && m.online.count ? `<span>· incl. app & delivery orders</span><b>${money(m.online.total)} (${m.online.count})</b>` : ''}
    ${['cash', 'whish', 'card'].map(k => `<span>· ${k[0].toUpperCase() + k.slice(1)}</span><b>${money((by[k] || {}).total || 0)} (${(by[k] || {}).count || 0})</b>`).join('')}
    <span>Cancelled</span><b>${m.voids} · ${money(m.voidTotal)}</b>${m.paidOut && m.paidOut.count ? `<span>Paid out of drawer (${m.paidOut.count})</span><b>${m.paidOut.usd ? money(m.paidOut.usd) : ''}${m.paidOut.usd && m.paidOut.lbp ? ' + ' : ''}${m.paidOut.lbp ? fmtL(m.paidOut.lbp) : ''}</b>` : ''}</div>
    <div class="due"><span>Cash expected in drawer</span><span><b>${money(m.expected.usd)}</b> + <b>${fmtL(m.expected.lbp)}</b></span></div>
    <div class="two"><div><label for="kUsd">Counted USD</label><input id="kUsd" type="number" min="0" step="1" inputmode="decimal"></div><div><label for="kLbp">Counted LBP</label><input id="kLbp" type="number" min="0" step="1000" inputmode="numeric"></div></div>
    <label for="kNote">Note (optional)</label><input id="kNote" maxlength="300">
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn" type="button" id="kClose" style="flex:1">Close shift & print report</button><button class="btn ghost" type="button" id="kPrint">🖨 Print X report</button></div>`;
  $('#kPrint').onclick = () => printHTML(shiftReportHTML({ ...s, summary: m }, false));
  $('#kClose').onclick = async () => {
    if ($('#kUsd').value === '' || $('#kLbp').value === '') return toast('Count the drawer: enter USD and LBP (0 if none)');
    if (!window.confirm('Close this shift? You will need to open a new one to sell.')) return;
    try {
      const done = await rpc('pos_close_shift', { p_id: shift.id, p_counted: { usd: Number($('#kUsd').value) || 0, lbp: Number($('#kLbp').value) || 0 }, p_note: $('#kNote').value.trim() });
      printHTML(shiftReportHTML(done, true));
      const dU = done.diff.usd, dL = done.diff.lbp;
      openModal(`<h3>Shift closed</h3><div class="sum"><span>Difference USD</span><b style="color:${Math.abs(dU) < 0.01 ? 'inherit' : 'var(--bad)'}">${dU > 0 ? '+' : ''}${money(dU)}</b><span>Difference LBP</span><b style="color:${dL === 0 ? 'inherit' : 'var(--bad)'}">${dL > 0 ? '+' : ''}${fmtL(dL)}</b></div><button class="btn" type="button" data-close>OK</button>`);
      shift = null; me.shift = null; LS.set(K.me, { uid: user.uid, me }); route();
    } catch (e) { toast(e.offline ? 'You need internet to close the shift.' : errMsg(e)); }
  };
}
function shiftReportHTML(s, final) {
  const m = s.summary, by = m.byMethod || {}, L = (a, b) => `<div class="r"><span>${a}</span><span>${b}</span></div>`, ts = v => v && (v._ts || (v.toMillis && v.toMillis()));
  return `<div class="c"><h1>${esc(site.shopName || 'Crunchi')}</h1><div>${final ? 'Z REPORT · SHIFT CLOSED' : 'X REPORT · SHIFT OPEN'}</div></div><hr>
    ${L('Cashier', esc(s.staffName))}${L('Opened', nowStr(ts(s.openedAt)))}${final ? L('Closed', nowStr(ts(s.closedAt))) : L('Printed', nowStr())}<hr>
    ${L('Sales', m.sales)}${L('Gross', money(m.gross))}${L('Discounts', '-' + money(m.discounts))}<div class="r bigp"><span>NET</span><span>${money(m.net)}</span></div>${m.online && m.online.count ? L('incl. online', `${money(m.online.total)} (${m.online.count})`) : ''}
    ${['cash', 'whish', 'card'].map(k => L(k.toUpperCase(), `${money((by[k] || {}).total || 0)} (${(by[k] || {}).count || 0})`)).join('')}${L('Cancelled', `${m.voids} / ${money(m.voidTotal)}`)}<hr>
    ${L('Opening USD', money((s.opening || {}).usd || 0))}${L('Opening LBP', fmtL((s.opening || {}).lbp || 0))}${L('Cash in USD', money(m.cashIn.usd))}${L('Cash in LBP', fmtL(m.cashIn.lbp))}
    ${L('Change out USD', money(m.changeOut.usd))}${L('Change out LBP', fmtL(m.changeOut.lbp))}${m.paidOut && m.paidOut.count ? L('Paid out USD', money(m.paidOut.usd)) + L('Paid out LBP', fmtL(m.paidOut.lbp)) : ''}<hr>${L('Expected USD', money(m.expected.usd))}${L('Expected LBP', fmtL(m.expected.lbp))}
    ${final ? `${L('Counted USD', money(s.counted.usd))}${L('Counted LBP', fmtL(s.counted.lbp))}<div class="r bigp"><span>Diff USD</span><span>${money(s.diff.usd)}</span></div><div class="r bigp"><span>Diff LBP</span><span>${fmtL(s.diff.lbp)}</span></div>${s.note ? `<div>Note: ${esc(s.note)}</div>` : ''}` : ''}<br>`;
}

/* ---------- more menu ---------- */
$('#moreBtn').addEventListener('click', () => {
  openModal(`<h3>Counter</h3>
    <label class="check" style="display:flex;gap:10px;align-items:center;margin:8px 0"><input type="checkbox" id="pAuto" ${prefs.autoPrint ? 'checked' : ''}> Print receipt automatically after each sale</label>
    <p class="sub">Exchange rate: ${rate().toLocaleString('en-US')} LBP per $1 · LBP rounded to ${roundL().toLocaleString('en-US')}. The owner changes these in Admin → Settings → Counter.</p>
    <div class="acts" style="margin:10px 0">${shift ? '<button class="btn ghost" type="button" id="pPaid">💸 Paid out from drawer</button><button class="btn ghost" type="button" id="pSold">🚫 Mark items sold out</button><button class="btn ghost" type="button" id="pWaste">🗑 Log waste</button>' : ''}
    ${lastReceipt ? '<button class="btn ghost" type="button" id="pLast">🖨 Reprint last receipt</button>' : ''}<button class="btn ghost" type="button" id="pDrv">🛵 Drivers</button></div>
    ${DEMO ? '<p class="sub">Demo mode: sales are stored on this device only.</p>' : ''}
    <div class="pushbox" id="pPush" style="margin:10px 0"></div>
    <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">${user ? '<button class="btn ghost" type="button" data-logout>Log out</button>' : ''}<a class="btn ghost" href="admin.html">Admin</a><button class="btn" type="button" data-close>Done</button></div>`);
  $('#pAuto').onchange = () => { prefs.autoPrint = $('#pAuto').checked; LS.set(K.prefs, prefs); };
  if ($('#pLast')) $('#pLast').onclick = () => printReceipt(lastReceipt);
  $('#pDrv').onclick = driversPanel;
  if ($('#pSold')) $('#pSold').onclick = () => { closeModal(); soldMode = true; renderReg(); };
  const drawPush = async () => { const box = $('#pPush'); if (!box) return; box.innerHTML = await pushBoxHTML();
    if ($('#pPushOn')) $('#pPushOn').onclick = async () => { try { await turnOnPush(savePushSub); toast('Order alerts on 🔔'); } catch (e) { toast(e.message === 'denied' ? 'Notifications were not allowed.' : errMsg(e)); } drawPush(); };
    if ($('#pPushOff')) $('#pPushOff').onclick = async () => { await turnOffPush(removePushSub); drawPush(); }; };
  drawPush();
  if ($('#pPaid')) $('#pPaid').onclick = paidOutModal;
  if ($('#pWaste')) $('#pWaste').onclick = wasteModal;
});
$('#soldDone').addEventListener('click', () => { soldMode = false; renderReg(); });
const EXP_CATS = ['Delivery', 'Supplies', 'Ingredients (small buy)', 'Packaging', 'Maintenance', 'Staff', 'Other'];
function paidOutModal() {
  openModal(`<h3>💸 Paid out from drawer</h3><p class="sub">Cash taken out of the drawer for the business. It's subtracted from the cash expected at closing.</p>
    <div class="two"><div><label for="poAmt">Amount</label><input id="poAmt" type="number" min="0" step="any" inputmode="decimal" autofocus></div>
    <div><label for="poCur">Currency</label><select id="poCur"><option>LBP</option><option>USD</option></select></div></div>
    <label for="poCat">Category</label><select id="poCat">${EXP_CATS.map(c => `<option>${c}</option>`).join('')}</select>
    <label for="poNote">What was it for?</label><input id="poNote" maxlength="200" placeholder="e.g. Paid delivery driver">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="poOk" style="flex:1">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('#poOk').onclick = async () => {
    const args = { p_amount: Number($('#poAmt').value), p_currency: $('#poCur').value, p_category: $('#poCat').value, p_note: $('#poNote').value.trim(), p_client_id: uuid(), p_at: Date.now() };
    if (!(args.p_amount > 0)) return toast('Enter the amount'); if (!args.p_note) return toast('Write what the money was for');
    try { await rpc('pos_paid_out', args); closeModal(); toast('Paid out saved'); }
    catch (e) { if (!e.offline) return toast(errMsg(e)); markOnline(false); queue.push({ kind: 'paidout', args, at: Date.now() }); LS.set(K.queue, queue); renderNet(); closeModal(); toast('Saved offline · will sync when back online'); }
  };
}
async function wasteModal() {
  let list = [];
  try { list = await rpc('stock_list_for_staff'); LS.set(K.ings, list); } catch (e) { if (!e.offline) return toast(errMsg(e)); list = LS.get(K.ings, []); if (!list.length) return toast('Needs internet the first time.'); }
  if (!list.length) return toast('No ingredients set up yet (Admin → Stock).');
  openModal(`<h3>🗑 Log waste</h3><label for="wIng">Ingredient</label><select id="wIng">${list.map(i => `<option value="${esc(i.id)}" data-u="${esc(i.unit)}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select>
    <label for="wQty">How much was thrown away</label><input id="wQty" type="number" min="0" step="any" inputmode="decimal" autofocus>
    <label for="wWhy">Why?</label><input id="wWhy" maxlength="200" placeholder="Expired, dropped, burnt…">
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn" type="button" id="wOk" style="flex:1">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('#wOk').onclick = async () => { const q = Number($('#wQty').value); if (!(q > 0)) return toast('Enter the quantity');
    const args = { p_ing: $('#wIng').value, p_delta: -q, p_type: 'waste', p_note: $('#wWhy').value.trim(), p_client_id: uuid() }; if (!args.p_note) return toast('Write why');
    try { await rpc('stock_adjust', args); closeModal(); toast('Waste saved'); }
    catch (e) { if (!e.offline) return toast(errMsg(e)); markOnline(false); queue.push({ kind: 'waste', args, at: Date.now() }); LS.set(K.queue, queue); renderNet(); closeModal(); toast('Saved offline · will sync when back online'); } };
}

try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
renderNet();
