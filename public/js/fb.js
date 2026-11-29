// Shared setup + helpers for the customer app and the admin panel.
// Uses the real Firebase backend when js/config.js is filled in, otherwise a demo that runs on this device.
import { DEMO, auth, db, fs, onAuthStateChanged, signOut, sendCode, verifyCode, uploadPhoto } from './backend.js';
export { DEMO, auth, db, fs, onAuthStateChanged, signOut, sendCode, verifyCode, uploadPhoto };
export * from './defaults.js';

export const $ = s => document.querySelector(s);
export const money = n => '$' + (Number(n) || 0).toFixed(2);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let tt;
export const toast = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); };
export const errMsg = e => (e && e.message ? e.message.replace(/^.*?:\s*/, '') : 'Something went wrong.');

export const todayMMDD = () => { const d = new Date(); return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// "Name = 5" lines <-> [{name, price}]
export const parseLines = txt => txt.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, p] = l.split('='); return { name: n.trim(), price: Number((p || '0').trim()) || 0 }; });
export const toLines = arr => (arr || []).map(x => `${x.name} = ${x.price}`).join('\n');
// "S:4, M:4.5" <-> [{label, price}]
export const parseSizes = txt => String(txt || '').split(',').map(s => s.trim()).filter(Boolean).map(s => { const [l, p] = s.split(':'); return { label: l.trim(), price: Number((p || '0').trim()) || 0 }; });
export const toSizes = arr => (arr || []).map(x => `${x.label}:${x.price}`).join(', ');
export const parseList = txt => String(txt || '').split(',').map(s => s.trim()).filter(Boolean);

export const offerLive = o => { const t = new Date().toISOString().slice(0, 10); return o.active && (!o.start || o.start <= t) && (!o.end || o.end >= t); };
export const applyColors = c => { if (!c) return; const r = document.documentElement.style; if (c.bg) r.setProperty('--bg', c.bg); if (c.accent) r.setProperty('--gold', c.accent); };
export const STATUS = { new: 'Received', preparing: 'Preparing', ready: 'Ready', completed: 'Completed', cancelled: 'Cancelled' };

if (DEMO && !document.getElementById('demoBar')) {
  const d = document.createElement('div'); d.id = 'demoBar';
  d.style.cssText = 'background:#FFE9A8;color:#3A2A00;font:600 13px Inter,sans-serif;text-align:center;padding:6px 12px';
  const onAdmin = location.pathname.endsWith('admin.html');
  d.innerHTML = 'Demo mode: data stays on this device; the login code shows on screen. ' + (onAdmin ? '<a href="index.html" style="color:#3A2A00">Open the customer app</a>' : '<a href="admin.html" style="color:#3A2A00">Open the admin panel</a>');
  document.body.prepend(d);
}
