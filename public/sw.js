// Service worker Ceki: menyimpan halaman dan aset agar aplikasi bisa dibuka lagi dari layar utama.
// Permainan tetap butuh koneksi: panggilan /api dan aliran SSE tidak pernah disimpan.
const CACHE = 'ceki-shell-v1';
const SHELL = ['/', '/icon-192.png', '/icon-512.png', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
  self.skipWaiting();
});

// Halaman pertama sering dibuka sebelum service worker aktif, jadi aset build disimpan saat install.
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(SHELL);
  const html = await (await fetch('/', { cache: 'no-store' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
  await cache.addAll(assets);
  // Font dirujuk dari berkas CSS, jadi ikut disimpan.
  const styles = assets.filter((asset) => asset.endsWith('.css'));
  for (const style of styles) {
    const css = await (await fetch(style)).text();
    const fonts = [...css.matchAll(/url\((\/assets\/[^)]+)\)/g)].map((match) => match[1]);
    await cache.addAll(fonts);
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Halaman: coba jaringan dulu supaya selalu memakai versi terbaru, lalu pakai salinan tersimpan.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // Aset yang sudah diberi nama hash dan ikon: pakai salinan tersimpan dulu.
  event.respondWith(
    caches.match(request).then((cached) => cached ?? fetch(request).then((response) => {
      if (response.ok && (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname))) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
