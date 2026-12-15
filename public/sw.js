// ObraFácil: guarda a app (páginas, scripts, estilos, ícones) para abrir sem rede.
// Os dados vêm da base de dados e são guardados pela própria app (src/offline.js).
const CACHE = 'obrafacil-app-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // Supabase, GitHub, etc.: sempre pela rede
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      // Página: tenta a rede (versão mais recente); sem rede usa a guardada
      try { const r = await fetch(req); cache.put('./', r.clone()); return r; } catch { return (await cache.match('./')) ?? Response.error(); }
    }
    // Ficheiros com nome único por versão: primeiro a cache
    const hit = await cache.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok) cache.put(req, r.clone());
    return r;
  })());
});
