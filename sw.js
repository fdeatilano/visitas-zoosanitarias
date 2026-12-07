/* Service worker: guarda la app en el dispositivo para funcionar sin conexión.
   Al publicar cambios, incremente CACHE para que los iPad descarguen la nueva versión. */
const CACHE = 'visitas-zoo-v10';
const ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'form-def.js', 'db.js', 'pdf.js', 'sync.js',
  'lib/jspdf.umd.min.js', 'manifest.webmanifest',
  'img/logo.png', 'img/logo.jpg', 'img/icon-180.png', 'img/icon-192.png', 'img/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Google y demás: directo a la red
  // Responde desde la caché al instante (funciona sin conexión) y actualiza en segundo plano:
  // la siguiente vez que se abra la app tendrá la versión nueva.
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(hit => {
      const net = fetch(e.request).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
        return res;
      }).catch(() => hit || caches.match('index.html'));
      return hit || net;
    })
  );
});
