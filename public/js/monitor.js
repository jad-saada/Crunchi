// Reports unexpected errors to the owner (Admin → Settings → App errors). Never shows anything to the user.
import { DEMO, rpc } from './fb.js';
export const VERSION = 'v32';
const IGNORE = /ResizeObserver|^Script error\.?$|No connection|Failed to fetch|NetworkError|Load failed|network request failed|AbortError|cancelled/i;
export function startMonitor(page) {
  if (DEMO) return;
  let sent = 0;
  const send = (message, source, stack) => {
    message = String(message || '').slice(0, 500);
    if (!message || IGNORE.test(message) || sent >= 5) return; sent++;
    rpc('log_client_error', { p: { message, page, source: String(source || ''), stack: String(stack || ''), ua: navigator.userAgent, version: VERSION } }).catch(() => {});
  };
  window.addEventListener('error', e => { if (e.message) send(e.message, `${(e.filename || '').split('/').pop()}:${e.lineno || ''}:${e.colno || ''}`, e.error && e.error.stack); });
  window.addEventListener('unhandledrejection', e => { const r = e.reason || {}; send(r.message || r, 'promise', r.stack); });
}
