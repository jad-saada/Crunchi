import { auth, db, fs, onAuthStateChanged, signOut, $, money, esc, toast, errMsg, sendCode, verifyCode, todayMMDD, offerLive, applyColors, STATUS } from './fb.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, addDoc, updateDoc, serverTimestamp } = fs;

let site = {}, builder = null, items = [], offers = [];
let user = null, me = null, unsubMe = null, unsubHist = null;
let cart = []; let mode = 'Pickup'; let pendingOrder = false; let loginPhone = '';
try { cart = JSON.parse(localStorage.getItem('crunchiCart') || '[]'); } catch (e) { cart = []; }
const save = () => { try { localStorage.setItem('crunchiCart', JSON.stringify(cart)); } catch (e) {} };

/* ---------- live content ---------- */
onSnapshot(doc(db, 'settings', 'site'), s => { site = s.data() || {}; applyColors(site.colors); renderShell(); renderSections(); renderAccount(); });
onSnapshot(doc(db, 'settings', 'builder'), s => { builder = s.data() || null; renderBuilder(); });
onSnapshot(query(collection(db, 'items'), orderBy('sort')), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active); renderSections(); });
onSnapshot(query(collection(db, 'offers'), orderBy('sort')), s => { offers = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(offerLive); renderOffers(); });

function renderShell() {
  document.title = (site.shopName || 'Crunchi') + ' — Order';
  $('#logo').textContent = site.shopName || 'Crunchi';
  const ban = [];
  if (site.open === false) ban.push('<div class="banner closed">We\'re closed right now. You can browse the menu; ordering opens during opening hours.</div>');
  if (site.announcement) ban.push(`<div class="banner">${esc(site.announcement)}</div>`);
  $('#topBanner').innerHTML = ban.join('');
  const secs = site.sections || [];
  $('#navLinks').innerHTML = [offers.length ? '<a href="#offers">Offers</a>' : '', builder && builder.enabled !== false ? '<a href="#build">Build your own</a>' : '', ...secs.map(s => `<a href="#sec-${esc(s.id)}">${esc(s.title)}</a>`)].join('');
  $('#foot').innerHTML = `<div><span class="logo">${esc(site.shopName || 'Crunchi')}</span><div style="font-size:14px;margin-top:6px">${esc(site.tagline || '')}</div></div>
  <div>Open daily ${esc(site.hours || '')}<br>${esc(site.address || '')}</div>
  <div>WhatsApp / call: ${esc(site.whatsapp || '')}${site.instagram ? `<br><a style="color:var(--gold)" href="https://instagram.com/${esc(site.instagram)}">@${esc(site.instagram)}</a>` : ''}</div>`;
  $('#placeBtn').disabled = site.open === false;
}

/* ---------- builder ---------- */
const b = { base: 0, flavor: '', fee: 0, tops: new Set() };
function renderBuilder() {
  const on = builder && builder.enabled !== false && (builder.bases || []).length;
  $('#build').hidden = !on; renderShell(); if (!on) return;
  $('#bTitle').textContent = builder.title || 'Build your sweet';
  if (b.base >= builder.bases.length) b.base = 0;
  const allFl = (builder.tiers || []).flatMap(t => t.flavors);
  if (!allFl.includes(b.flavor)) { b.flavor = allFl[0] || ''; b.fee = (builder.tiers || [])[0]?.fee || 0; }
  $('#bases').innerHTML = builder.bases.map((x, i) => `<button type="button" class="chip" data-base="${i}" aria-pressed="${b.base === i}">${esc(x.name)} <small>${money(x.price)}</small></button>`).join('');
  $('#flavors').innerHTML = (builder.tiers || []).map(t => `<div class="tier">${esc(t.name)} · ${t.fee ? '+' + money(t.fee) : 'included'}</div><div class="chips">${t.flavors.map(f => `<button type="button" class="chip" data-flavor="${esc(f)}" data-fee="${t.fee}" aria-pressed="${b.flavor === f}">${esc(f)}</button>`).join('')}</div>`).join('');
  $('#tops').innerHTML = (builder.toppings || []).map((x, i) => `<button type="button" class="chip" data-top="${i}" aria-pressed="${b.tops.has(i)}">${esc(x.name)} <small>+${money(x.price)}</small></button>`).join('');
  const base = builder.bases[b.base]; const tops = [...b.tops].map(i => builder.toppings[i]).filter(Boolean);
  const total = base.price + b.fee + tops.reduce((s, x) => s + x.price, 0);
  $('#bPrice').textContent = money(total);
  $('#bList').innerHTML = [[base.name, base.price], [b.flavor, b.fee], ...tops.map(t => [t.name, t.price])].map(x => `<li><span>${esc(x[0])}</span><span>${x[1] ? money(x[1]) : 'incl.'}</span></li>`).join('');
  return { name: `${base.name} · ${b.flavor}`, detail: tops.map(x => x.name).join(', '), price: total };
}
$('#bases').addEventListener('click', e => { const c = e.target.closest('[data-base]'); if (c) { b.base = +c.dataset.base; renderBuilder(); } });
$('#flavors').addEventListener('click', e => { const c = e.target.closest('[data-flavor]'); if (c) { b.flavor = c.dataset.flavor; b.fee = +c.dataset.fee; renderBuilder(); } });
$('#tops').addEventListener('click', e => { const c = e.target.closest('[data-top]'); if (c) { const i = +c.dataset.top; b.tops.has(i) ? b.tops.delete(i) : b.tops.add(i); renderBuilder(); } });
$('#bAdd').addEventListener('click', () => { const r = renderBuilder(); if (r) add(r.name, r.detail, r.price); });

/* ---------- offers + sections ---------- */
const photo = x => x.photo ? `<img src="${esc(x.photo)}" alt="${esc(x.name || x.title)}" loading="lazy">` : '';
function renderOffers() {
  $('#offers').hidden = !offers.length; renderShell();
  $('#offerGrid').innerHTML = offers.map(o => `<div class="card combo">${photo(o)}<div class="row"><b>${esc(o.title)}</b><span class="p">${money(o.price)}</span></div>${o.desc ? `<div class="flav">${esc(o.desc)}</div>` : ''}<button type="button" class="btn" data-offer="${esc(o.id)}">Add</button></div>`).join('');
}
$('#offerGrid').addEventListener('click', e => { const c = e.target.closest('[data-offer]'); if (!c) return; const o = offers.find(x => x.id === c.dataset.offer); if (o) add(o.title, 'Offer', o.price); });

const sel = {}; // item id -> {size, flav}
function renderSections() {
  const secs = site.sections || [];
  if (!secs.length) { $('#sections').innerHTML = '<div class="band"><div class="wrap empty">The menu is being prepared. Check back soon.</div></div>'; return; }
  $('#sections').innerHTML = secs.map((s, k) => {
    const list = items.filter(i => i.section === s.id); if (!list.length) return '';
    return `<section class="band ${k % 2 ? '' : 'alt'}" id="sec-${esc(s.id)}"><div class="wrap"><h2>${esc(s.title)}</h2>${s.subtitle ? `<p class="sub">${esc(s.subtitle)}</p>` : ''}<div class="grid">${list.map(itemCard).join('')}</div></div></section>`;
  }).join('');
  renderShell();
}
function itemCard(x) {
  const s = sel[x.id] || (sel[x.id] = { size: x.sizes?.length > 2 ? 1 : 0, flav: x.flavors?.[0] || '' });
  const price = x.sizes?.length ? x.sizes[Math.min(s.size, x.sizes.length - 1)].price : x.price;
  return `<div class="card">${photo(x)}<div class="row"><b>${esc(x.name)}</b><span class="p">${money(price)}</span></div>${x.desc ? `<div class="flav">${esc(x.desc)}</div>` : ''}
  ${x.flavors?.length ? `<label for="fl-${esc(x.id)}" style="margin:0;font-size:13px;color:var(--mute)">Flavor</label><select id="fl-${esc(x.id)}" data-fl="${esc(x.id)}">${x.flavors.map(f => `<option${f === s.flav ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>` : ''}
  ${x.sizes?.length ? `<div class="sizes">${x.sizes.map((z, j) => `<button type="button" class="chip" data-item="${esc(x.id)}" data-s="${j}" aria-pressed="${s.size === j}">${esc(z.label)}</button>`).join('')}</div>` : ''}
  <button type="button" class="btn" data-add="${esc(x.id)}">Add</button></div>`;
}
$('#sections').addEventListener('click', e => {
  const z = e.target.closest('[data-s]'); if (z) { sel[z.dataset.item].size = +z.dataset.s; renderSections(); return; }
  const a = e.target.closest('[data-add]'); if (!a) return;
  const x = items.find(i => i.id === a.dataset.add); if (!x) return; const s = sel[x.id];
  const size = x.sizes?.length ? x.sizes[Math.min(s.size, x.sizes.length - 1)] : null;
  add(`${x.name}${s.flav ? ' · ' + s.flav : ''}`, size ? size.label : '', size ? size.price : x.price);
});
$('#sections').addEventListener('change', e => { const f = e.target.closest('[data-fl]'); if (f) sel[f.dataset.fl].flav = f.value; });

/* ---------- cart ---------- */
function add(name, detail, price) { const f = cart.find(x => x.name === name && x.detail === detail && x.price === price); if (f) f.q++; else cart.push({ name, detail, price, q: 1 }); save(); renderCart(); toast('Added: ' + name); }
const cartTotal = () => cart.reduce((s, x) => s + x.price * x.q, 0);
function renderCart() {
  $('#navCount').textContent = cart.reduce((s, x) => s + x.q, 0);
  $('#lines').innerHTML = cart.length ? cart.map((x, i) => `<div class="line"><div class="t"><b>${esc(x.name)}</b>${x.detail ? `<small>${esc(x.detail)}</small>` : ''}</div><div class="qty"><button type="button" data-m="${i}" aria-label="Remove one">−</button><span style="width:26px;text-align:center">${x.q}</span><button type="button" data-p="${i}" aria-label="Add one">+</button></div><span class="p" style="width:70px;text-align:right">${money(x.price * x.q)}</span></div>`).join('') : '<div class="empty">Nothing yet. Add something sweet from the menu.</div>';
  $('#total').textContent = money(cartTotal());
  const rate = Number(site.pointsPerDollar) || 0;
  $('#pointsHint').textContent = cart.length && rate ? `You'll earn ${Math.floor(cartTotal() * rate)} points when this order is completed.` : '';
}
$('#lines').addEventListener('click', e => { const m = e.target.closest('[data-m]'), p = e.target.closest('[data-p]'); if (m) { const i = +m.dataset.m; if (--cart[i].q < 1) cart.splice(i, 1); } else if (p) cart[+p.dataset.p].q++; else return; save(); renderCart(); });
document.querySelectorAll('[data-mode]').forEach(x => x.addEventListener('click', () => { mode = x.dataset.mode; document.querySelectorAll('[data-mode]').forEach(y => y.setAttribute('aria-pressed', y === x)); $('#addrBox').hidden = mode !== 'Delivery'; }));

$('#form').addEventListener('submit', e => { e.preventDefault(); placeOrder(); });
async function placeOrder() {
  if (!cart.length) return toast('Add something first');
  if (site.open === false) return toast("We're closed right now");
  if (mode === 'Delivery' && !$('#addr').value.trim()) return toast('Please add your delivery address');
  if (!user || !me) { pendingOrder = true; openLogin(); return; }
  if (!me.name) { pendingOrder = true; openLogin('profile'); return; }
  const btn = $('#placeBtn'); btn.disabled = true;
  try {
    await addDoc(collection(db, 'orders'), {
      uid: user.uid, memberId: me.memberId, name: me.name, phone: me.phone,
      items: cart.map(x => ({ name: x.name, detail: x.detail, price: x.price, q: x.q })),
      total: Math.round(cartTotal() * 100) / 100, mode, address: mode === 'Delivery' ? $('#addr').value.trim() : '',
      notes: $('#notes').value.trim(), status: 'new', pointsAwarded: false, createdAt: serverTimestamp()
    });
    cart = []; save(); renderCart(); $('#notes').value = '';
    toast('Order sent! Follow it in My Crunchi.'); location.hash = 'account';
  } catch (err) { toast('Could not send the order: ' + errMsg(err)); }
  btn.disabled = site.open === false;
}

/* ---------- login ---------- */
const show = step => ['Phone', 'Code', 'Profile'].forEach(s => $('#step' + s).hidden = s !== step);
function openLogin(step) { $('#loginErr').textContent = ''; show(step === 'profile' ? 'Profile' : 'Phone'); $('#loginTitle').textContent = step === 'profile' ? 'Your profile' : 'Log in'; $('#login').classList.add('on'); setTimeout(() => (step === 'profile' ? $('#pName') : $('#phone')).focus(), 50); }
const closeLogin = () => $('#login').classList.remove('on');
$('#login').addEventListener('click', e => { if (e.target.id === 'login' || e.target.closest('[data-close]')) closeLogin(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLogin(); });
$('#acctBtn').addEventListener('click', () => user ? (location.hash = 'account') : openLogin());
$('#sendBtn').addEventListener('click', async () => {
  const btn = $('#sendBtn'); btn.disabled = true; $('#loginErr').textContent = '';
  try { loginPhone = await sendCode($('#phone').value); $('#sentTo').textContent = loginPhone; show('Code'); $('#code').focus(); }
  catch (e) { $('#loginErr').textContent = errMsg(e); }
  btn.disabled = false;
});
$('#backBtn').addEventListener('click', () => show('Phone'));
$('#verifyBtn').addEventListener('click', async () => {
  const btn = $('#verifyBtn'); btn.disabled = true; $('#loginErr').textContent = '';
  try { await verifyCode(loginPhone, $('#code').value); $('#code').value = ''; }
  catch (e) { $('#loginErr').textContent = errMsg(e); }
  btn.disabled = false;
});
$('#saveProfile').addEventListener('click', async () => {
  const name = $('#pName').value.trim(); if (!name) { $('#loginErr').textContent = 'Please enter your name.'; return; }
  const upd = { name }; const d = $('#pBday').value; if (d && !me.birthday) upd.birthday = d.slice(5);
  try { await updateDoc(doc(db, 'customers', user.uid), upd); closeLogin(); toast('Welcome, ' + name + '!'); if (pendingOrder) { pendingOrder = false; setTimeout(placeOrder, 300); } }
  catch (e) { $('#loginErr').textContent = errMsg(e); }
});

onAuthStateChanged(auth, u => {
  user = u; if (unsubMe) unsubMe(); if (unsubHist) unsubHist(); me = null;
  $('#acctBtn').textContent = u ? 'My Crunchi' : 'Log in'; $('#account').hidden = !u;
  if (!u) return;
  let first = true;
  unsubMe = onSnapshot(doc(db, 'customers', u.uid), s => {
    me = s.data(); if (!me) return; renderAccount();
    if (first) { first = false; if (!me.name) openLogin('profile'); else if ($('#login').classList.contains('on')) { closeLogin(); toast('Welcome back, ' + me.name + '!'); if (pendingOrder) { pendingOrder = false; placeOrder(); } } }
  });
  unsubHist = onSnapshot(query(collection(db, 'orders'), where('uid', '==', u.uid), orderBy('createdAt', 'desc'), limit(20)), s => renderHistory(s.docs.map(d => ({ id: d.id, ...d.data() }))));
});
$('#logout').addEventListener('click', () => signOut(auth));

/* ---------- account ---------- */
let qrFor = '';
function renderAccount() {
  if (!me) return;
  $('#mName').textContent = me.name || 'Member'; $('#mId').textContent = me.memberId; $('#mPts').textContent = me.points || 0;
  const rewards = (site.rewards || []).slice().sort((a, b2) => a.points - b2.points);
  const next = rewards.find(r => r.points > (me.points || 0));
  $('#mNext').textContent = next ? `${next.points - (me.points || 0)} more points to: ${next.label}` : (rewards.length ? 'You can claim any reward at the counter!' : '');
  $('#mBar').style.width = next ? Math.min(100, ((me.points || 0) / next.points) * 100) + '%' : '100%';
  $('#rewards').innerHTML = rewards.length ? rewards.map(r => `<div class="line"><div class="t"><b>${esc(r.label)}</b></div><span class="pill ${(me.points || 0) >= r.points ? 'ready' : ''}">${r.points} pts</span></div>`).join('') : '<div class="empty">No rewards yet.</div>';
  const yr = new Date().getFullYear();
  $('#bday').innerHTML = me.birthday === todayMMDD() && site.birthdayOffer && me.birthdayUsedYear !== yr
    ? `<div class="card combo" style="margin-top:16px"><b>${esc(site.birthdayOffer.title)}</b><div class="flav">${esc(site.birthdayOffer.desc)}</div></div>` : '';
  if (window.QRCode && qrFor !== me.memberId) { qrFor = me.memberId; $('#mQr').innerHTML = ''; new window.QRCode($('#mQr'), { text: me.memberId, width: 120, height: 120 }); }
}
let hist = [];
function renderHistory(list) {
  hist = list;
  $('#history').innerHTML = list.length ? list.map((o, i) => `<div class="line"><div class="t"><b>${money(o.total)}</b> <span class="pill ${esc(o.status)}">${esc(STATUS[o.status] || o.status)}</span><small>${o.createdAt ? o.createdAt.toDate().toLocaleString() : 'Just now'} · ${o.items.map(x => `${x.q}× ${esc(x.name)}`).join(', ')}</small></div><button class="btn ghost small" type="button" data-re="${i}">Reorder</button></div>`).join('') : '<div class="empty">No orders yet.</div>';
}
$('#history').addEventListener('click', e => { const r = e.target.closest('[data-re]'); if (!r) return; hist[+r.dataset.re].items.forEach(x => { for (let k = 0; k < x.q; k++) add(x.name, x.detail, x.price); }); location.hash = 'order'; });

renderCart();
try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
