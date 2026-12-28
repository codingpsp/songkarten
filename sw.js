// Hält die App selbst offline bereit. Musik kommt immer frisch von Spotify.
const SPEICHER = 'songkarten-5';
const DATEIEN = ['./', 'index.html', 'style.css', 'app.js', 'player.js', 'konto.js', 'scan.js', 'netz.js', 'runde.js', 'config.js', 'daten/karten.json', 'fremd/jsQR.js', 'fremd/peerjs.min.js', 'fremd/qrcode.js', 'manifest.webmanifest', 'bilder/icon.svg', 'bilder/icon-180.png', 'bilder/icon-192.png', 'bilder/icon-512.png', 'bilder/plakat.svg', 'bilder/logo.svg', 'bilder/sieg.svg', 'bilder/menge.svg', 'bilder/chip.svg', 'schrift/pirata-one.woff2', 'schrift/archivo-narrow-500.woff2', 'schrift/archivo-narrow-700.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(SPEICHER).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('songkarten-') && n !== SPEICHER).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Neueste Fassung aus dem Netz, ohne Netz die gespeicherte.
  e.respondWith(fetch(e.request).then(a => { if (a.ok) { const k = a.clone(); caches.open(SPEICHER).then(c => c.put(e.request, k)); } return a; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(a => a || caches.match('index.html'))));
});
