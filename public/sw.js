// Offline shell for the Crunchi app. Only caches this site's own files;
// menu, orders and login always come live from Firebase.
const CACHE = 'crunchi-v10';
const FILES = ['./', './index.html', './css/style.css', './js/app.js', './js/fb.js', './js/config.js', './js/backend.js', './js/util.js', './js/i18n.js', './js/demo.js', './js/defaults.js', './js/live.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
