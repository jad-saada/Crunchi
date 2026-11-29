import { auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, uploadPhoto, $, money, esc, toast, errMsg, todayMMDD, offerLive, applyColors, STATUS, shortId, ago, stars } from './fb.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, addDoc, updateDoc, serverTimestamp, increment, arrayUnion, arrayRemove } = fs;

let site = {}, builder = null, items = [], offers = [];
let user = null, me = null, unsubMe = null, unsubHist = null, unsubMine = null;
let cart = []; let mode = 'Pickup'; let afterLogin = null;
try { cart = JSON.parse(localStorage.getItem('crunchiCart') || '[]'); } catch (e) { cart = []; }
const save = () => { try { localStorage.setItem('crunchiCart', JSON.stringify(cart)); } catch (e) {} };
const waNum = () => String(site.whatsapp || '').replace(/\D/g, '');

/* ---------- live content (anyone can browse) ---------- */
onSnapshot(doc(db, 'settings', 'site'), s => { site = s.data() || {}; applyColors(site.colors); renderShell(); renderSections(); renderAccount(); renderCommunity(); });
onSnapshot(doc(db, 'settings', 'builder'), s => { builder = s.data() || null; renderBuilder(); });
onSnapshot(query(collection(db, 'items'), orderBy('sort')), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active); renderSections(); });
onSnapshot(query(collection(db, 'offers'), orderBy('sort')), s => { offers = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(offerLive); renderOffers(); renderCommunity(); });

function renderShell() {
  document.title = (site.shopName || 'Crunchi') + ' — Order';
  $('#logo').textContent = site.shopName || 'Crunchi';
  const ban = [];
  if (site.open === false) ban.push('<div class="banner closed">We\'re closed right now. You can browse the menu; ordering opens during opening hours.</div>');
  if (site.announcement) ban.push(`<div class="banner">${esc(site.announcement)}</div>`);
  $('#topBanner').innerHTML = ban.join('');
  const secs = site.sections || [];
  $('#navLinks').innerHTML = [offers.length ? '<a href="#offers">Offers</a>' : '', builder && builder.enabled !== false ? '<a href="#build">Build your own</a>' : '', ...secs.map(s => `<a href="#sec-${esc(s.id)}">${esc(s.title)}</a>`), site.communityEnabled !== false ? '<a href="#community">Community</a>' : ''].join('');
  $('#foot').innerHTML = `<div><span class="logo">${esc(site.shopName || 'Crunchi')}</span><div style="font-size:14px;margin-top:6px">${esc(site.tagline || '')}</div></div>
  <div>Open daily ${esc(site.hours || '')}<br>${esc(site.address || '')}</div>
  <div>WhatsApp / call: ${esc(site.whatsapp || '')}${site.instagram ? `<br><a style="color:var(--gold)" href="https://instagram.com/${esc(site.instagram)}">@${esc(site.instagram)}</a>` : ''}</div>`;
  $('#placeBtn').disabled = site.open === false;
  $('#placeBtn').textContent = user ? 'Place order' : 'Log in or register to order';
  $('#orderNote').hidden = !!user;
  $('#forgot').href = `https://wa.me/${waNum()}?text=${encodeURIComponent('Hi Crunchi, I forgot my app password. My phone number is: ')}`;
  $('#termsText').textContent = site.terms || '';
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

/* ---------- offers + menu sections ---------- */
const photo = x => x.photo ? `<img src="${esc(x.photo)}" alt="${esc(x.name || x.title)}" loading="lazy">` : '';
function renderOffers() {
  $('#offers').hidden = !offers.length; renderShell();
  $('#offerGrid').innerHTML = offers.map(o => `<div class="card combo">${photo(o)}<div class="row"><b>${esc(o.title)}</b><span class="p">${money(o.price)}</span></div>${o.desc ? `<div class="flav">${esc(o.desc)}</div>` : ''}<button type="button" class="btn" data-offer="${esc(o.id)}">Add</button></div>`).join('');
}
const addOffer = id => { const o = offers.find(x => x.id === id); if (o) add(o.title, 'Offer', o.price); else toast('This offer has ended'); };
$('#offerGrid').addEventListener('click', e => { const c = e.target.closest('[data-offer]'); if (c) addOffer(c.dataset.offer); });

const sel = {};
function renderSections() {
  const secs = site.sections || [];
  if (!secs.length) { $('#sections').innerHTML = '<div class="band"><div class="wrap empty">The menu is being prepared. Check back soon.</div></div>'; return; }
  $('#sections').innerHTML = secs.map((s, k) => {
    const list = items.filter(i => i.section === s.id); if (!list.length) return '';
    return `<section class="band ${k % 2 ? 'alt' : ''}" id="sec-${esc(s.id)}"><div class="wrap"><h2>${esc(s.title)}</h2>${s.subtitle ? `<p class="sub">${esc(s.subtitle)}</p>` : ''}<div class="grid">${list.map(itemCard).join('')}</div></div></section>`;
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

/* ---------- cart + order ---------- */
function add(name, detail, price) { const f = cart.find(x => x.name === name && x.detail === detail && x.price === price); if (f) f.q++; else cart.push({ name, detail, price, q: 1 }); save(); renderCart(); toast('Added: ' + name); }
const cartTotal = () => cart.reduce((s, x) => s + x.price * x.q, 0);
function renderCart() {
  $('#navCount').textContent = cart.reduce((s, x) => s + x.q, 0);
  $('#lines').innerHTML = cart.length ? cart.map((x, i) => `<div class="line"><div class="t"><b>${esc(x.name)}</b>${x.detail ? `<small>${esc(x.detail)}</small>` : ''}</div><div class="qty"><button type="button" data-m="${i}" aria-label="Remove one">−</button><span style="width:26px;text-align:center">${x.q}</span><button type="button" data-p="${i}" aria-label="Add one">+</button></div><span class="p" style="width:70px;text-align:right">${money(x.price * x.q)}</span></div>`).join('') : '<div class="empty">Nothing yet. Add something sweet from the menu.</div>';
  $('#total').textContent = money(cartTotal());
  const rate = Number(site.pointsPerDollar) || 0;
  $('#pointsHint').textContent = cart.length && rate ? `Members earn ${Math.floor(cartTotal() * rate)} points on this order.` : '';
}
$('#lines').addEventListener('click', e => { const m = e.target.closest('[data-m]'), p = e.target.closest('[data-p]'); if (m) { const i = +m.dataset.m; if (--cart[i].q < 1) cart.splice(i, 1); } else if (p) cart[+p.dataset.p].q++; else return; save(); renderCart(); });
document.querySelectorAll('[data-mode]').forEach(x => x.addEventListener('click', () => { mode = x.dataset.mode; document.querySelectorAll('[data-mode]').forEach(y => y.setAttribute('aria-pressed', y === x)); $('#addrBox').hidden = mode !== 'Delivery'; }));
$('#form').addEventListener('submit', e => { e.preventDefault(); placeOrder(); });

function orderText(id, o) {
  return `New order #${shortId(id)} — ${o.memberId}\n${o.items.map(x => `${x.q}× ${x.name}${x.detail ? ' (' + x.detail + ')' : ''} — ${money(x.price * x.q)}`).join('\n')}\nTotal: ${money(o.total)}\n${o.mode}${o.address ? ': ' + o.address : ''}\nName: ${o.name} · ${o.phone}${o.notes ? '\nNotes: ' + o.notes : ''}`;
}
async function placeOrder() {
  if (!cart.length) return toast('Add something first');
  if (site.open === false) return toast("We're closed right now");
  if (mode === 'Delivery' && !$('#addr').value.trim()) return toast('Please add your delivery address');
  if (!user || !me) { afterLogin = placeOrder; openLogin(); return; }
  const btn = $('#placeBtn'); btn.disabled = true;
  try {
    const o = {
      uid: user.uid, memberId: me.memberId || '', name: me.name, phone: me.phone,
      items: cart.map(x => ({ name: x.name, detail: x.detail, price: x.price, q: x.q })),
      total: Math.round(cartTotal() * 100) / 100, mode, address: mode === 'Delivery' ? $('#addr').value.trim() : '',
      notes: $('#notes').value.trim(), status: 'new', pointsAwarded: false, createdAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, 'orders'), o);
    cart = []; save(); renderCart(); $('#notes').value = '';
    $('#sentText').textContent = `Order #${shortId(ref.id)} · ${money(o.total)}. You can follow its status in My Crunchi.`;
    $('#sentWa').href = `https://wa.me/${waNum()}?text=${encodeURIComponent(orderText(ref.id, o))}`;
    $('#sentWa').hidden = site.sendOrdersToWhatsApp === false || !waNum();
    $('#sent').classList.add('on');
  } catch (err) { toast('Could not send the order: ' + errMsg(err)); }
  btn.disabled = site.open === false;
}

/* ---------- login / register ---------- */
const authTab = t => { document.querySelectorAll('[data-auth]').forEach(x => x.setAttribute('aria-pressed', x.dataset.auth === t)); $('#fLogin').hidden = t !== 'login'; $('#fReg').hidden = t !== 'register'; $('#loginErr').textContent = ''; };
function openLogin(tab = 'login') { authTab(tab); $('#login').classList.add('on'); setTimeout(() => (tab === 'login' ? $('#lPhone') : $('#rName')).focus(), 50); }
const closeSheets = () => document.querySelectorAll('.sheet.on').forEach(s => s.classList.remove('on'));
document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) { s.classList.remove('on'); if (s.id === 'sent') location.hash = 'account'; } }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });
document.querySelectorAll('[data-auth]').forEach(x => x.addEventListener('click', () => authTab(x.dataset.auth)));
$('#lShow').addEventListener('change', e => { $('#lPw').type = e.target.checked ? 'text' : 'password'; });
$('#termsLink').addEventListener('click', e => { e.preventDefault(); $('#termsText').hidden = !$('#termsText').hidden; });
$('#acctBtn').addEventListener('click', () => user ? (location.hash = 'account') : openLogin());
const busy = (form, on) => form.querySelectorAll('button').forEach(b2 => b2.disabled = on);
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); busy(e.target, true); $('#loginErr').textContent = '';
  try { await login($('#lPhone').value, $('#lPw').value); $('#lPw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); }
  busy(e.target, false);
});
$('#fReg').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  const name = $('#rName').value.trim(), pw = $('#rPw').value, d = $('#rBday').value;
  if (!name) return $('#loginErr').textContent = 'Please enter your name.';
  if (pw.length < 6) return $('#loginErr').textContent = 'Password must be at least 6 characters.';
  if (!$('#rTerms').checked) return $('#loginErr').textContent = 'Please accept the terms to register.';
  busy(e.target, true);
  try { await register({ phone: $('#rPhone').value, password: pw, name, birthday: d ? d.slice(5) : '' }); $('#rPw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); }
  busy(e.target, false);
});

onAuthStateChanged(auth, u => {
  user = u; [unsubMe, unsubHist, unsubMine].forEach(f => f && f()); me = null;
  $('#acctBtn').textContent = u ? 'My Crunchi' : 'Log in'; $('#account').hidden = !u; renderShell(); renderCommunity();
  if (!u) return;
  let first = true;
  unsubMe = onSnapshot(doc(db, 'customers', u.uid), s => {
    me = s.data(); if (!me) return; renderAccount(); renderCommunity();
    if (first) { first = false; if ($('#login').classList.contains('on')) { $('#login').classList.remove('on'); toast('Welcome, ' + me.name + '!'); if (afterLogin) { const f = afterLogin; afterLogin = null; setTimeout(f, 200); } } }
  });
  unsubHist = onSnapshot(query(collection(db, 'orders'), where('uid', '==', u.uid), orderBy('createdAt', 'desc'), limit(20)), s => renderHistory(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  unsubMine = onSnapshot(query(collection(db, 'posts'), where('uid', '==', u.uid), where('status', '==', 'pending')), s => { minePending = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFeed(); });
});
$('#logout').addEventListener('click', () => signOut(auth));
$('#pwSave').addEventListener('click', async () => { try { await changePassword($('#pwOld').value, $('#pwNew').value); $('#pwOld').value = $('#pwNew').value = ''; toast('Password changed'); } catch (e) { toast(errMsg(e)); } });

/* ---------- account ---------- */
let qrFor = '';
function renderAccount() {
  if (!me) return;
  $('#mName').textContent = me.name || 'Member'; $('#mId').textContent = me.memberId || 'ID coming…'; $('#mPts').textContent = me.points || 0;
  const rewards = (site.rewards || []).slice().sort((a, c) => a.points - c.points);
  const next = rewards.find(r => r.points > (me.points || 0));
  $('#mNext').textContent = next ? `${next.points - (me.points || 0)} more points to: ${next.label}` : (rewards.length ? 'You can claim any reward at the counter!' : '');
  $('#mBar').style.width = next ? Math.min(100, ((me.points || 0) / next.points) * 100) + '%' : '100%';
  $('#rewards').innerHTML = rewards.length ? rewards.map(r => `<div class="line"><div class="t"><b>${esc(r.label)}</b></div><span class="pill ${(me.points || 0) >= r.points ? 'ready' : ''}">${r.points} pts</span></div>`).join('') : '<div class="empty">No rewards yet.</div>';
  const yr = new Date().getFullYear();
  $('#bday').innerHTML = me.birthday === todayMMDD() && site.birthdayOffer && me.birthdayUsedYear !== yr ? `<div class="card combo" style="margin-top:16px"><b>${esc(site.birthdayOffer.title)}</b><div class="flav">${esc(site.birthdayOffer.desc)}</div></div>` : '';
  if (window.QRCode && me.memberId && qrFor !== me.memberId) { qrFor = me.memberId; $('#mQr').innerHTML = ''; new window.QRCode($('#mQr'), { text: me.memberId, width: 120, height: 120 }); }
}
let hist = [];
function renderHistory(list) {
  hist = list;
  $('#history').innerHTML = list.length ? list.map((o, i) => `<div class="line"><div class="t"><b>#${shortId(o.id)} · ${money(o.total)}</b> <span class="pill ${esc(o.status)}">${esc(STATUS[o.status] || o.status)}</span><small>${o.createdAt ? o.createdAt.toDate().toLocaleString() : 'Just now'} · ${o.items.map(x => `${x.q}× ${esc(x.name)}`).join(', ')}</small></div><button class="btn ghost small" type="button" data-re="${i}">Reorder</button></div>`).join('') : '<div class="empty">No orders yet.</div>';
}
$('#history').addEventListener('click', e => { const r = e.target.closest('[data-re]'); if (!r) return; hist[+r.dataset.re].items.forEach(x => { for (let k = 0; k < x.q; k++) add(x.name, x.detail, x.price); }); location.hash = 'order'; });

/* ---------- community ---------- */
let posts = [], minePending = [], openComments = new Set(), commentSubs = {}, comments = {}, rating = 0, postPhoto = '';
onSnapshot(query(collection(db, 'posts'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limit(60)), s => { posts = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFeed(); });
function renderCommunity() {
  const on = site.communityEnabled !== false; $('#community').hidden = !on; if (!on) return;
  $('#cTitle').textContent = site.communityTitle || 'Community'; $('#cIntro').textContent = site.communityIntro || '';
  if (!user || !me) { $('#composer').innerHTML = `<div class="card"><b>Join the conversation</b><div class="flav">Members can post, comment and like. Register once with your phone number.</div><button class="btn" type="button" data-join>Log in or register</button></div>`; return; }
  if ($('#cText')) return; // keep what they're typing
  $('#composer').innerHTML = `<div class="card"><b>Share your Crunchi moment</b>
  <label for="cText" style="margin:0">What did you have? How was it?</label><textarea id="cText" rows="4" maxlength="1000" placeholder="The pistachio waffle was…"></textarea>
  <div><div style="font-size:14px;font-weight:600;margin-bottom:6px">Your rating (optional)</div><div class="chips" id="cStars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="chip" data-star="${n}" aria-pressed="false" aria-label="${n} stars">${'★'.repeat(n)}</button>`).join('')}</div></div>
  <label for="cPhoto" style="margin:0">Add a photo (optional)</label><input id="cPhoto" type="file" accept="image/*"><img id="cPrev" alt="" hidden style="max-width:100%;border-radius:12px">
  <button class="btn" type="button" id="cPost">Post</button>
  <div class="note" style="margin:0">${site.communityApproval !== false ? 'Posts appear after a quick check by our team.' : 'Be kind. Posts may be removed if they break the rules.'}</div></div>`;
}
$('#composer').addEventListener('click', async e => {
  if (e.target.closest('[data-join]')) return openLogin('register');
  const st = e.target.closest('[data-star]'); if (st) { rating = rating === +st.dataset.star ? 0 : +st.dataset.star; document.querySelectorAll('[data-star]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.star === rating)); return; }
  if (e.target.id === 'cPost') {
    const text = $('#cText').value.trim(); if (!text && !postPhoto) return toast('Write something or add a photo');
    e.target.disabled = true;
    try {
      const pending = site.communityApproval !== false;
      await addDoc(collection(db, 'posts'), { uid: user.uid, name: me.name, memberId: me.memberId || '', official: false, pinned: false, status: pending ? 'pending' : 'published', text, photo: postPhoto, rating, likes: [], commentCount: 0, offerId: '', createdAt: serverTimestamp() });
      $('#composer').innerHTML = ''; rating = 0; postPhoto = ''; renderCommunity();
      toast(pending ? 'Thanks! Your post will appear after approval.' : 'Posted!');
    } catch (err) { toast(errMsg(err)); e.target.disabled = false; }
  }
});
$('#composer').addEventListener('change', async e => {
  if (e.target.id !== 'cPhoto' || !e.target.files[0]) return;
  toast('Adding photo…'); try { postPhoto = await uploadPhoto(e.target.files[0], 'posts'); $('#cPrev').src = postPhoto; $('#cPrev').hidden = false; } catch (err) { toast(errMsg(err)); }
});
function postCard(p) {
  const liked = user && (p.likes || []).includes(user.uid);
  const offer = p.offerId ? offers.find(o => o.id === p.offerId) : null;
  const when = p.createdAt ? ago(p.createdAt.toDate()) : 'just now';
  return `<article class="card post${p.official ? ' official' : ''}"${p.pinned ? ' data-pinned' : ''}>
  <div class="row" style="align-items:center;justify-content:flex-start;gap:10px"><span class="avatar">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span><div style="flex:1"><b style="font-size:16px">${esc(p.name)}</b> ${p.official ? '<span class="pill new">Crunchi</span>' : ''}<div class="flav" style="font-size:13px">${p.pinned ? 'Pinned · ' : ''}${when}${p.status === 'pending' ? ' · waiting for approval' : ''}</div></div></div>
  ${stars(p.rating)}${p.text ? `<div style="white-space:pre-line">${esc(p.text)}</div>` : ''}
  ${p.photo ? `<img src="${esc(p.photo)}" alt="Photo shared by ${esc(p.name)}" loading="lazy" style="width:100%;margin:0;border-radius:12px;aspect-ratio:auto">` : ''}
  ${offer ? `<button class="btn" type="button" data-poffer="${esc(offer.id)}">Add ${esc(offer.title)} · ${money(offer.price)}</button>` : ''}
  ${p.status === 'published' ? `<div class="acts"><button class="btn ghost small" type="button" data-like="${p.id}" aria-pressed="${!!liked}">${liked ? '♥' : '♡'} ${(p.likes || []).length}</button><button class="btn ghost small" type="button" data-cm="${p.id}" aria-expanded="${openComments.has(p.id)}">Comments ${p.commentCount || 0}</button></div>
  ${openComments.has(p.id) ? `<div class="comments">${(comments[p.id] || []).map(c => `<div class="line" style="padding:8px 0"><div class="t"><b style="font-size:14px">${esc(c.name)}</b>${c.official ? ' <span class="pill new">Crunchi</span>' : ''}<div style="white-space:pre-line">${esc(c.text)}</div></div></div>`).join('') || '<div class="note">No comments yet.</div>'}
  ${user && me ? `<form class="acts" data-cform="${p.id}" style="margin-top:8px"><label class="sr" for="ci-${p.id}">Write a comment</label><input id="ci-${p.id}" maxlength="500" placeholder="Write a comment…" style="flex:1"><button class="btn small" type="submit">Send</button></form>` : '<button class="btn ghost small" type="button" data-join>Log in to comment</button>'}</div>` : ''}` : ''}
  </article>`;
}
function renderFeed() {
  if (!$('#feed')) return;
  const list = [...minePending, ...posts.filter(p => p.pinned), ...posts.filter(p => !p.pinned)];
  $('#feed').innerHTML = list.length ? list.map(postCard).join('') : '<div class="empty">No posts yet. Be the first to share!</div>';
}
$('#feed').addEventListener('click', async e => {
  if (e.target.closest('[data-join]')) return openLogin('register');
  const po = e.target.closest('[data-poffer]'); if (po) return addOffer(po.dataset.poffer);
  const lk = e.target.closest('[data-like]');
  if (lk) { if (!user) return openLogin('register'); const p = posts.find(x => x.id === lk.dataset.like); const liked = (p.likes || []).includes(user.uid); try { await updateDoc(doc(db, 'posts', p.id), { likes: liked ? arrayRemove(user.uid) : arrayUnion(user.uid) }); } catch (err) { toast(errMsg(err)); } return; }
  const cm = e.target.closest('[data-cm]');
  if (cm) { const id = cm.dataset.cm; if (openComments.has(id)) { openComments.delete(id); commentSubs[id]?.(); delete commentSubs[id]; } else { openComments.add(id); commentSubs[id] = onSnapshot(query(collection(db, 'posts', id, 'comments'), orderBy('createdAt')), s => { comments[id] = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.status !== 'hidden'); renderFeed(); }); } renderFeed(); }
});
$('#feed').addEventListener('submit', async e => {
  const f = e.target.closest('[data-cform]'); if (!f) return; e.preventDefault();
  const id = f.dataset.cform, input = f.querySelector('input'), text = input.value.trim(); if (!text) return;
  f.querySelector('button').disabled = true;
  try { await addDoc(collection(db, 'posts', id, 'comments'), { uid: user.uid, name: me.name, official: false, text, status: 'published', createdAt: serverTimestamp() }); await updateDoc(doc(db, 'posts', id), { commentCount: increment(1) }); }
  catch (err) { toast(errMsg(err)); f.querySelector('button').disabled = false; }
});

renderCart();
try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
