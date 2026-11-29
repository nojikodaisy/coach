// Coach — service worker
// Stratégie : réseau d'abord pour les fichiers de l'appli (chaque mise à jour poussée
// sur GitHub arrive au prochain lancement), cache en secours quand il n'y a pas de réseau.
// Changer VERSION vide les anciens caches (utile si on supprime ou renomme des fichiers).
const VERSION = 'coach-v1';
const SHELL = ['./', 'index.html', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png', 'icons/favicon-64.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) e.respondWith(networkFirst(req));
  else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    // 4 s max : sur un parcours avec mauvais réseau, on ne fait pas attendre.
    const res = await Promise.race([
      fetch(req, { cache: 'no-cache' }),
      new Promise((_, no) => setTimeout(no, 4000))
    ]);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' && await cache.match('./'))
      || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const fresh = fetch(req).then(res => { cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || fresh;
}

// Boutons de la notification (Pause / Reprendre / Suivant) → on transmet à la page.
self.addEventListener('notificationclick', e => {
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (e.action) { wins.forEach(w => w.postMessage({ cmd: e.action })); return; }
    if (wins.length) return wins[0].focus();
    return self.clients.openWindow('./');
  })());
});
