// Crunchi mini games: something to do while waiting for an order.
// Everything runs on the phone; best scores stay on the device (nothing is sent to the database).
import { t, lang } from './i18n.js';

const $ = s => document.querySelector(s);
const BEST = 'crunchiGameBest';
const best = () => { try { return JSON.parse(localStorage.getItem(BEST) || '{}'); } catch (e) { return {}; } };
const setBest = (k, v) => { try { const b = best(); b[k] = v; localStorage.setItem(BEST, JSON.stringify(b)); } catch (e) {} };
const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

const GAMES = [
  { id: 'catch', icon: '🍓', lower: false },
  { id: 'stack', icon: '🥞', lower: false },
  { id: 'match', icon: '🍫', lower: true }
];

let current = null; // the running game: { id, stop() }
let shopName = 'Crunchi';

/* ---------- section on the page ---------- */
export function renderGames(site = {}) {
  const sec = $('#games'); if (!sec) return;
  shopName = site.shopName || 'Crunchi';
  sec.hidden = site.gamesEnabled === false; if (sec.hidden) return;
  $('#gTitle').textContent = t('games'); $('#gSub').textContent = t('gamesSub');
  const b = best();
  $('#gameGrid').innerHTML = GAMES.map(g => `<div class="card game">
    <div class="gicon" aria-hidden="true">${g.icon}</div>
    <b>${t('g_' + g.id)}</b><div class="flav">${t('g_' + g.id + 'Desc')}</div>
    <div class="gbest">${b[g.id] != null ? t('gBest', { n: b[g.id] }) : t('gNoBest')}</div>
    <button type="button" class="btn" data-game="${g.id}">${t('gPlay')}</button></div>`).join('');
}

/* ---------- full-screen player ---------- */
function openGame(id) {
  const g = GAMES.find(x => x.id === id); if (!g) return;
  close(true);
  $('#gameName').textContent = t('g_' + id);
  $('#gameSheet').classList.add('on'); document.body.style.overflow = 'hidden';
  $('#gameEnd').hidden = true; $('#gameHud').innerHTML = '';
  const stage = $('#gameStage'); stage.innerHTML = '';
  current = { id, ...(id === 'catch' ? catchGame(stage) : id === 'stack' ? stackGame(stage) : matchGame(stage)) };
}
function close(quiet) {
  if (current) { current.stop(); current = null; }
  if (!quiet) { $('#gameSheet').classList.remove('on'); document.body.style.overflow = ''; renderGames({ shopName, gamesEnabled: true }); }
}
function hud(html) { $('#gameHud').innerHTML = html; }
function finish(id, score) {
  if (!current || current.id !== id) return;
  const g = GAMES.find(x => x.id === id), b = best()[id];
  const isBest = b == null || (g.lower ? score < b : score > b);
  if (isBest && (score > 0 || g.lower)) setBest(id, score);
  const url = location.origin + location.pathname + '#games';
  const msg = t('gShareMsg', { s: score, g: t('g_' + id), shop: shopName, u: url });
  $('#gameEnd').hidden = false;
  $('#gameEnd').innerHTML = `<div class="gend">
    <div class="gbig">${score}</div><div>${t(g.lower ? 'gMovesLbl' : 'gScoreLbl')}</div>
    <div class="gnew">${isBest && (score > 0 || g.lower) ? t('gNew') : t('gBest', { n: best()[id] ?? score })}</div>
    <button type="button" class="btn" id="gAgain" style="width:100%">${t('gAgain')}</button>
    <a class="btn ghost" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" style="width:100%">${t('gShare')}</a>
    <button type="button" class="btn ghost small" id="gMenu">${t('gHungry')}</button></div>`;
}

/* a canvas that fills the stage, sharp on phone screens */
function canvasIn(stage) {
  const c = document.createElement('canvas'); stage.appendChild(c);
  const ctx = c.getContext('2d');
  const size = () => { const r = stage.getBoundingClientRect(); const d = window.devicePixelRatio || 1; c.width = r.width * d; c.height = r.height * d; c.style.width = r.width + 'px'; c.style.height = r.height + 'px'; ctx.setTransform(d, 0, 0, d, 0, 0); return { W: r.width, H: r.height }; };
  return { c, ctx, size };
}
function loop(step) {
  let raf = 0, last = 0, on = true;
  const f = now => { if (!on) return; const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now; step(dt); raf = requestAnimationFrame(f); };
  raf = requestAnimationFrame(f);
  return () => { on = false; cancelAnimationFrame(raf); };
}

/* ---------- 1. Topping Rush: catch the toppings, dodge the chillies ---------- */
function catchGame(stage) {
  const { c, ctx, size } = canvasIn(stage); let { W, H } = size();
  const GOOD = ['🍓', '🍫', '🍌', '🍪', '🥜', '🍒', '🥥', '🍯'];
  let px = W / 2, items = [], score = 0, lives = 3, time = 0, spawn = 0, over = false, flash = 0, started = false;
  const pw = () => Math.min(110, W * 0.28), py = () => H - 46;
  const show = () => hud(`<span>${t('gScoreLbl')}: <b>${score}</b></span><span aria-label="${lives}">${'❤️'.repeat(lives)}${'🤍'.repeat(3 - lives)}</span>`);
  const move = e => { const r = c.getBoundingClientRect(); px = Math.max(pw() / 2, Math.min(W - pw() / 2, e.clientX - r.left)); if (!started) started = true; };
  c.addEventListener('pointerdown', move); c.addEventListener('pointermove', move);
  const key = e => { if (e.key === 'ArrowLeft') px -= 30; if (e.key === 'ArrowRight') px += 30; px = Math.max(pw() / 2, Math.min(W - pw() / 2, px)); started = true; };
  document.addEventListener('keydown', key);
  const onResize = () => ({ W, H } = size()); window.addEventListener('resize', onResize);
  show();
  const stop = loop(dt => {
    ctx.clearRect(0, 0, W, H);
    if (!started) { tip(ctx, W, H, t('gCatchTip')); drawPlate(); return; }
    if (!over) {
      time += dt; spawn -= dt;
      if (spawn <= 0) {
        spawn = Math.max(0.32, 0.85 - time * 0.012);
        const r = Math.random(), kind = r < Math.min(0.28, 0.12 + time * 0.003) ? 'bad' : r > 0.95 ? 'star' : 'good';
        items.push({ x: 20 + Math.random() * (W - 40), y: -20, v: Math.min(430, 130 + time * 5) * (0.85 + Math.random() * 0.3), kind, e: kind === 'bad' ? '🌶️' : kind === 'star' ? '⭐' : GOOD[Math.floor(Math.random() * GOOD.length)] });
      }
      for (const it of items) {
        it.y += it.v * dt;
        if (!it.done && it.y > py() - 18 && it.y < py() + 10 && Math.abs(it.x - px) < pw() / 2 + 6) {
          it.done = true;
          if (it.kind === 'bad') { lives--; flash = 0.35; if (navigator.vibrate) navigator.vibrate(80); if (lives <= 0) { over = true; setTimeout(() => finish('catch', score), 500); } }
          else score += it.kind === 'star' ? 5 : 1;
          show();
        }
      }
      items = items.filter(it => !it.done && it.y < H + 30);
    }
    ctx.font = '30px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const it of items) ctx.fillText(it.e, it.x, it.y);
    drawPlate();
    if (flash > 0) { flash -= dt; ctx.fillStyle = `rgba(255,80,80,${flash})`; ctx.fillRect(0, 0, W, H); }
  });
  function drawPlate() {
    const w = pw(), y = py();
    ctx.fillStyle = '#E7B36A'; ctx.beginPath(); ctx.ellipse(px, y + 8, w / 2, 14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#C98A3D'; ctx.beginPath(); ctx.ellipse(px, y + 4, w / 2 - 8, 8, 0, 0, Math.PI * 2); ctx.fill();
  }
  return { stop: () => { stop(); document.removeEventListener('keydown', key); window.removeEventListener('resize', onResize); } };
}

/* ---------- 2. Pancake Stack: tap to drop, build the tallest stack ---------- */
function stackGame(stage) {
  const { c, ctx, size } = canvasIn(stage); let { W, H } = size();
  const BH = 22, COLORS = ['#E9B872', '#D9A05B', '#F0C98A'];
  let stack = [], cur = null, dir = 1, speed = 150, over = false, cam = 0, msg = '', msgT = 0, started = false, falling = [];
  const base = () => ({ x: W / 2 - Math.min(150, W * 0.42) / 2, w: Math.min(150, W * 0.42) });
  stack.push(base());
  const next = () => { const top = stack[stack.length - 1]; cur = { x: dir > 0 ? -top.w : W, w: top.w }; };
  const show = () => hud(`<span>${t('gScoreLbl')}: <b>${stack.length - 1}</b></span>`);
  next(); show();
  const drop = () => {
    if (over) return; if (!started) { started = true; return; }
    const top = stack[stack.length - 1]; const left = Math.max(cur.x, top.x), right = Math.min(cur.x + cur.w, top.x + top.w);
    if (right - left <= 0) { over = true; falling.push({ ...cur, y: stack.length, vy: 0 }); cur = null; if (navigator.vibrate) navigator.vibrate(120); setTimeout(() => finish('stack', stack.length - 1), 700); return; }
    if (Math.abs(cur.x - top.x) < 5) { stack.push({ x: top.x, w: top.w }); msg = t('gPerfect'); msgT = 0.8; if (navigator.vibrate) navigator.vibrate(20); }
    else { const cutX = cur.x < top.x ? cur.x : right, cutW = cur.w - (right - left); falling.push({ x: cutX, w: cutW, y: stack.length, vy: 0 }); stack.push({ x: left, w: right - left }); }
    speed = Math.min(380, speed + 9); dir = -dir; next(); show();
  };
  c.addEventListener('pointerdown', drop);
  const key = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); drop(); } };
  document.addEventListener('keydown', key);
  const onResize = () => ({ W, H } = size()); window.addEventListener('resize', onResize);
  const yOf = i => H - 40 - (i + 1) * BH + cam;
  const stop = loop(dt => {
    ctx.clearRect(0, 0, W, H);
    const want = Math.max(0, (stack.length + 1) * BH - H * 0.55); cam += (want - cam) * Math.min(1, dt * 6);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(W / 2, H - 34 + cam, Math.min(120, W * 0.36), 10, 0, 0, Math.PI * 2); ctx.fill();
    stack.forEach((b, i) => cake(b.x, yOf(i), b.w, i));
    if (cur && started && !over) { cur.x += dir * speed * dt; if (cur.x + cur.w > W + 10) dir = -1; if (cur.x < -10 - (stack.length < 2 ? 0 : 0)) dir = 1; cake(cur.x, yOf(stack.length), cur.w, stack.length); }
    else if (cur && !started) cake(W / 2 - cur.w / 2, yOf(stack.length), cur.w, stack.length);
    for (const f of falling) { f.vy += 900 * dt; f.dy = (f.dy || 0) + f.vy * dt; cake(f.x, yOf(f.y) + f.dy, f.w, f.y); }
    falling = falling.filter(f => yOf(f.y) + f.dy < H + 40);
    if (!started) tip(ctx, W, H, t('gStackTip'));
    if (msgT > 0) { msgT -= dt; ctx.globalAlpha = Math.min(1, msgT * 2); ctx.fillStyle = '#F2C230'; ctx.font = '800 22px Inter, Cairo, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(msg, W / 2, 60); ctx.globalAlpha = 1; }
  });
  function cake(x, y, w, i) {
    ctx.fillStyle = COLORS[i % 3]; rr(ctx, x, y, w, BH - 3, 9); ctx.fill();
    ctx.fillStyle = 'rgba(120,60,10,.35)'; ctx.fillRect(x + 6, y + BH - 8, Math.max(0, w - 12), 3);
    if (i === stack.length - 1 && i > 0 && !over) { ctx.fillStyle = '#5B2E0E'; rr(ctx, x + w * 0.2, y - 2, w * 0.6, 6, 3); ctx.fill(); }
  }
  return { stop: () => { stop(); document.removeEventListener('keydown', key); window.removeEventListener('resize', onResize); } };
}

/* ---------- 3. Flavor Match: find the pairs in as few moves as you can ---------- */
function matchGame(stage) {
  const pool = ['🍓', '🍫', '🍌', '🍪', '🥜', '🍒', '🥥', '☕'];
  const deck = [...pool, ...pool].map((e, i) => ({ e, i, open: false, done: false })).sort(() => Math.random() - 0.5);
  let first = null, lock = false, moves = 0, found = 0, t0 = 0, tick = 0;
  stage.innerHTML = `<div class="mgrid">${deck.map((d, k) => `<button type="button" class="mcard" data-k="${k}" aria-label="${t('gCard')} ${k + 1}"><span>${d.e}</span></button>`).join('')}</div>`;
  const show = () => { const s = t0 ? Math.floor((Date.now() - t0) / 1000) : 0; hud(`<span>${t('gMovesLbl')}: <b>${moves}</b></span><span>⏱ ${s}s</span><span>${found}/8</span>`); };
  show();
  const el = k => stage.querySelector(`[data-k="${k}"]`);
  const onClick = e => {
    const b = e.target.closest('[data-k]'); if (!b || lock) return; const k = +b.dataset.k, d = deck[k]; if (d.open || d.done) return;
    if (!t0) { t0 = Date.now(); tick = setInterval(show, 1000); }
    d.open = true; b.classList.add('open');
    if (first == null) { first = k; return; }
    moves++; const a = deck[first];
    if (a.e === d.e) { a.done = d.done = true; el(first).classList.add('done'); b.classList.add('done'); found++; first = null; if (navigator.vibrate) navigator.vibrate(15);
      if (found === 8) { clearInterval(tick); show(); setTimeout(() => finish('match', moves), 600); } }
    else { lock = true; const f = first; first = null; setTimeout(() => { a.open = d.open = false; el(f).classList.remove('open'); b.classList.remove('open'); lock = false; }, reduced() ? 500 : 800); }
    show();
  };
  stage.addEventListener('click', onClick);
  return { stop: () => { clearInterval(tick); stage.removeEventListener('click', onClick); } };
}

/* ---------- drawing helpers ---------- */
function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function tip(ctx, W, H, text) {
  ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, W / 2 - 140, H * 0.38 - 30, 280, 60, 16); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `700 16px ${lang === 'ar' ? 'Cairo' : 'Inter'}, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, W / 2, H * 0.38);
}

/* ---------- wiring ---------- */
document.addEventListener('click', e => {
  const p = e.target.closest('[data-game]'); if (p) return openGame(p.dataset.game);
  if (e.target.closest('#gameClose')) return close();
  if (e.target.id === 'gAgain' && current) return openGame(current.id);
  if (e.target.id === 'gMenu') { close(); const b = $('#build'), o = $('#offers'); location.hash = b && !b.hidden ? 'build' : o && !o.hidden ? 'offers' : 'order'; }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && current) close(); });
