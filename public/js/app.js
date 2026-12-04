import { pushState, turnOnPush, turnOffPush, resyncPush } from './push.js';
import { startMonitor } from './monitor.js';
startMonitor('app');
import { auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, uploadPhoto, emailVerify, resetPassword, savePushSub, removePushSub, rpc, $, money, esc, toast, errMsg, todayMMDD, offerLive, applyColors, shortId, openState, fmtTime } from './fb.js';
import { t, tx, en, L, lang, setLang, applyLang } from './i18n.js';
import { renderGames } from './games.js';
const { doc, collection, onSnapshot, query, where, orderBy, limit, addDoc, setDoc, updateDoc, serverTimestamp, increment, arrayUnion, arrayRemove } = fs;

let site = {}, builder = null, items = [], offers = [];
let user = null, me = null, subs = [], afterLogin = null;
let chosenAddr = null, pin = null, addrEdit = null, draftPin = null;
let cart = []; let mode = 'Pickup', pay = 'cash';
try { cart = JSON.parse(localStorage.getItem('crunchiCart2') || '[]'); } catch (e) { cart = []; }
const save = () => { try { localStorage.setItem('crunchiCart2', JSON.stringify(cart)); } catch (e) {} };
const waNum = () => String(site.whatsapp || '').replace(/\D/g, '');
const ar = s => { const p = String(s ?? '').split(' / '); return (p[1] || p[0]).trim(); };
const AR = () => lang === 'ar';
const stars = n => n ? `<span class="stars" aria-label="${n}/5">${'★'.repeat(n)}<span style="opacity:.3">${'★'.repeat(5 - n)}</span></span>` : '';
const ago = d => { if (!d) return t('ago_now'); const s = (Date.now() - d.getTime()) / 1000; return s < 60 ? t('ago_now') : s < 3600 ? t('ago_m', { n: Math.floor(s / 60) }) : s < 86400 ? t('ago_h', { n: Math.floor(s / 3600) }) : s < 604800 ? t('ago_d', { n: Math.floor(s / 86400) }) : d.toLocaleDateString(AR() ? 'ar-LB' : undefined); };
const render = () => { applyLang(); renderShell(); renderBuilder(); renderOffers(); renderSections(); renderCheckout(); renderCart(); renderAccount(); renderHistory(hist); renderCommunity(true); renderFeed(); };
$('#langBtn').addEventListener('click', () => { setLang(AR() ? 'en' : 'ar'); render(); });

/* ---------- live content (anyone can browse) ---------- */
onSnapshot(doc(db, 'settings', 'site'), s => { site = s.data() || {}; applyColors(site.colors); renderShell(); renderSections(); renderCheckout(); renderCart(); renderAccount(); renderCommunity(); });
onSnapshot(doc(db, 'settings', 'builder'), s => { builder = s.data() || null; renderBuilder(); });
onSnapshot(query(collection(db, 'items'), orderBy('sort')), s => { items = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.active); renderSections(); });
onSnapshot(query(collection(db, 'offers'), orderBy('sort')), s => { offers = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(offerLive); renderOffers(); renderFeed(); });
setInterval(renderShell, 60000);

function hoursText() {
  const d = site.schedule?.days; if (!site.schedule?.auto || !d) return '';
  const days = t('days'); const groups = [];
  d.forEach((x, i) => { const v = x.closed ? '—' : `${fmtTime(x.open, AR())} – ${fmtTime(x.close, AR())}`; const g = groups[groups.length - 1]; if (g && g.v === v) g.to = i; else groups.push({ from: i, to: i, v }); });
  return groups.map(g => `${days[g.from]}${g.to > g.from ? '–' + days[g.to] : ''}: ${g.v}`).join('<br>');
}
function renderShell() {
  document.title = (site.shopName || 'Crunchi') + ' — ' + t('order');
  $('#logo').textContent = site.shopName || 'Crunchi';
  $('#langBtn').innerHTML = AR() ? '<span class="lf">English</span><span class="ls">EN</span>' : '<span class="lf">عربي</span><span class="ls">ع</span>'; $('#langBtn').lang = AR() ? 'en' : 'ar'; $('#langBtn').classList.add('lang');
  const st = openState(site); const ban = [];
  if (!st.open) ban.push(`<div class="banner closed">${st.paused ? t('paused') : t('closedBanner', { t: st.at ? (st.nextDay === 0 ? t('opensAt', { t: fmtTime(st.at, AR()) }) : t('opensDay', { d: t('days')[st.nextDow], t: fmtTime(st.at, AR()) })) : t('laterTxt') })}</div>`);
  const ann = L(site, 'announcement'); if (ann) ban.push(`<div class="banner">${esc(ann)}</div>`);
  $('#topBanner').innerHTML = ban.join('');
  const secs = site.sections || [];
  $('#navLinks').innerHTML = [offers.length ? `<a href="#offers">${t('offers')}</a>` : '', builder && builder.enabled !== false ? `<a href="#build">${t('buildOwn')}</a>` : '', ...secs.map(s => `<a href="#sec-${esc(s.id)}">${esc(tx(s.title))}</a>`), site.communityEnabled !== false ? `<a href="#community">${t('community')}</a>` : '', site.gamesEnabled !== false ? `<a href="#games">${t('games')}</a>` : ''].join('');
  renderGames(site);
  $('#foot').innerHTML = `<div><span class="logo">${esc(site.shopName || 'Crunchi')}</span><div style="font-size:14px;margin-top:6px">${esc(L(site, 'tagline'))}</div></div>
  <div><b>${t('openDaily')}</b>${st.open && st.until ? ` · <span style="color:var(--gold)">${t('openNow', { t: fmtTime(st.until, AR()) })}</span>` : ''}<br>${hoursText() || esc(site.hours || '')}<br>${esc(L(site, 'address'))}</div>
  <div>${t('callUs')}: <span dir="ltr">${esc(site.whatsapp || '')}</span>${site.instagram ? `<br><a style="color:var(--gold)" href="https://instagram.com/${esc(site.instagram)}">@${esc(site.instagram)}</a>` : ''}</div>`;
  $('#placeBtn').disabled = !st.open;
  const opensTxt = st.at ? (st.nextDay === 0 ? t('opensAt', { t: fmtTime(st.at, AR()) }) : t('opensDay', { d: t('days')[st.nextDow], t: fmtTime(st.at, AR()) })) : t('laterTxt');
  $('#placeBtn').textContent = !st.open ? (st.paused ? t('paused').split('.')[0] : t('closedBtn', { t: opensTxt })) : user ? (needEmail() ? t('emNeedBtn') : t('placeOrder')) : t('loginToOrder');
  $('#emailGate').hidden = !(st.open && needEmail()); $('#emailGate').innerHTML = `📧 ${t('emNeedTxt')}`;
  $('#orderNote').hidden = !!user;
  $('#acctBtn').innerHTML = `<span class="lf">${esc(user ? t('myCrunchi') : t('login'))}</span><span class="ls" aria-hidden="true">👤</span>`; $('#acctBtn').classList.add('lang'); $('#acctBtn').setAttribute('aria-label', user ? t('myCrunchi') : t('login'));
  $('#forgot2').href = `https://wa.me/${waNum()}?text=${encodeURIComponent('Hi Crunchi, I forgot my app password. My phone number is: ')}`;
  $('#forgot').href = `https://wa.me/${waNum()}?text=${encodeURIComponent('Hi Crunchi, I forgot my app password. My phone number is: ')}`;
  $('#termsText').textContent = L(site, 'terms');
  $('#refBox').hidden = !(site.referral && site.referral.enabled);
}

/* ---------- builder ---------- */
const b = { base: 0, flavor: '', fee: 0, tops: new Set() };
const line = (nameBi, parts = []) => ({ name: en(nameBi), nameAr: ar(nameBi), detail: parts.map(en).join(', '), detailAr: parts.map(ar).join('، ') });
function renderBuilder() {
  const on = builder && builder.enabled !== false && (builder.bases || []).length;
  $('#build').hidden = !on; if (!on) return;
  $('#bTitle').textContent = tx(builder.title || 'Build your sweet / اصنع حلوتك');
  if (b.base >= builder.bases.length) b.base = 0;
  const allFl = (builder.tiers || []).flatMap(x => x.flavors);
  if (!allFl.includes(b.flavor)) { b.flavor = allFl[0] || ''; b.fee = (builder.tiers || [])[0]?.fee || 0; }
  $('#bases').innerHTML = builder.bases.map((x, i) => `<button type="button" class="chip" data-base="${i}" aria-pressed="${b.base === i}">${x.photo ? `<img class="bthumb" src="${esc(x.photo)}" alt="">` : ''}${esc(tx(x.name))} <small>${money(x.price)}</small></button>`).join('');
  $('#flavors').innerHTML = (builder.tiers || []).map(x => `<div class="tier">${esc(tx(x.name))} · ${x.fee ? '+' + money(x.fee) : t('included')}</div><div class="chips">${x.flavors.map(f => `<button type="button" class="chip" data-flavor="${esc(f)}" data-fee="${x.fee}" aria-pressed="${b.flavor === f}">${(builder.flavorPhotos || {})[en(f)] ? `<img class="bthumb" src="${esc(builder.flavorPhotos[en(f)])}" alt="">` : ''}${esc(tx(f))}</button>`).join('')}</div>`).join('');
  $('#tops').innerHTML = (builder.toppings || []).map((x, i) => `<button type="button" class="chip" data-top="${i}" aria-pressed="${b.tops.has(i)}">${x.photo ? `<img class="bthumb" src="${esc(x.photo)}" alt="">` : ''}${esc(tx(x.name))} <small>+${money(x.price)}</small></button>`).join('');
  const base = builder.bases[b.base]; const tops = [...b.tops].map(i => builder.toppings[i]).filter(Boolean);
  const total = base.price + b.fee + tops.reduce((s, x) => s + x.price, 0);
  $('#bPhoto').innerHTML = base.photo ? `<img src="${esc(base.photo)}" alt="${esc(tx(base.name))}">` : '';
  $('#bPrice').textContent = money(total);
  $('#bList').innerHTML = [[base.name, base.price], [b.flavor, b.fee], ...tops.map(x => [x.name, x.price])].map(x => `<li><span>${esc(tx(x[0]))}</span><span>${x[1] ? money(x[1]) : t('incl')}</span></li>`).join('');
  return { ...line(`${en(base.name)} · ${en(b.flavor)} / ${ar(base.name)} · ${ar(b.flavor)}`, tops.map(x => x.name)), price: total, ref: { k: 'b', base: en(base.name), flavor: en(b.flavor), tops: tops.map(x => en(x.name)) } };
}
$('#bases').addEventListener('click', e => { const c = e.target.closest('[data-base]'); if (c) { b.base = +c.dataset.base; renderBuilder(); } });
$('#flavors').addEventListener('click', e => { const c = e.target.closest('[data-flavor]'); if (c) { b.flavor = c.dataset.flavor; b.fee = +c.dataset.fee; renderBuilder(); } });
$('#tops').addEventListener('click', e => { const c = e.target.closest('[data-top]'); if (c) { const i = +c.dataset.top; b.tops.has(i) ? b.tops.delete(i) : b.tops.add(i); renderBuilder(); } });
$('#bAdd').addEventListener('click', () => { const r = renderBuilder(); if (r) add(r); });

/* ---------- offers + menu ---------- */
const photo = (x, n) => x.photo ? `<img src="${esc(x.photo)}" alt="${esc(n)}" loading="lazy">` : '';
function renderOffers() {
  $('#offers').hidden = !offers.length;
  $('#offerGrid').innerHTML = offers.map(o => `<div class="card combo">${photo(o, tx(o.title))}<div class="row"><b>${esc(tx(o.title))}</b><span class="p">${money(o.price)}</span></div>${L(o, 'desc') ? `<div class="flav">${esc(L(o, 'desc'))}</div>` : ''}<button type="button" class="btn" data-offer="${esc(o.id)}">${t('add')}</button></div>`).join('');
}
const addOffer = id => { const o = offers.find(x => x.id === id); if (o) add({ ...line(o.title, []), price: o.price, ref: { k: 'o', id: o.id } }); else toast(t('offerEnded')); };
$('#offerGrid').addEventListener('click', e => { const c = e.target.closest('[data-offer]'); if (c) addOffer(c.dataset.offer); });
const sel = {};
function renderSections() {
  const secs = site.sections || [];
  if (!secs.length) { $('#sections').innerHTML = `<div class="band"><div class="wrap empty">${t('menuSoon')}</div></div>`; return; }
  $('#sections').innerHTML = secs.map((s, k) => {
    const list = items.filter(i => i.section === s.id); if (!list.length) return '';
    return `<section class="band ${k % 2 ? 'alt' : ''}" id="sec-${esc(s.id)}"><div class="wrap"><h2>${esc(tx(s.title))}</h2>${L(s, 'subtitle') ? `<p class="sub">${esc(L(s, 'subtitle'))}</p>` : ''}<div class="grid">${list.map(itemCard).join('')}</div></div></section>`;
  }).join('');
}
function itemCard(x) {
  const s = sel[x.id] || (sel[x.id] = { size: x.sizes?.length > 2 ? 1 : 0, flav: x.flavors?.[0] || '' });
  const price = x.sizes?.length ? x.sizes[Math.min(s.size, x.sizes.length - 1)].price : x.price;
  return `<div class="card">${photo(x, tx(x.name))}<div class="row"><b>${esc(tx(x.name))}</b><span class="p">${money(price)}</span></div>${L(x, 'desc') ? `<div class="flav">${esc(L(x, 'desc'))}</div>` : ''}
  ${x.flavors?.length ? `<label for="fl-${esc(x.id)}" style="margin:0;font-size:13px;color:var(--mute)">${t('flavor')}</label><select id="fl-${esc(x.id)}" data-fl="${esc(x.id)}">${x.flavors.map(f => `<option value="${esc(f)}"${f === s.flav ? ' selected' : ''}>${esc(tx(f))}</option>`).join('')}</select>` : ''}
  ${x.sizes?.length ? `<div class="sizes">${x.sizes.map((z, j) => `<button type="button" class="chip" data-item="${esc(x.id)}" data-s="${j}" aria-pressed="${s.size === j}">${esc(tx(z.label))}</button>`).join('')}</div>` : ''}
  ${x.soldOut || x.autoOut ? `<button type="button" class="btn" disabled>${t('soldOut')}</button>` : `<button type="button" class="btn" data-add="${esc(x.id)}">${t('add')}</button>`}</div>`;
}
$('#sections').addEventListener('click', e => {
  const z = e.target.closest('[data-s]'); if (z) { sel[z.dataset.item].size = +z.dataset.s; renderSections(); return; }
  const a = e.target.closest('[data-add]'); if (!a) return;
  const x = items.find(i => i.id === a.dataset.add); if (!x) return; if (x.soldOut || x.autoOut) return toast(t('soldOut')); const s = sel[x.id];
  const size = x.sizes?.length ? x.sizes[Math.min(s.size, x.sizes.length - 1)] : null;
  const nm = s.flav ? `${en(x.name)} · ${en(s.flav)} / ${ar(x.name)} · ${ar(s.flav)}` : x.name;
  add({ ...line(nm, size ? [size.label] : []), price: size ? size.price : x.price, ref: { k: 'i', id: x.id, size: size ? en(size.label) : null, flavor: s.flav ? en(s.flav) : null } });
});
$('#sections').addEventListener('change', e => { const f = e.target.closest('[data-fl]'); if (f) sel[f.dataset.fl].flav = f.value; });

/* ---------- cart + checkout ---------- */
function add(it) { const f = cart.find(x => x.name === it.name && x.detail === it.detail && x.price === it.price); if (f) f.q++; else cart.push({ ...it, q: 1 }); save(); renderCart(); toast(t('added', { n: AR() ? it.nameAr : it.name })); }
const subTotal = () => cart.reduce((s, x) => s + x.price * x.q, 0);
const areaSel = () => (site.delivery?.areas || [])[+$('#area').value - 1];
const fee = () => (mode === 'Delivery' && areaSel() ? Number(areaSel().fee) || 0 : 0);
let promo = null; // { code, amount, label, sub } checked by the server
const disc = () => (promo ? Math.min(promo.amount, subTotal()) : 0);
const grand = () => Math.round((subTotal() - disc() + fee()) * 100) / 100;
async function checkPromo(code, quiet) {
  if (!code) { promo = null; renderCart(); return; }
  if (!user || !me) { if (!quiet) { afterLogin = () => checkPromo(code); openLogin(); } return; }
  try { const r = await rpc('check_promo', { p_code: code, p_subtotal: Math.round(subTotal() * 100) / 100 });
    if (r && r.ok) { promo = { code: r.code, amount: Number(r.amount) || 0, label: r.label, sub: subTotal() }; if (!quiet) toast(t('promoOk', { c: r.code, l: r.label })); }
    else { promo = null; if (!quiet || code) toast((r && r.error) || 'Invalid code'); }
  } catch (err) { promo = null; toast(errMsg(err)); }
  renderCart();
}
$('#promoBtn').addEventListener('click', () => checkPromo($('#promoIn').value.trim().toUpperCase()));
$('#promoIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkPromo($('#promoIn').value.trim().toUpperCase()); } });
function renderCheckout() {
  const dl = site.delivery || {}; const pm = site.payments || { cash: true };
  if (!dl.enabled && mode === 'Delivery') mode = 'Pickup';
  $('#modes').innerHTML = [['Pickup', t('pickup')], ...(dl.enabled ? [['Delivery', t('delivery')]] : [])].map(([k, l]) => `<button type="button" class="chip" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('');
  $('#addrBox').hidden = mode !== 'Delivery';
  const cur = $('#area').value;
  $('#area').innerHTML = `<option value="">${t('chooseArea')}</option>` + (dl.areas || []).map((a, i) => `<option value="${i + 1}">${esc(tx(a.name))} · ${a.fee ? money(a.fee) : t('free')}</option>`).join('');
  $('#area').value = cur;
  const saved = myAddrs();
  if (mode === 'Delivery' && chosenAddr === null && saved.length) applyAddr(saved[0]);
  if (chosenAddr && chosenAddr !== 'new' && !saved.find(a => a.id === chosenAddr)) chosenAddr = 'new';
  $('#savedBox').hidden = !saved.length;
  $('#savedAddrs').innerHTML = saved.map(a => `<button type="button" class="chip" data-addr="${esc(a.id)}" aria-pressed="${chosenAddr === a.id}">${a.lat != null ? '📍 ' : ''}${esc(a.label)}</button>`).join('') + `<button type="button" class="chip" data-addr="new" aria-pressed="${chosenAddr === 'new' || chosenAddr === null}">${t('newAddr')}</button>`;
  $('#pinRow').innerHTML = pinHtml(pin, 'co');
  const canSave = !!user && !!me && (chosenAddr === 'new' || chosenAddr === null) && saved.length < 10;
  $('#saveAddrBox').hidden = !canSave; $('#saveLabel').hidden = !$('#saveAddr').checked;
  $('#minNote').hidden = !dl.minOrder; $('#minNote').textContent = dl.minOrder ? t('minOrder', { n: money(dl.minOrder) }) : '';
  const methods = [...(pm.cash !== false ? [['cash', t('cash')]] : []), ...(pm.whish ? [['whish', t('whish')]] : [])];
  if (!methods.find(m => m[0] === pay)) pay = methods[0]?.[0] || 'cash';
  $('#payBox').hidden = methods.length < 2 && pay === 'cash';
  $('#pays').innerHTML = methods.map(([k, l]) => `<button type="button" class="chip" data-pay="${k}" aria-pressed="${pay === k}">${l}</button>`).join('');
  $('#whishInfo').hidden = pay !== 'whish';
  if (pay === 'whish') $('#whishInfo').innerHTML = `<div><b dir="ltr">${esc(pm.whishNumber || '')}</b> · ${esc(pm.whishName || '')} <button type="button" class="btn ghost small" id="copyWhish">${t('copy')}</button></div><div class="flav" style="margin-top:6px">${esc(L(pm, 'whishNote'))}</div><label for="whishRef">${t('whishRef')}</label><input id="whishRef" dir="ltr" maxlength="40">`;
}
$('#modes').addEventListener('click', e => { const c = e.target.closest('[data-mode]'); if (c) { mode = c.dataset.mode; renderCheckout(); renderCart(); } });
$('#pays').addEventListener('click', e => { const c = e.target.closest('[data-pay]'); if (c) { pay = c.dataset.pay; renderCheckout(); } });
$('#area').addEventListener('change', () => { detach(); renderCart(); });
$('#addr').addEventListener('input', detach);
$('#saveAddr').addEventListener('change', () => { $('#saveLabel').hidden = !$('#saveAddr').checked; if ($('#saveAddr').checked) $('#saveLabel').focus(); });
$('#savedAddrs').addEventListener('click', e => { const c = e.target.closest('[data-addr]'); if (!c) return; const a = myAddrs().find(x => x.id === c.dataset.addr); if (a) applyAddr(a); else { chosenAddr = 'new'; $('#area').value = ''; $('#addr').value = ''; pin = null; } renderCheckout(); renderCart(); });
$('#pinRow').addEventListener('click', async e => {
  if (e.target.id === 'coPin') { const p = await locate(e.target); if (p) { pin = p; detach(); renderCheckout(); } }
  if (e.target.id === 'coUnpin') { pin = null; detach(); renderCheckout(); }
});
$('#whishInfo').addEventListener('click', async e => { if (e.target.id !== 'copyWhish') return; try { await navigator.clipboard.writeText(site.payments.whishNumber); toast(t('copied')); } catch (err) { toast(site.payments.whishNumber); } });
function renderCart() {
  $('#navCount').textContent = cart.reduce((s, x) => s + x.q, 0);
  $('#lines').innerHTML = cart.length ? cart.map((x, i) => `<div class="line"><div class="t"><b>${esc(AR() ? x.nameAr : x.name)}</b>${x.detail ? `<small>${esc(AR() ? x.detailAr : x.detail)}</small>` : ''}</div><div class="qty"><button type="button" data-m="${i}" aria-label="−">−</button><span style="width:26px;text-align:center">${x.q}</span><button type="button" data-p="${i}" aria-label="+">+</button></div><span class="p" style="width:70px;text-align:end">${money(x.price * x.q)}</span></div>`).join('') : `<div class="empty">${t('emptyCart')}</div>`;
  const f = fee(); $('#subRow').hidden = $('#feeRow').hidden = mode !== 'Delivery' || !areaSel();
  if (promo && Math.abs(promo.sub - subTotal()) > 0.001) { const c = promo.code; promo.sub = subTotal(); if (cart.length) checkPromo(c, true); else promo = null; }
  $('#discRow').hidden = !promo || !cart.length; if (promo) { $('#subRow').hidden = false; $('#discLbl').textContent = t('discount', { c: promo.code }); $('#disc').textContent = '−' + money(disc()); }
  $('#subtotal').textContent = money(subTotal()); $('#fee').textContent = f ? money(f) : t('free'); $('#total').textContent = money(cart.length ? grand() : 0);
  const rate = Number(site.pointsPerDollar) || 0;
  $('#pointsHint').textContent = cart.length && rate ? t('earn', { n: Math.floor((subTotal() - disc()) * rate) }) : '';
}
$('#lines').addEventListener('click', e => { const m = e.target.closest('[data-m]'), p = e.target.closest('[data-p]'); if (m) { const i = +m.dataset.m; if (--cart[i].q < 1) cart.splice(i, 1); } else if (p) cart[+p.dataset.p].q++; else return; save(); renderCart(); });
$('#form').addEventListener('submit', e => { e.preventDefault(); placeOrder(); });

function orderText(id, o) {
  return `New order #${shortId(id)} — ${o.memberId}\n${o.items.map(x => `${x.q}× ${x.name}${x.detail ? ' (' + x.detail + ')' : ''} — ${money(x.price * x.q)}`).join('\n')}\n${o.promo ? `Discount (${o.promo}): -${money(o.discount)}\n` : ''}${o.deliveryFee ? `Delivery: ${money(o.deliveryFee)}\n` : ''}Total: ${money(o.total)}\nPayment: ${o.payment === 'whish' ? 'Whish' + (o.whishRef ? ' (ref ' + o.whishRef + ')' : '') : 'Cash'}\n${o.mode}${o.area ? ': ' + o.area : ''}${o.address ? ', ' + o.address : ''}${o.location ? '\nLocation: ' + o.location : ''}\nName: ${o.name} · ${o.phone}${o.notes ? '\nNotes: ' + o.notes : ''}`;
}
async function placeOrder() {
  if (!cart.length) return toast(t('addFirst'));
  if (!openState(site).open) return toast(t('closedNow'));
  if (mode === 'Delivery') {
    if (!areaSel()) return toast(t('errArea'));
    if (!$('#addr').value.trim()) return toast(t('errAddr'));
    if (site.delivery?.minOrder && subTotal() < site.delivery.minOrder) return toast(t('minOrder', { n: money(site.delivery.minOrder) }));
  }
  if (!user || !me) { afterLogin = placeOrder; openLogin(); return; }
  if (needEmail()) { goVerify(); return; }
  const btn = $('#placeBtn'); btn.disabled = true;
  try {
    const o = {
      uid: user.uid, memberId: me.memberId || '', name: me.name, phone: me.phone,
      items: cart.map(x => ({ name: x.name, nameAr: x.nameAr, detail: x.detail, detailAr: x.detailAr, price: x.price, q: x.q, ref: x.ref || null })),
      subtotal: Math.round(subTotal() * 100) / 100, deliveryFee: fee(), total: grand(), mode, ...(promo ? { promo: promo.code, discount: disc() } : {}),
      area: mode === 'Delivery' ? en(areaSel().name) : '', address: mode === 'Delivery' ? $('#addr').value.trim() : '', location: mode === 'Delivery' && pin ? mapUrl(pin) : '',
      payment: pay, whishRef: pay === 'whish' && $('#whishRef') ? $('#whishRef').value.trim() : '', paid: false,
      notes: $('#notes').value.trim(), status: 'new', pointsAwarded: false, createdAt: serverTimestamp()
    };
    const ref = await addDoc(collection(db, 'orders'), o);
    placedHere[ref.id] = Date.now(); lastPlaced = ref.id; tickEdit();
    if (mode === 'Delivery' && !$('#saveAddrBox').hidden && $('#saveAddr').checked) {
      const a = { id: newId(), label: $('#saveLabel').value.trim().slice(0, 30) || tx(areaSel().name).slice(0, 30), area: o.area, details: o.address.slice(0, 200), ...(pin || {}) };
      try { await saveAddrs([...myAddrs(), a]); chosenAddr = a.id; $('#saveAddr').checked = false; $('#saveLabel').value = ''; } catch (err) { toast(errMsg(err)); }
    }
    cart = []; promo = null; $('#promoIn').value = ''; save(); renderCart(); $('#notes').value = '';
    $('#sentText').textContent = t('sentText', { id: shortId(ref.id), t: money(o.total) });
    const pm = site.payments || {};
    $('#sentPay').hidden = pay !== 'whish';
    if (pay === 'whish') $('#sentPay').textContent = t('whishPay', { t: money(o.total), n: pm.whishNumber || '', name: pm.whishName || '', id: shortId(ref.id) });
    $('#sentWa').href = `https://wa.me/${waNum()}?text=${encodeURIComponent(orderText(ref.id, o))}`;
    $('#sentWa').hidden = site.sendOrdersToWhatsApp === false || !waNum();
    $('#sent').classList.add('on');
  } catch (err) { toast(errMsg(err)); }
  btn.disabled = !openState(site).open;
}

/* ---------- login / register ---------- */
const authTab = x => { document.querySelectorAll('[data-auth]').forEach(y => y.setAttribute('aria-pressed', y.dataset.auth === x)); $('#fLogin').hidden = x !== 'login'; $('#fReg').hidden = x !== 'register'; $('#fReset').hidden = x !== 'reset'; if (x === 'reset') { $('#rsStep1').hidden = false; $('#rsStep2').hidden = true; $('#rsPhone').value = $('#lPhone').value; } $('#loginErr').textContent = ''; };
function openLogin(tab = 'login') { authTab(tab); $('#login').classList.add('on'); setTimeout(() => (tab === 'login' ? $('#lPhone') : $('#rName')).focus(), 50); }
document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target === s || e.target.closest('[data-close]')) { s.classList.remove('on'); if (s.id === 'sent') location.hash = 'account'; } }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.sheet.on').forEach(s => s.classList.remove('on')); });
document.querySelectorAll('[data-auth]').forEach(x => x.addEventListener('click', () => authTab(x.dataset.auth)));
$('#toReset').addEventListener('click', e => { e.preventDefault(); authTab('reset'); $('#rsPhone').focus(); });
$('#rsBack').addEventListener('click', e => { e.preventDefault(); authTab('login'); });
$('#rsSend').addEventListener('click', async e => {
  $('#loginErr').textContent = ''; e.target.disabled = true;
  try { const r = await resetPassword('send', { phone: $('#rsPhone').value }); $('#rsSentTo').textContent = t('rsSent', { e: (r && r.email) || '' }); $('#rsStep1').hidden = true; $('#rsStep2').hidden = false; $('#rsCode').focus(); }
  catch (err) { $('#loginErr').textContent = errMsg(err); }
  e.target.disabled = false;
});
$('#fReset').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  const pw = $('#rsPw').value; if (pw.length < 6) return $('#loginErr').textContent = t('errPw');
  busy(e.target, true);
  try { await resetPassword('confirm', { phone: $('#rsPhone').value, code: $('#rsCode').value, password: pw }); await login($('#rsPhone').value, pw); $('#rsPw').value = $('#rsCode').value = ''; toast(t('rsDone')); }
  catch (err) { $('#loginErr').textContent = errMsg(err); }
  busy(e.target, false);
});
$('#lShow').addEventListener('change', e => { $('#lPw').type = e.target.checked ? 'text' : 'password'; });
$('#termsLink').addEventListener('click', e => { e.preventDefault(); $('#termsText').hidden = !$('#termsText').hidden; });
$('#acctBtn').addEventListener('click', () => user ? (location.hash = 'account') : openLogin());
const busy = (form, on) => form.querySelectorAll('button').forEach(x => x.disabled = on);
const refFromUrl = (new URLSearchParams(location.search).get('ref') || (location.hash.match(/^#ref-(.+)$/) || [])[1] || '').toUpperCase();
if (refFromUrl) { $('#rRef').value = refFromUrl; setTimeout(() => { if (!user) openLogin('register'); }, 800); }
$('#fLogin').addEventListener('submit', async e => {
  e.preventDefault(); busy(e.target, true); $('#loginErr').textContent = '';
  try { await login($('#lPhone').value, $('#lPw').value); $('#lPw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); }
  busy(e.target, false);
});
$('#fReg').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  const name = $('#rName').value.trim(), pw = $('#rPw').value, d = $('#rBday').value;
  if (!name) return $('#loginErr').textContent = t('errName');
  if (pw.length < 6) return $('#loginErr').textContent = t('errPw');
  if (!$('#rTerms').checked) return $('#loginErr').textContent = t('errTerms');
  busy(e.target, true);
  try { await register({ phone: $('#rPhone').value, password: pw, name, birthday: d ? d.slice(5) : '', referredBy: $('#rRef').value.trim().toUpperCase().replace(/\s/g, '') }); $('#rPw').value = ''; } catch (err) { $('#loginErr').textContent = errMsg(err); }
  busy(e.target, false);
});

let reviewed = new Set(), hist = [], minePending = [];
onAuthStateChanged(auth, u => {
  user = u; watchNotifs(); resyncPush(savePushSub); $('#staffBox').hidden = true; if (u) rpc('pos_me').then(r => { if (r && r.staff && user === u) { $('#staffBox').hidden = false; $('#adminLink').hidden = !r.admin; } }).catch(() => {}); subs.splice(0).forEach(f => f()); me = null; hist = []; minePending = []; chosenAddr = null; pin = null; addrEdit = null;
  $('#account').hidden = !u; renderShell(); renderCommunity(true); renderFeed();
  if (!u) return;
  let first = true;
  subs.push(onSnapshot(doc(db, 'customers', u.uid), s => {
    me = s.data(); if (!me) return; renderAccount(); renderCommunity(); renderCheckout(); renderShell();
    if (first) { first = false; if ($('#login').classList.contains('on')) { $('#login').classList.remove('on'); toast(t('welcomeName', { n: me.name })); if (afterLogin) { const f = afterLogin; afterLogin = null; setTimeout(f, 200); } } }
  }));
  subs.push(onSnapshot(query(collection(db, 'orders'), where('uid', '==', u.uid), orderBy('createdAt', 'desc'), limit(20)), s => renderHistory(s.docs.map(d => ({ id: d.id, ...d.data() })))));
  subs.push(onSnapshot(query(collection(db, 'posts'), where('uid', '==', u.uid), where('status', '==', 'pending')), s => { minePending = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFeed(); }));
  subs.push(onSnapshot(query(collection(db, 'feedback'), where('uid', '==', u.uid)), s => { reviewed = new Set(s.docs.map(d => d.id)); renderReview(); }));
});
$('#logout').addEventListener('click', () => signOut(auth));
$('#pwSave').addEventListener('click', async () => { try { await changePassword($('#pwOld').value, $('#pwNew').value); $('#pwOld').value = $('#pwNew').value = ''; toast(t('pwChanged')); } catch (e) { toast(errMsg(e)); } });

/* ---------- account ---------- */
let qrFor = '';
function renderAccount() {
  if (!me) return;
  $('#mName').textContent = me.name || ''; $('#mId').textContent = me.memberId || t('idSoon'); $('#mPts').textContent = me.points || 0;
  const rewards = (site.rewards || []).slice().sort((a, c) => a.points - c.points);
  const next = rewards.find(r => r.points > (me.points || 0));
  $('#mNext').textContent = next ? t('moreTo', { n: next.points - (me.points || 0), r: tx(next.label) }) : (rewards.length ? t('claimAny') : '');
  $('#mBar').style.width = next ? Math.min(100, ((me.points || 0) / next.points) * 100) + '%' : '100%';
  $('#rewards').innerHTML = rewards.length ? rewards.map(r => `<div class="line"><div class="t"><b>${esc(tx(r.label))}</b></div><span class="pill ${(me.points || 0) >= r.points ? 'ready' : ''}">${r.points} ${t('points')}</span></div>`).join('') : `<div class="empty">${t('noRewards')}</div>`;
  const yr = new Date().getFullYear(), bo = site.birthdayOffer;
  $('#bday').innerHTML = me.birthday === todayMMDD() && bo && me.birthdayUsedYear !== yr ? `<div class="card combo" style="margin-top:16px"><b>${esc(L(bo, 'title'))}</b><div class="flav">${esc(L(bo, 'desc'))}</div></div>` : '';
  const rf = site.referral;
  if (rf && rf.enabled && me.memberId) {
    const url = location.origin + location.pathname + '?ref=' + me.memberId;
    const msg = t('inviteMsg', { b: rf.newPoints, c: me.memberId, u: url });
    $('#inviteBox').innerHTML = `<div class="card" style="margin-top:16px"><b>${t('invite')}</b><div class="flav">${t('inviteTxt', { a: rf.referrerPoints, b: rf.newPoints })}</div><div class="id" style="font-size:22px;color:var(--gold)" dir="ltr">${esc(me.memberId)}</div><a class="btn small" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${t('shareWa')}</a></div>`;
  } else $('#inviteBox').innerHTML = '';
  renderAddrBook();
  renderEmail();
  if (window.QRCode && me.memberId && qrFor !== me.memberId) { qrFor = me.memberId; $('#mQr').innerHTML = ''; new window.QRCode($('#mQr'), { text: me.memberId, width: 120, height: 120 }); }
  renderReview();
}
/* ---------- change an order during its first 60 seconds (server checks the time too) ---------- */
const placedHere = {}; let lastPlaced = null, editTimer = null;
const editLeft = o => { if (!o || o.status !== 'new' || o.source === 'pos' || o.source === 'counter') return 0; const at = placedHere[o.id] || o.placedAt || (o.createdAt && o.createdAt.toDate ? o.createdAt.toDate().getTime() : 0); return at ? Math.max(0, Math.ceil(60 - (Date.now() - at) / 1000)) : 0; };
function tickEdit() {
  clearInterval(editTimer); editTimer = null;
  const step = () => {
    const sentLeft = lastPlaced ? Math.max(0, Math.ceil(60 - (Date.now() - placedHere[lastPlaced]) / 1000)) : 0, st = (hist.find(x => x.id === lastPlaced) || {}).status;
    $('#sentEdit').hidden = !(sentLeft > 0 && (!st || st === 'new')); if (!$('#sentEdit').hidden) $('#sentEdit').textContent = t('editBtn', { s: sentLeft });
    let expired = false;
    document.querySelectorAll('#history [data-ed]').forEach(btn => { const left = editLeft(hist.find(x => x.id === btn.dataset.ed)); if (left > 0) btn.textContent = t('editBtn', { s: left }); else expired = true; });
    if (expired) renderHistory(hist);
    if (!hist.some(o => editLeft(o) > 0) && !sentLeft) { clearInterval(editTimer); editTimer = null; }
  };
  step(); editTimer = setInterval(step, 1000);
}
$('#sentEdit').addEventListener('click', () => lastPlaced && editOrder(lastPlaced));
async function editOrder(id) {
  try {
    const o = await rpc('customer_edit_order', { p_id: id });
    cart = (o.items || []).map(x => ({ name: x.name, nameAr: x.nameAr || x.name, detail: x.detail || '', detailAr: x.detailAr || x.detail || '', price: x.price, q: x.q, ref: x.ref || null }));
    mode = o.mode === 'Delivery' ? 'Delivery' : 'Pickup'; pay = o.payment || 'cash'; renderCheckout();
    if (mode === 'Delivery') { chosenAddr = 'new'; const i = areaIdx(o.area); $('#area').value = i ? String(i) : ''; $('#addr').value = o.address || ''; const m = String(o.location || '').match(/q=(-?[\d.]+),(-?[\d.]+)/); pin = m ? { lat: +m[1], lng: +m[2] } : null; renderCheckout(); }
    $('#notes').value = o.notes || ''; promo = null; $('#promoIn').value = o.promo || '';
    save(); renderCart(); if (o.promo) checkPromo(o.promo, true);
    lastPlaced = null; $('#sentEdit').hidden = true; $('#sent').classList.remove('on'); location.hash = 'order'; toast(t('editOpen'));
  } catch (err) { toast(errMsg(err)); tickEdit(); }
}
function renderHistory(list) {
  hist = list || [];
  $('#history').innerHTML = hist.length ? hist.map((o, i) => `<div class="line"><div class="t"><b>#${shortId(o.id)} · ${money(o.total)}</b> <span class="pill ${esc(o.status)}">${t('st_' + o.status)}</span><small>${o.createdAt ? o.createdAt.toDate().toLocaleString(AR() ? 'ar-LB' : undefined) : t('justNow')} · ${o.items.map(x => `${x.q}× ${esc(AR() ? x.nameAr || x.name : x.name)}`).join(AR() ? '، ' : ', ')}</small></div>${editLeft(o) > 0 ? `<button class="btn small" type="button" data-ed="${esc(o.id)}">${t('editBtn', { s: editLeft(o) })}</button>` : `<button class="btn ghost small" type="button" data-re="${i}">${t('reorder')}</button>`}</div>`).join('') : `<div class="empty">${t('noOrders')}</div>`;
  renderReview();
  if (!editTimer && hist.some(o => editLeft(o) > 0)) tickEdit();
}
$('#history').addEventListener('click', e => { const ed = e.target.closest('[data-ed]'); if (ed) return editOrder(ed.dataset.ed); const r = e.target.closest('[data-re]'); if (!r) return; hist[+r.dataset.re].items.forEach(x => { for (let k = 0; k < x.q; k++) add({ name: x.name, nameAr: x.nameAr || x.name, detail: x.detail, detailAr: x.detailAr || x.detail, price: x.price }); }); location.hash = 'order'; });



/* ---------- notifications (bell inbox + phone alerts) ---------- */
let notifs = [], notifUnsub = null, notifFirst = true;
const NSEEN = 'crunchiNotifSeen';
try { if (!localStorage.getItem(NSEEN)) localStorage.setItem(NSEEN, String(Date.now())); } catch (e) {} // first visit: older history counts as read
const nTs = n => (n.createdAt && n.createdAt.toDate ? n.createdAt.toDate().getTime() : 0);
const seenAt = () => { try { return Number(localStorage.getItem(NSEEN)) || 0; } catch (e) { return 0; } };
const N_ICON = { item: '🆕', offer: '🏷️', post: '💬', approved: '✅', points: '⭐', order: '🛎', stock: '📦', orderStatus: '🧾', rate: '⭐', promo: '💛', review: '📝' };
function watchNotifs() {
  if (notifUnsub) notifUnsub(); notifFirst = true;
  notifUnsub = onSnapshot(query(collection(db, 'notifications'), where('uid', 'in', user ? ['all', user.uid] : ['all']), orderBy('createdAt', 'desc'), limit(30)), s => {
    const list = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if (!notifFirst) { const known = new Set(notifs.map(n => n.id)); const fresh = list.find(n => !known.has(n.id)); if (fresh) toast((N_ICON[fresh.type] || '🔔') + ' ' + (AR() ? fresh.titleAr || fresh.title : fresh.title)); }
    notifFirst = false;
    notifs = list; renderBell();
  });
}
function renderBell() {
  const since = seenAt(), unread = notifs.filter(n => nTs(n) > since).length;
  $('#bellCount').hidden = !unread; $('#bellCount').textContent = unread > 9 ? '9+' : unread;
  if (!$('#notifs').classList.contains('on')) return;
  $('#notifList').innerHTML = notifs.length ? notifs.map(n => `<button type="button" class="nf ${nTs(n) > since ? 'unread' : ''}" data-link="${esc(n.link || '')}"><span class="i">${N_ICON[n.type] || '🔔'}</span><span><b>${esc(AR() ? n.titleAr || n.title : n.title)}</b><small>${esc(AR() ? n.bodyAr || n.body : n.body || '')}</small><small>${n.createdAt ? n.createdAt.toDate().toLocaleString(AR() ? 'ar-LB' : undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''}</small></span></button>`).join('') : `<div class="empty">${t('noNotifs')}</div>`;
}
async function renderPushBox() {
  const st = await pushState();
  $('#pushBox').innerHTML = st === 'on' ? `${t('pushOn')} <button type="button" class="btn ghost small" id="pushOff">${t('pushTurnOff')}</button>`
    : st === 'off' ? `${t('pushOff')}<br><button type="button" class="btn small" id="pushOn">${t('pushTurnOn')}</button>`
    : t({ denied: 'pushDenied', 'ios-install': 'pushIos', unsupported: 'pushNo' }[st]);
}
$('#bellBtn').addEventListener('click', () => {
  $('#notifs').classList.add('on'); renderBell(); renderPushBox();
  const top = notifs[0]; if (top) { try { localStorage.setItem(NSEEN, String(Math.max(seenAt(), nTs(top)))); } catch (e) {} }
  setTimeout(() => { $('#bellCount').hidden = true; }, 0);
});
$('#notifList').addEventListener('click', e => {
  const b = e.target.closest('[data-link]'); if (!b) return; const l = b.dataset.link; $('#notifs').classList.remove('on');
  if (/^admin\.html/.test(l)) location.href = l; else if (/^#[\w-]*$/.test(l)) location.hash = l.slice(1);
});
$('#pushBox').addEventListener('click', async e => {
  try {
    if (e.target.id === 'pushOn') { e.target.disabled = true; await turnOnPush(savePushSub); toast(t('pushDone')); }
    if (e.target.id === 'pushOff') { await turnOffPush(removePushSub); }
  } catch (err) { toast(err.message === 'denied' ? t('pushDenied') : errMsg(err)); }
  renderPushBox();
});
setInterval(renderShell, 60000); // flip the order button open/closed on time

/* ---------- saved addresses ---------- */
const myAddrs = () => (me && Array.isArray(me.addresses) ? me.addresses : []);
const mapUrl = p => `https://maps.google.com/?q=${p.lat},${p.lng}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const areaIdx = name => (site.delivery?.areas || []).findIndex(x => en(x.name) === name) + 1;
const areaName = name => { const a = (site.delivery?.areas || []).find(x => en(x.name) === name); return a ? tx(a.name) : name; };
const saveAddrs = list => updateDoc(doc(db, 'customers', user.uid), { addresses: list });
function applyAddr(a) { chosenAddr = a.id; const i = areaIdx(a.area); $('#area').value = i ? String(i) : ''; $('#addr').value = a.details || ''; pin = a.lat != null ? { lat: a.lat, lng: a.lng } : null; }
function detach() { if (chosenAddr && chosenAddr !== 'new') { chosenAddr = 'new'; renderCheckout(); } }
function pinHtml(p, pre) {
  return p ? `<span>${t('locPinned')}</span> <a href="${mapUrl(p)}" target="_blank" rel="noopener">${t('viewMap')}</a> <button type="button" class="btn ghost small" id="${pre}Unpin">${t('removePin')}</button>`
    : `<button type="button" class="btn ghost small" id="${pre}Pin">${t('useLoc')}</button>`;
}
function locate(btn) {
  return new Promise(res => {
    if (!navigator.geolocation) { toast(t('locErr')); return res(null); }
    const old = btn.textContent; btn.disabled = true; btn.textContent = t('locing');
    navigator.geolocation.getCurrentPosition(
      p => { btn.disabled = false; btn.textContent = old; res({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5 }); },
      () => { btn.disabled = false; btn.textContent = old; toast(t('locErr')); res(null); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}
function renderAddrBook() {
  const box = $('#addrBook'); if (!box || !me) return;
  const list = myAddrs(), areas = site.delivery?.areas || [];
  if (addrEdit) {
    const a = addrEdit === 'new' ? {} : list.find(x => x.id === addrEdit) || {};
    if ($('#abForm')) return; // keep what the customer is typing
    box.innerHTML = `<div class="card" style="margin-top:16px" id="abForm"><b>${addrEdit === 'new' ? t('addAddr').replace('+ ', '') : t('aEdit')}</b>
      <label for="abLabel">${t('addrLabel')}</label><input id="abLabel" maxlength="30" value="${esc(a.label || '')}" placeholder="${esc(t('addrLabelPh'))}">
      ${areas.length ? `<label for="abArea">${t('area')}</label><select id="abArea"><option value="">${t('chooseArea')}</option>${areas.map(x => `<option value="${esc(en(x.name))}"${en(x.name) === a.area ? ' selected' : ''}>${esc(tx(x.name))}</option>`).join('')}</select>` : ''}
      <label for="abDetails">${t('address')}</label><textarea id="abDetails" rows="2" maxlength="200" placeholder="${esc(t('addrPh'))}">${esc(a.details || '')}</textarea>
      <div class="pinrow" id="abPinRow">${pinHtml(draftPin, 'ab')}</div>
      <div style="display:flex;gap:8px;margin-top:12px"><button type="button" class="btn small" id="abSave">${t('aSave')}</button><button type="button" class="btn ghost small" id="abCancel">${t('aCancel')}</button></div></div>`;
    return;
  }
  box.innerHTML = `<h3 style="margin:24px 0 6px">${t('myAddrs')}</h3>` + (list.length ? list.map((a, i) => `<div class="line" style="flex-wrap:wrap"><div class="t" style="flex:1 1 100%"><b>${a.lat != null ? '📍 ' : ''}${esc(a.label)}</b>${i === 0 ? ` <span class="pill ready">${t('dflt')}</span>` : ''}<small>${a.area ? esc(areaName(a.area)) + ' · ' : ''}${esc(a.details)}</small></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;width:100%;justify-content:flex-end">${i ? `<button class="btn ghost small" type="button" data-adf="${esc(a.id)}">${t('makeDefault')}</button>` : ''}<button class="btn ghost small" type="button" data-ae="${esc(a.id)}">${t('aEdit')}</button><button class="btn ghost small" type="button" data-ad="${esc(a.id)}" aria-label="${t('aDel')}">${t('aDel')}</button></div></div>`).join('') : `<div class="empty">${t('noAddrs')}</div>`)
    + (list.length < 10 ? `<button class="btn ghost small" type="button" id="abAdd" style="margin-top:8px">${t('addAddr')}</button>` : '');
}
$('#addrBook').addEventListener('click', async e => {
  const id = x => e.target.closest('[' + x + ']')?.getAttribute(x);
  const list = myAddrs();
  if (e.target.id === 'abAdd') { addrEdit = 'new'; draftPin = null; renderAddrBook(); $('#abLabel').focus(); return; }
  if (id('data-ae')) { const a = list.find(x => x.id === id('data-ae')); addrEdit = a.id; draftPin = a.lat != null ? { lat: a.lat, lng: a.lng } : null; renderAddrBook(); return; }
  if (e.target.id === 'abCancel') { addrEdit = null; $('#addrBook').innerHTML = ''; renderAddrBook(); return; }
  if (e.target.id === 'abPin') { const p = await locate(e.target); if (p) { draftPin = p; $('#abPinRow').innerHTML = pinHtml(draftPin, 'ab'); } return; }
  if (e.target.id === 'abUnpin') { draftPin = null; $('#abPinRow').innerHTML = pinHtml(null, 'ab'); return; }
  try {
    if (e.target.id === 'abSave') {
      const label = $('#abLabel').value.trim(), details = $('#abDetails').value.trim(), area = $('#abArea') ? $('#abArea').value : '';
      if (!label) return toast(t('errLabel'));
      if ($('#abArea') && !area) return toast(t('errArea'));
      if (!details) return toast(t('errAddr'));
      const a = { id: addrEdit === 'new' ? newId() : addrEdit, label, area, details, ...(draftPin || {}) };
      if (addrEdit === 'new' && list.length >= 10) return toast(t('maxAddrs'));
      e.target.disabled = true;
      await saveAddrs(addrEdit === 'new' ? [...list, a] : list.map(x => (x.id === a.id ? a : x)));
      if (chosenAddr === a.id) applyAddr(a);
      addrEdit = null; $('#addrBook').innerHTML = ''; renderAddrBook(); toast(t('addrSaved')); return;
    }
    if (id('data-adf')) { const a = list.find(x => x.id === id('data-adf')); await saveAddrs([a, ...list.filter(x => x !== a)]); return; }
    if (id('data-ad')) { if (!confirm(t('delAddrQ'))) return; await saveAddrs(list.filter(x => x.id !== id('data-ad'))); toast(t('addrDeleted')); }
  } catch (err) { toast(errMsg(err)); e.target.disabled = false; }
});

/* ---------- email verification (optional, or required before ordering) ---------- */
let emStep = 'email', emChanging = false;
const needEmail = () => !!(site.requireEmail && site.emailVerifyEnabled && me && !me.emailVerified);
function goVerify() { toast(t('emNeedTxt')); location.hash = 'account'; setTimeout(() => { const i = $('#emIn') || $('#emCodeIn'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } }, 400); }
function renderEmail() {
  const box = $('#emailBox'); if (!box || !me) return;
  const n = Number(site.emailBonusPoints) || 0;
  if (!site.emailVerifyEnabled) { box.innerHTML = ''; return; }
  if (me.emailVerified && !emChanging) { box.innerHTML = `<p class="note">✓ ${esc(t('emVerified', { e: me.email }))} · <a href="#" id="emChange" style="color:var(--gold)">${t('emChange')}</a></p>`; return; }
  if (box.dataset.step === emStep && box.innerHTML) return;
  box.dataset.step = emStep;
  box.innerHTML = `<div class="card" style="margin-top:16px"><b>${t('emTitle', { n })}</b><div class="flav">${t('emTxt', { n })}</div>
  ${emStep === 'email' ? `<label for="emIn" style="margin:0">${t('emLabel')}</label><input id="emIn" type="email" autocomplete="email" dir="ltr" value="${esc(me.email || '')}"><button class="btn small" type="button" id="emSend">${t('emSend')}</button>`
  : `<label for="emCodeIn" style="margin:0">${t('emCode')}</label><input id="emCodeIn" inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr"><div class="acts"><button class="btn small" type="button" id="emOk">${t('emConfirm')}</button><button class="btn ghost small" type="button" id="emBack">${t('emChange')}</button></div>`}</div>`;
}
$('#account').addEventListener('click', async e => {
  if (e.target.id === 'emChange') { e.preventDefault(); emChanging = true; emStep = 'email'; $('#emailBox').innerHTML = ''; renderEmail(); return; }
  if (e.target.id === 'emBack') { emStep = 'email'; renderEmail(); return; }
  if (e.target.id === 'emSend') { e.target.disabled = true; try { await emailVerify('send', { email: $('#emIn').value }); emStep = 'code'; renderEmail(); toast(t('emSent')); } catch (err) { toast(errMsg(err)); e.target.disabled = false; } return; }
  if (e.target.id === 'emOk') { e.target.disabled = true; try { const r = await emailVerify('confirm', { code: $('#emCodeIn').value }); emChanging = false; emStep = 'email'; $('#emailBox').innerHTML = ''; if (me) me.emailVerified = true; renderShell(); toast(t('emDone', { n: (r && r.bonus) || 0 })); if (site.requireEmail && cart.length) setTimeout(() => { location.hash = 'order'; }, 1200); } catch (err) { toast(errMsg(err)); e.target.disabled = false; } }
});

/* ---------- review requests ---------- */
let rateFor = null; // order id from a "rate your order" notification (#rate-<id>)
function rateLink() { const m = location.hash.match(/^#rate-([\w-]+)$/); if (!m) return; rateFor = m[1]; history.replaceState(null, '', '#account'); document.getElementById('account')?.scrollIntoView(); if (typeof renderReview === 'function' && hist.length) renderReview(); }
window.addEventListener('hashchange', rateLink); setTimeout(rateLink, 0);
let rv = 0; let skipped = []; try { skipped = JSON.parse(localStorage.getItem('crunchiSkipReview') || '[]'); } catch (e) {}
function renderReview() {
  if (rateFor && hist.length) { const f = hist.find(x => x.id === rateFor); if (f && reviewed.has(f.id)) { toast(t('alreadyRated')); rateFor = null; } }
  const o = (rateFor && hist.find(x => x.id === rateFor && x.status === 'completed' && !reviewed.has(x.id))) || hist.find(x => x.status === 'completed' && !reviewed.has(x.id) && !skipped.includes(x.id) && x.createdAt && Date.now() - x.createdAt.toDate().getTime() < 14 * 864e5);
  if (o && o.id === rateFor) { rateFor = null; setTimeout(() => { const b = $('#reviewBox'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300); }
  if (!o) { $('#reviewBox').innerHTML = ''; return; }
  if ($('#reviewBox').dataset.for === o.id && $('#rvText')) return;
  $('#reviewBox').dataset.for = o.id; rv = 0;
  $('#reviewBox').innerHTML = `<div class="card combo" style="margin:16px 0"><b>${t('rateTitle', { id: shortId(o.id) })}</b><div class="flav">${t('pickStars')}</div>
  <div class="chips" id="rvStars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="chip" data-rv="${n}" aria-pressed="false" aria-label="${n}/5" style="background:var(--dark);color:var(--gold)">${'★'.repeat(n)}</button>`).join('')}</div>
  <label for="rvText" style="margin:0">${t('rateText')}</label><textarea id="rvText" rows="2" maxlength="1000" style="background:#fff;color:#111"></textarea>
  ${site.communityEnabled !== false ? `<label class="check" style="margin:0"><input type="checkbox" id="rvShare" checked> ${t('shareCom')}</label>` : ''}
  <div class="acts"><button class="btn" type="button" id="rvSend" data-oid="${o.id}">${t('send')}</button><button class="btn ghost small" type="button" id="rvSkip" data-oid="${o.id}" style="color:var(--dark);border-color:var(--dark)">✕</button></div></div>`;
}
$('#reviewBox').addEventListener('click', async e => {
  const s = e.target.closest('[data-rv]'); if (s) { rv = +s.dataset.rv; document.querySelectorAll('[data-rv]').forEach(x => { const on = +x.dataset.rv === rv; x.setAttribute('aria-pressed', on); x.style.background = on ? '#fff' : 'var(--dark)'; }); return; }
  if (e.target.id === 'rvSkip') { skipped.push(e.target.dataset.oid); try { localStorage.setItem('crunchiSkipReview', JSON.stringify(skipped)); } catch (err) {} renderReview(); return; }
  if (e.target.id === 'rvSend') {
    if (!rv) return toast(t('pickStars'));
    const oid = e.target.dataset.oid, text = $('#rvText').value.trim(), share = $('#rvShare') && $('#rvShare').checked; e.target.disabled = true;
    try {
      await setDoc(doc(db, 'feedback', oid), { uid: user.uid, orderId: oid, name: me.name, memberId: me.memberId || '', rating: rv, text, createdAt: serverTimestamp() });
      if (share) await addDoc(collection(db, 'posts'), { uid: user.uid, name: me.name, memberId: me.memberId || '', official: false, pinned: false, status: site.communityApproval !== false ? 'pending' : 'published', text, photo: '', rating: rv, likes: [], commentCount: 0, offerId: '', award: '', createdAt: serverTimestamp() });
      toast(t('thanksReview'));
    } catch (err) { toast(errMsg(err)); e.target.disabled = false; }
  }
});

/* ---------- community ---------- */
let posts = [], openComments = new Set(), commentSubs = {}, comments = {}, rating = 0, postPhoto = '';
onSnapshot(query(collection(db, 'posts'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limit(60)), s => { posts = s.docs.map(d => ({ id: d.id, ...d.data() })); renderFeed(); });
function renderCommunity(force) {
  const on = site.communityEnabled !== false; $('#community').hidden = !on; if (!on) return;
  $('#cTitle').textContent = L(site, 'communityTitle') || t('community'); $('#cIntro').textContent = L(site, 'communityIntro');
  if (!user || !me) { $('#composer').innerHTML = `<div class="card"><b>${t('join')}</b><div class="flav">${t('joinTxt')}</div><button class="btn" type="button" data-join>${t('loginOrReg')}</button></div>`; return; }
  if ($('#cText') && !force) return;
  const keep = $('#cText') ? $('#cText').value : '';
  $('#composer').innerHTML = `<div class="card"><b>${t('shareMoment')}</b>
  <label for="cText" style="margin:0">${t('whatHad')}</label><textarea id="cText" rows="4" maxlength="1000"></textarea>
  <div><div style="font-size:14px;font-weight:600;margin-bottom:6px">${t('rating')}</div><div class="chips" id="cStars">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="chip" data-star="${n}" aria-pressed="${rating === n}" aria-label="${n}/5">${'★'.repeat(n)}</button>`).join('')}</div></div>
  <label for="cPhoto" style="margin:0">${t('addPhoto')}</label><input id="cPhoto" type="file" accept="image/*"><img id="cPrev" alt="" ${postPhoto ? `src="${esc(postPhoto)}"` : 'hidden'} style="max-width:100%;border-radius:12px">
  <button class="btn" type="button" id="cPost">${t('post')}</button>
  <div class="note" style="margin:0">${site.communityApproval !== false ? t('approvalNote') : t('kindNote')}</div></div>`;
  $('#cText').value = keep;
}
$('#composer').addEventListener('click', async e => {
  if (e.target.closest('[data-join]')) return openLogin('register');
  const st = e.target.closest('[data-star]'); if (st) { rating = rating === +st.dataset.star ? 0 : +st.dataset.star; document.querySelectorAll('[data-star]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.star === rating)); return; }
  if (e.target.id === 'cPost') {
    const text = $('#cText').value.trim(); if (!text && !postPhoto) return toast(t('writeOrPhoto'));
    e.target.disabled = true;
    try {
      const pending = site.communityApproval !== false;
      await addDoc(collection(db, 'posts'), { uid: user.uid, name: me.name, memberId: me.memberId || '', official: false, pinned: false, status: pending ? 'pending' : 'published', text, photo: postPhoto, rating, likes: [], commentCount: 0, offerId: '', award: '', createdAt: serverTimestamp() });
      $('#cText').value = ''; rating = 0; postPhoto = ''; renderCommunity(true);
      toast(pending ? t('thanksPending') : t('posted'));
    } catch (err) { toast(errMsg(err)); e.target.disabled = false; }
  }
});
$('#composer').addEventListener('change', async e => {
  if (e.target.id !== 'cPhoto' || !e.target.files[0]) return;
  toast(t('addingPhoto')); try { postPhoto = await uploadPhoto(e.target.files[0], 'posts'); $('#cPrev').src = postPhoto; $('#cPrev').hidden = false; } catch (err) { toast(errMsg(err)); }
});
function postCard(p) {
  const liked = user && (p.likes || []).includes(user.uid);
  const offer = p.offerId ? offers.find(o => o.id === p.offerId) : null;
  return `<article class="card post${p.official ? ' official' : ''}">
  <div class="row" style="align-items:center;justify-content:flex-start;gap:10px"><span class="avatar">${esc((p.name || '?').slice(0, 1).toUpperCase())}</span><div style="flex:1"><b style="font-size:16px">${esc(p.name)}</b> ${p.official ? '<span class="pill new">Crunchi</span>' : ''}<div class="flav" style="font-size:13px">${p.pinned ? t('pinned') + ' · ' : ''}${ago(p.createdAt ? p.createdAt.toDate() : null)}${p.status === 'pending' ? ' · ' + t('waiting') : ''}</div></div></div>
  ${p.award ? `<div><span class="badge">★ ${esc(p.award)}</span></div>` : ''}
  ${stars(p.rating)}${p.text ? `<div style="white-space:pre-line">${esc(p.text)}</div>` : ''}
  ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" style="width:100%;margin:0;border-radius:12px;aspect-ratio:auto">` : ''}
  ${offer ? `<button class="btn" type="button" data-poffer="${esc(offer.id)}">${t('add')}: ${esc(tx(offer.title))} · ${money(offer.price)}</button>` : ''}
  ${p.status === 'published' ? `<div class="acts"><button class="btn ghost small" type="button" data-like="${p.id}" aria-pressed="${!!liked}">${liked ? '♥' : '♡'} ${(p.likes || []).length}</button><button class="btn ghost small" type="button" data-cm="${p.id}" aria-expanded="${openComments.has(p.id)}">${t('comments')} ${p.commentCount || 0}</button></div>
  ${openComments.has(p.id) ? `<div class="comments">${(comments[p.id] || []).map(c => `<div class="line" style="padding:8px 0"><div class="t"><b style="font-size:14px">${esc(c.name)}</b>${c.official ? ' <span class="pill new">Crunchi</span>' : ''}<div style="white-space:pre-line">${esc(c.text)}</div></div></div>`).join('') || `<div class="note">${t('noComments')}</div>`}
  ${user && me ? `<form class="acts" data-cform="${p.id}" style="margin-top:8px"><label class="sr" for="ci-${p.id}">${t('writeComment')}</label><input id="ci-${p.id}" maxlength="500" placeholder="${t('writeComment')}" style="flex:1"><button class="btn small" type="submit">${t('send')}</button></form>` : `<button class="btn ghost small" type="button" data-join>${t('loginComment')}</button>`}</div>` : ''}` : ''}
  </article>`;
}
function renderFeed() {
  const list = [...minePending, ...posts.filter(p => p.pinned), ...posts.filter(p => !p.pinned)];
  $('#feed').innerHTML = list.length ? list.map(postCard).join('') : `<div class="empty">${t('noPosts')}</div>`;
}
$('#feed').addEventListener('click', async e => {
  if (e.target.closest('[data-join]')) return openLogin('register');
  const po = e.target.closest('[data-poffer]'); if (po) return addOffer(po.dataset.poffer);
  const lk = e.target.closest('[data-like]');
  if (lk) { if (!user || !me) return openLogin('register'); const p = posts.find(x => x.id === lk.dataset.like); const liked = (p.likes || []).includes(user.uid); try { await updateDoc(doc(db, 'posts', p.id), { likes: liked ? arrayRemove(user.uid) : arrayUnion(user.uid) }); } catch (err) { toast(errMsg(err)); } return; }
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

render();
try { if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
