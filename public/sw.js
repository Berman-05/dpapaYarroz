const PREFIJO_CACHE = 'paches-tienda-';
const CACHE = PREFIJO_CACHE + 'v4';
const SIN_CONEXION = '/sin-conexion.html';
const PAGINAS = new Set(['/', '/index.html', '/tienda', '/tienda/', '/admin', '/admin.html']);

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(SIN_CONEXION, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter(nombre => nombre.startsWith(PREFIJO_CACHE) && nombre !== CACHE).map(nombre => caches.delete(nombre)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const { request } = evento;
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin) return;
  if (!PAGINAS.has(url.pathname)) return;

  evento.respondWith((async () => {
    try {
      return await fetch(request);
    } catch {
      const cache = await caches.open(CACHE);
      return await cache.match(SIN_CONEXION) || Response.error();
    }
  })());
});
