// Shared setup + helpers for the customer app and the admin panel.
// Uses the real Firebase backend when js/config.js is filled in, otherwise a demo that runs on this device.
import { DEMO, auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, adminSetPassword, uploadPhoto, emailVerify, resetPassword, savePushSub, removePushSub, rpc } from './backend.js';
export { DEMO, auth, db, fs, onAuthStateChanged, signOut, register, login, changePassword, adminSetPassword, uploadPhoto, emailVerify, resetPassword, savePushSub, removePushSub, rpc };
export { normPhone } from './util.js';

// Admins are listed in the admins collection (rules check the same list).
export const isAdmin = async uid => !!uid && (await fs.getDoc(fs.doc(db, 'admins', uid))).exists();
export const shortId = id => String(id || '').slice(-5).toUpperCase();
export const ago = d => { if (!d) return 'just now'; const s = (Date.now() - d.getTime()) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 604800) return Math.floor(s / 86400) + ' d ago'; return d.toLocaleDateString(); };
export const stars = n => n ? '<span class="stars" aria-label="' + n + ' out of 5 stars">' + '★'.repeat(n) + '<span style="opacity:.3">' + '★'.repeat(5 - n) + '</span></span>' : '';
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
export const STATUS = { new: 'Received', preparing: 'Preparing', ready: 'Ready', out: 'Out for delivery', completed: 'Completed', cancelled: 'Cancelled' };

if (DEMO && !document.getElementById('demoBar')) {
  const d = document.createElement('div'); d.id = 'demoBar';
  d.style.cssText = 'background:#FFE9A8;color:#3A2A00;font:600 13px Inter,sans-serif;text-align:center;padding:6px 12px';
  const onAdmin = location.pathname.endsWith('admin.html');
  d.innerHTML = 'Demo mode: everything is saved on this device only. ' + (onAdmin ? '<a href="index.html" style="color:#3A2A00">Open the customer app</a>' : '<a href="admin.html" style="color:#3A2A00">Open the admin panel</a>');
  document.body.prepend(d);
}

// Opening hours (Beirut time). schedule.days[0..6] = Sunday..Saturday, times "HH:MM"; a close time at or before the open time means after midnight.
const mins = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const fmtTime = (s, ar) => { const v = mins(s) % 1440, h = Math.floor(v / 60), m = v % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? (ar ? 'ص' : 'AM') : (ar ? 'م' : 'PM')}`; };
export function openState(site) {
  if (site.open === false) return { open: false, paused: true };
  const sc = site.schedule; if (!sc || !sc.auto || !Array.isArray(sc.days)) return { open: true };
  // Beirut wall-clock time without parsing a date string (iPhone Safari can't parse "12/1/2026, 3:45 PM")
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Beirut', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const cur = (Number(parts.hour) % 24) * 60 + Number(parts.minute), dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  const win = d => { const s = mins(d.open); let e = mins(d.close); if (e <= s) e += 1440; return [s, e]; };
  const today = sc.days[dow], prev = sc.days[(dow + 6) % 7];
  if (today && !today.closed) { const [s, e] = win(today); if (cur >= s && cur < e) return { open: true, until: today.close }; }
  if (prev && !prev.closed) { const [, e] = win(prev); if (e > 1440 && cur < e - 1440) return { open: true, until: prev.close }; }
  for (let k = 0; k < 8; k++) { const d = sc.days[(dow + k) % 7]; if (d && !d.closed && (k > 0 || mins(d.open) > cur)) return { open: false, nextDay: k, nextDow: (dow + k) % 7, at: d.open }; }
  return { open: false };
}
