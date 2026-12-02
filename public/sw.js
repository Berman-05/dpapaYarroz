const PREFIJO_CACHE = 'paches-gestion-';
const CACHE = PREFIJO_CACHE + 'v1';
const SIN_CONEXION = '/sin-conexion.html';
const RECURSOS_APP = [
  '/',
  '/index.html',
  '/styles.css',
  '/db.js',
  '/validacion.js',
  '/interfaz.js',
  '/instalar.js',
  '/excel.js',
  '/app.js',
  '/vendor/write-excel-file.min.js',
  '/manifest.webmanifest',
  '/icons/paches-180.png',
  '/icons/paches-192.png',
  '/icons/paches-512.png',
  SIN_CONEXION,
];

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(
      RECURSOS_APP.map(url =>
        cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
      )
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(
      nombres
        .filter(nombre => nombre.startsWith(PREFIJO_CACHE) && nombre !== CACHE)
        .map(nombre => caches.delete(nombre))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    evento.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const respuesta = await fetch(request);
        if (respuesta.ok) cache.put('/index.html', respuesta.clone()).catch(() => {});
        return respuesta;
      } catch {
        return (await cache.match('/index.html')) || (await cache.match('/')) || (await cache.match(SIN_CONEXION)) || Response.error();
      }
    })());
    return;
  }

  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const enCache = await cache.match(request);
    const peticionRed = fetch(request)
      .then((respuesta) => {
        if (respuesta.ok) cache.put(request, respuesta.clone()).catch(() => {});
        return respuesta;
      })
      .catch(() => null);

    return enCache || (await peticionRed) || Response.error();
  })());
});
