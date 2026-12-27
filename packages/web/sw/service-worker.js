/*
 * Mode hors ligne : la coque de l'application (page, scripts, styles, polices, icônes) reste disponible sans
 * réseau. Les données de jeu ne sont jamais mises en cache : l'API, les connexions temps réel et toute requête
 * autre que GET passent toujours par le réseau. Sans connexion, une partie reste impossible ; l'application
 * s'ouvre et explique pourquoi.
 *
 * __SW_VERSION__ est remplacé à chaque build (voir vite.config.ts) : un nouveau build installe un nouveau
 * service worker, qui purge les caches de la version précédente.
 */

const CACHE_PREFIX = 'partyhub-shell-';
const CACHE = CACHE_PREFIX + '__SW_VERSION__';
const SHELL_PATHS = ['/', '/manifest.webmanifest', '/icons/icon.svg'];
const STATIC_PREFIXES = ['/assets/', '/fonts/', '/icons/', '/menus/', '/game-backgrounds/'];
// Le certificat se télécharge par une navigation : gardé comme « page », il reviendrait à chaque ouverture du site.
const NEVER_CACHED_PREFIXES = ['/api', '/socket.io', '/certificat'];
/**
 * Page de secours, quand rien ne se charge. Le service worker se retire en même temps : la page suivante passe
 * directement par le navigateur, qui peut alors montrer son avertissement de certificat.
 */
const OFFLINE_PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PartyHub</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#14122e;color:#eceae3;font:18px/1.5 system-ui,sans-serif}
main{max-width:26rem;padding:1.5rem}a{display:block;margin:.8rem 0;padding:.9rem;border-radius:12px;background:#ffd23f;color:#14122e;font-weight:700;text-align:center;text-decoration:none}
a.b{background:none;color:#eceae3;border:2px solid #eceae3}</style></head><body><main>
<h1>PartyHub ne répond pas</h1><p>Vérifiez que ce téléphone est sur le même Wi-Fi que le serveur.</p>
<p>C’est la première fois ? Installez d’abord le certificat : si le navigateur affiche un avertissement, continuez quand même.</p>
<a href="">Réessayer</a><a class="b" href="/certificat">Installer le certificat</a></main></body></html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL_PATHS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER_CACHED_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  if (SHELL_PATHS.includes(url.pathname) || STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(staleWhileRevalidate(event));
  }
});

/** Seule une vraie page HTML peut servir de page d'accueil hors connexion. */
function isPage(response) {
  return Boolean(response) && response.ok && /^text\/html/i.test(response.headers.get('content-type') || '');
}

/** La page d'accueil vient du réseau quand il répond (pour charger la dernière version), sinon du cache. */
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (isPage(response)) cache.put('/', response.clone());
    return response;
  } catch {
    const cached = await cache.match('/');
    if (isPage(cached)) return cached;
    await self.registration.unregister().catch(() => undefined);
    return new Response(OFFLINE_PAGE, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

/** Fichiers statiques : la copie du cache sert tout de suite, et le réseau la rafraîchit en arrière-plan. */
async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request);
  const refresh = fetch(event.request).then((response) => {
    if (response.ok) cache.put(event.request, response.clone());
    return response;
  });
  event.waitUntil(refresh.catch(() => undefined));
  return cached || refresh;
}
