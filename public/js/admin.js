import { auth, db, fs, onAuthStateChanged, signOut, $, money, esc, toast, errMsg, login, adminSetPassword, isAdmin, shortId, ago, stars, normPhone, uploadPhoto, parseLines, toLines, parseSizes, toSizes, parseList, DEFAULT_SITE, DEFAULT_BUILDER, DEFAULT_ITEMS, DEFAULT_OFFERS, applyColors, STATUS, todayMMDD } from './fb.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, getDocs, getDoc, setDoc, addDoc, updateDoc, deleteDoc, runTransaction, increment, serverTimestamp, Timestamp, getCountFromServer, writeBatch } = fs;
let me = null, posts = [], pendingPosts = [];

const TABS = [['dash', 'Dashboard'], ['orders', 'Orders'], ['menu', 'Menu'], ['offers', 'Offers'], ['community', 'Community'], ['customers', 'Customers'], ['settings', 'Settings']];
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
function render() { ({ dash, orders: renderOrders, menu, offers: renderOffers, community, customers: renderCustomers, settings })[tab](); }
const V = html => { $('#view').innerHTML = html; };

/* ---------- sheet ---------- */
const openSheet = html => { $('#sheetBox').innerHTML = html; $('#sheet').classList.add('on'); };
const closeSheet = () => { $('#sheet').classList.remove('on'); stopScan(); render(); };
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#sheet').classList.contains('on')) closeSheet(); });
const head = t => `<div class="row" style="align-items:center;margin-bottom:8px"><h3 class="big" style="font-size:24px">${esc(t)}</h3><button class="btn ghost small" type="button" data-close aria-label="Close">✕</button></div>`;
const val = id => $('#' + id).value.trim();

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
function renderOrders() {
  const card = o => `<div class="order ${o.status}"><div class="row"><b>#${shortId(o.id)} · ${esc(o.name)} · ${esc(o.memberId)}</b><span class="pill ${esc(o.status)}">${esc(STATUS[o.status])}</span></div>
  <div class="flav">${o.createdAt ? o.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} · ${esc(o.mode)}${o.address ? ' · ' + esc(o.address) : ''} · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}">${esc(o.phone)}</a> · <a style="color:var(--gold)" href="https://wa.me/${esc(String(o.phone).replace(/\D/g, ''))}?text=${encodeURIComponent(`Hi ${o.name}, your Crunchi order #${shortId(o.id)} is ready!`)}">Send "ready" on WhatsApp</a></div>
  <ul>${o.items.map(x => `<li>${x.q}× ${esc(x.name)}${x.detail ? ` <span class="flav">(${esc(x.detail)})</span>` : ''} — ${money(x.price * x.q)}</li>`).join('')}</ul>
  ${o.notes ? `<div><b>Notes:</b> ${esc(o.notes)}</div>` : ''}<div class="row"><b>Total</b><b class="p">${money(o.total)}</b></div>
  <div class="acts">${o.status === 'new' ? `<button class="btn small" data-st="preparing" data-id="${o.id}">Start preparing</button>` : ''}${o.status !== 'ready' ? `<button class="btn small" data-st="ready" data-id="${o.id}">Ready</button>` : ''}<button class="btn small" data-done="${o.id}">Complete + points</button><button class="btn danger small" data-st="cancelled" data-id="${o.id}">Cancel</button></div></div>`;
  V(`<h2>Live orders</h2><p class="sub">New orders appear here with a sound. Keep this page open during opening hours.</p><div class="grid">${live.length ? live.map(card).join('') : '<div class="empty">No open orders.</div>'}</div>`);
}
$('#view').addEventListener('click', async e => {
  const st = e.target.closest('[data-st]'); const dn = e.target.closest('[data-done]');
  if (st) { if (st.dataset.st === 'cancelled' && !confirmTwice(st)) return; await updateDoc(doc(db, 'orders', st.dataset.id), { status: st.dataset.st }); toast(STATUS[st.dataset.st]); }
  if (dn) {
    try {
      const pts = await runTransaction(db, async t => {
        const oRef = doc(db, 'orders', dn.dataset.done); const o = (await t.get(oRef)).data();
        if (o.pointsAwarded) { t.update(oRef, { status: 'completed' }); return 0; }
        const p = Math.floor((o.total || 0) * (Number(site.pointsPerDollar) || 0));
        t.update(oRef, { status: 'completed', pointsAwarded: true, pointsGiven: p });
        if (p) t.update(doc(db, 'customers', o.uid), { points: increment(p) });
        return p;
      });
      toast(`Completed · +${pts} points`);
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
  <div><h3>Sections</h3><p class="note">One per line: <code>id | Title | Subtitle</code>. The order here is the order on the app.</p>
  <textarea id="secs" rows="6">${esc(secs.map(s => `${s.id} | ${s.title} | ${s.subtitle || ''}`).join('\n'))}</textarea><button class="btn small" id="saveSecs" type="button" style="margin-top:8px">Save sections</button>
  <h3 style="margin-top:28px">Build-your-own</h3>
  <label class="check"><input type="checkbox" id="bOn" ${builder.enabled !== false ? 'checked' : ''}> Show the builder</label>
  <label for="bTitle">Title</label><input id="bTitle" value="${esc(builder.title || 'Build your sweet')}">
  <label for="bBases">Bases (<code>Name = price</code>)</label><textarea id="bBases" rows="4">${esc(toLines(builder.bases))}</textarea>
  <label for="bTiers">Flavor levels (<code>Level | extra price | flavor, flavor</code>)</label><textarea id="bTiers" rows="4">${esc((builder.tiers || []).map(t => `${t.name} | ${t.fee} | ${t.flavors.join(', ')}`).join('\n'))}</textarea>
  <label for="bTops">Toppings (<code>Name = price</code>)</label><textarea id="bTops" rows="5">${esc(toLines(builder.toppings))}</textarea>
  <button class="btn small" id="saveBuilder" type="button" style="margin-top:8px">Save builder</button></div></div>`);
  $('#newItem').onclick = () => itemForm({ section: secs[0]?.id || '', active: true, sort: items.length, sizes: [], flavors: [] });
  $('#saveSecs').onclick = async () => { const sections = val('secs').split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([id, title, subtitle]) => ({ id: id.replace(/[^\w-]/g, ''), title: title || id, subtitle: subtitle || '' })); await setDoc(doc(db, 'settings', 'site'), { sections }, { merge: true }); toast('Sections saved'); };
  $('#saveBuilder').onclick = async () => { await setDoc(doc(db, 'settings', 'builder'), { enabled: $('#bOn').checked, title: val('bTitle'), bases: parseLines(val('bBases')), toppings: parseLines(val('bTops')), tiers: val('bTiers').split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([name, fee, fl]) => ({ name, fee: Number(fee) || 0, flavors: parseList(fl) })) }); toast('Builder saved'); };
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
  <label for="fName">Name</label><input id="fName" value="${esc(it.name || '')}">
  <label for="fSec">Section</label><select id="fSec">${secs.map(s => `<option value="${esc(s.id)}"${s.id === it.section ? ' selected' : ''}>${esc(s.title)}</option>`).join('')}</select>
  <label for="fPrice">Price ($)</label><input id="fPrice" type="number" step="0.01" min="0" value="${it.price ?? ''}">
  <label for="fSizes">Sizes (optional, <code>S:4, M:4.5</code>; replaces price)</label><input id="fSizes" value="${esc(toSizes(it.sizes))}">
  <label for="fFlav">Flavors (optional, comma separated)</label><input id="fFlav" value="${esc((it.flavors || []).join(', '))}">
  <label for="fDesc">Description</label><textarea id="fDesc" rows="2">${esc(it.desc || '')}</textarea>
  ${photoField(it.photo)}
  <label for="fSort">Position (lower shows first)</label><input id="fSort" type="number" value="${it.sort ?? 0}">
  <label class="check"><input type="checkbox" id="fActive" ${it.active ? 'checked' : ''}> Visible on the app</label>
  <div class="acts" style="margin-top:12px"><button class="btn" type="button" id="fSave">Save</button>${it.id ? '<button class="btn danger" type="button" id="fDel">Delete</button>' : ''}</div>`);
  wirePhoto();
  $('#fSave').onclick = async () => {
    const data = { name: val('fName'), section: $('#fSec').value, price: Number(val('fPrice')) || 0, sizes: parseSizes(val('fSizes')), flavors: parseList(val('fFlav')), desc: val('fDesc'), photo: $('#fPhotoUrl').value, sort: Number(val('fSort')) || 0, active: $('#fActive').checked };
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
  <label for="oTitle">Title</label><input id="oTitle" value="${esc(o.title || '')}">
  <label for="oDesc">What's included</label><input id="oDesc" value="${esc(o.desc || '')}">
  <label for="oPrice">Price ($)</label><input id="oPrice" type="number" step="0.01" min="0" value="${o.price ?? ''}">
  <div class="two" style="margin:0;gap:12px"><div><label for="oStart">Starts</label><input id="oStart" type="date" value="${esc(o.start || '')}"></div><div><label for="oEnd">Ends</label><input id="oEnd" type="date" value="${esc(o.end || '')}"></div></div>
  ${photoField(o.photo)}
  <label for="oSort">Position</label><input id="oSort" type="number" value="${o.sort ?? 0}">
  <label class="check"><input type="checkbox" id="oActive" ${o.active ? 'checked' : ''}> Active</label>
  <div class="acts" style="margin-top:12px"><button class="btn" type="button" id="oSave">Save</button>${o.id ? '<button class="btn danger" type="button" id="oDel">Delete</button>' : ''}</div>`);
  wirePhoto();
  $('#oSave').onclick = async () => { const data = { title: val('oTitle'), desc: val('oDesc'), price: Number(val('oPrice')) || 0, start: $('#oStart').value, end: $('#oEnd').value, photo: $('#fPhotoUrl').value, sort: Number(val('oSort')) || 0, active: $('#oActive').checked }; if (!data.title) return toast('Title is required'); if (o.id) await setDoc(doc(db, 'offers', o.id), data); else await addDoc(collection(db, 'offers'), data); toast('Saved'); closeSheet(); };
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
  <div class="scroll" style="margin-top:12px"><table><thead><tr><th>Member</th><th>Name</th><th>Phone</th><th>Birthday</th><th class="num">Points</th></tr></thead><tbody>
  ${list.map(c => `<tr data-c="${esc(c.uid)}" style="cursor:pointer"><td><b>${esc(c.memberId)}</b></td><td>${esc(c.name || '—')}</td><td>${esc(c.phone)}</td><td>${esc(c.birthday || '—')}</td><td class="num">${c.points || 0}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">No match.</td></tr>'}</tbody></table></div>`);
  $('#cSearch').oninput = e => { search = e.target.value; const pos = e.target.selectionStart; renderCustomers().then(() => { const s = $('#cSearch'); s.focus(); s.setSelectionRange(pos, pos); }); };
  $('#reload').onclick = async () => { custLoaded = false; renderCustomers(); };
  $('#scan').onclick = scanCard;
  $('#csv').onclick = () => { const rows = [['memberId', 'name', 'phone', 'birthday', 'points'], ...customers.map(c => [c.memberId, c.name, c.phone, c.birthday, c.points || 0])]; const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'crunchi-customers.csv'; a.click(); };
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
  <div class="member" style="grid-template-columns:minmax(0,1fr)"><div><div class="id">${esc(c.memberId)}</div><div>${esc(c.phone)} · birthday ${esc(c.birthday || 'not set')}</div><div style="font-weight:800;font-size:22px;margin-top:6px">${c.points || 0} points</div><div style="font-size:14px">Spent ${money(spent)} in last ${os.length} orders</div></div></div>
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
  V(`<h2>Settings</h2><div class="two"><div>
  <label class="check"><input type="checkbox" id="sOpen" ${s.open !== false ? 'checked' : ''}> Open for orders now</label>
  <label for="sAnn">Announcement bar (leave empty to hide)</label><input id="sAnn" value="${esc(s.announcement)}" placeholder="New: Dubai chocolate crepe!">
  <label for="sName">Shop name</label><input id="sName" value="${esc(s.shopName)}">
  <label for="sTag">Tagline</label><input id="sTag" value="${esc(s.tagline)}">
  <label for="sHours">Hours</label><input id="sHours" value="${esc(s.hours)}">
  <label for="sAddr">Address</label><input id="sAddr" value="${esc(s.address)}">
  <label for="sWa">WhatsApp number</label><input id="sWa" value="${esc(s.whatsapp)}">
  <label for="sIg">Instagram (without @)</label><input id="sIg" value="${esc(s.instagram)}">
  <div class="two" style="margin:0;gap:12px"><div><label for="sBg">Background colour</label><input id="sBg" type="color" value="${esc(s.colors?.bg || '#0E3B2C')}"></div><div><label for="sAcc">Accent colour</label><input id="sAcc" type="color" value="${esc(s.colors?.accent || '#F2C230')}"></div></div>
  <label class="check"><input type="checkbox" id="sWaOrders" ${s.sendOrdersToWhatsApp !== false ? 'checked' : ''}> After ordering, ask customers to send the order to our WhatsApp</label>
  <h3 style="margin-top:20px">Community</h3>
  <label class="check"><input type="checkbox" id="sCom" ${s.communityEnabled !== false ? 'checked' : ''}> Show the community wall</label>
  <label class="check"><input type="checkbox" id="sApprove" ${s.communityApproval !== false ? 'checked' : ''}> Customer posts need my approval before they show</label>
  <label for="sCt">Title</label><input id="sCt" value="${esc(s.communityTitle || '')}">
  <label for="sCi">Intro</label><textarea id="sCi" rows="2">${esc(s.communityIntro || '')}</textarea>
  <label for="sTerms">Terms shown at registration</label><textarea id="sTerms" rows="4">${esc(s.terms || '')}</textarea>
  </div><div>
  <h3>Loyalty</h3><label for="sRate">Points per $1 spent</label><input id="sRate" type="number" min="0" step="0.5" value="${s.pointsPerDollar}">
  <label for="sRw">Rewards (<code>Reward = points</code>)</label><textarea id="sRw" rows="4">${esc((s.rewards || []).map(r => `${r.label} = ${r.points}`).join('\n'))}</textarea>
  <h3 style="margin-top:20px">Birthday offer</h3><label for="sBt">Title</label><input id="sBt" value="${esc(s.birthdayOffer?.title || '')}"><label for="sBd">Details</label><textarea id="sBd" rows="2">${esc(s.birthdayOffer?.desc || '')}</textarea>
  <button class="btn" id="sSave" type="button" style="margin-top:16px">Save settings</button>
  <h3 style="margin-top:32px">Admins</h3><p class="note">People who can open this panel. They must register in the app first.</p><div id="admins"></div>
  <div class="acts"><input id="aPhone" type="tel" placeholder="Their phone number" style="flex:1"><button class="btn small" id="aAdd" type="button">Add admin</button></div>
  <h3 style="margin-top:32px">Starter content</h3><p class="note">Fills an empty app with the Crunchi menu, builder and combos. Existing items stay.</p><button class="btn ghost small" id="seed" type="button">Load default menu</button>
  </div></div>`);
  $('#sSave').onclick = async () => {
    await setDoc(doc(db, 'settings', 'site'), { open: $('#sOpen').checked, announcement: val('sAnn'), shopName: val('sName'), tagline: val('sTag'), hours: val('sHours'), address: val('sAddr'), whatsapp: val('sWa'), instagram: val('sIg').replace('@', ''), colors: { bg: $('#sBg').value, accent: $('#sAcc').value }, pointsPerDollar: Number(val('sRate')) || 0, rewards: parseLines(val('sRw')).map(x => ({ label: x.name, points: x.price })), birthdayOffer: { title: val('sBt'), desc: val('sBd') }, sendOrdersToWhatsApp: $('#sWaOrders').checked, communityEnabled: $('#sCom').checked, communityApproval: $('#sApprove').checked, communityTitle: val('sCt'), communityIntro: val('sCi'), terms: val('sTerms') }, { merge: true });
    toast('Settings saved');
  };
  const loadAdmins = async () => { const list = (await getDocs(collection(db, 'admins'))).docs.map(d => ({ uid: d.id, ...d.data() })); $('#admins').innerHTML = list.map(a => `<div class="line"><div class="t"><b>${esc(a.name || '')}</b><small>${esc(a.phone || a.uid)}</small></div>${a.uid === auth.currentUser.uid ? '<span class="pill">You</span>' : `<button class="btn danger small" type="button" data-rmadmin="${esc(a.uid)}">Remove</button>`}</div>`).join(''); document.querySelectorAll('[data-rmadmin]').forEach(b => b.onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'admins', b.dataset.rmadmin)); toast('Admin removed'); loadAdmins(); }); };
  loadAdmins();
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
function community() {
  const list = comFilter === 'pending' ? pendingPosts : posts.filter(p => p.status === comFilter);
  const card = p => `<div class="order${p.status === 'pending' ? ' new' : ''}"><div class="row"><b>${esc(p.name)}${p.official ? ' <span class="pill new">Crunchi</span>' : ` · ${esc(p.memberId)}`}</b><span class="flav">${p.createdAt ? ago(p.createdAt.toDate()) : ''}</span></div>
  ${stars(p.rating)}${p.text ? `<div style="white-space:pre-line">${esc(p.text)}</div>` : ''}${p.photo ? `<img src="${esc(p.photo)}" alt="" style="width:100%;border-radius:12px">` : ''}
  <div class="flav">♥ ${(p.likes || []).length} · ${p.commentCount || 0} comments${p.pinned ? ' · pinned' : ''}${p.offerId ? ' · linked to an offer' : ''}</div>
  <div class="acts">${p.status !== 'published' ? `<button class="btn small" data-pst="published" data-pid="${p.id}">Approve</button>` : `<button class="btn ghost small" data-pin="${p.id}">${p.pinned ? 'Unpin' : 'Pin to top'}</button>`}
  ${p.status !== 'hidden' ? `<button class="btn ghost small" data-pst="hidden" data-pid="${p.id}">Hide</button>` : ''}<button class="btn ghost small" data-pcm="${p.id}">Comments</button><button class="btn danger small" data-pdel="${p.id}">Delete</button></div></div>`;
  V(`<h2>Community</h2><p class="sub">Approve customer posts, reply as Crunchi, and post your own news and offers.</p>
  <div class="two"><div><div class="chips" style="margin:8px 0 14px">${[['pending', `Waiting (${pendingPosts.length})`], ['published', 'Published'], ['hidden', 'Hidden']].map(([k, l]) => `<button type="button" class="chip" data-cf="${k}" aria-pressed="${comFilter === k}">${l}</button>`).join('')}</div>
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
    await addDoc(collection(db, 'posts'), { uid: auth.currentUser.uid, name: site.shopName || 'Crunchi', memberId: '', official: true, pinned: $('#oPin').checked, status: 'published', text, photo, rating: 0, likes: [], commentCount: 0, offerId: $('#oOffer').value, createdAt: serverTimestamp() });
    toast('Published');
  };
  document.querySelectorAll('[data-pst]').forEach(b => b.onclick = async () => { await updateDoc(doc(db, 'posts', b.dataset.pid), { status: b.dataset.pst }); toast(b.dataset.pst === 'published' ? 'Approved' : 'Hidden'); });
  document.querySelectorAll('[data-pin]').forEach(b => b.onclick = async () => { const p = posts.find(x => x.id === b.dataset.pin); await updateDoc(doc(db, 'posts', p.id), { pinned: !p.pinned }); });
  document.querySelectorAll('[data-pdel]').forEach(b => b.onclick = async e => { if (!confirmTwice(e.target)) return; await deleteDoc(doc(db, 'posts', b.dataset.pdel)); toast('Deleted'); });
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
