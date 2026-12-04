// Offline shell for the Crunchi app. Only caches this site's own files;
// menu, orders and login always come live from Firebase.
const CACHE = 'crunchi-v37';
const FILES = ['./', './index.html', './css/style.css', './js/app.js', './js/fb.js', './js/config.js', './js/backend.js', './js/util.js', './js/i18n.js', './js/demo.js', './js/defaults.js', './js/live.js', './js/push.js', './js/monitor.js', './js/games.js', './pos.html', './js/pos.js', './js/qr.js', './pos.webmanifest', './admin.html', './js/admin.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('push', e => {
  let n = {}; try { n = e.data ? e.data.json() : {}; } catch (err) { n = { title: e.data && e.data.text() }; }
  const ar = (self.navigator.language || '').startsWith('ar');
  e.waitUntil(self.registration.showNotification((ar && n.titleAr) || n.title || 'Crunchi', {
    body: (ar && n.bodyAr) || n.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: (n.tag === 'order' || n.tag === 'orderStatus') ? undefined : n.tag,
    data: { link: n.link || './' }, renotify: n.tag === 'order'
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.link || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const same = list.find(c => c.url.split('#')[0] === url.split('#')[0]);
    if (same) { same.navigate(url).catch(() => {}); return same.focus(); }
    return self.clients.openWindow(url);
  }));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // The database library comes from a CDN at a pinned version: keep a copy so the counter opens without internet.
  if (u.hostname === 'cdn.jsdelivr.net') { e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }))); return; }
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
