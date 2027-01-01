const CACHE_NAME = 'dih-agents-v2.1.1';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './memory.js',
  './media-local.js',
  './docs-local.js',
  './storage-adapter.js',
  './app.js',
  './manifest.json',
  './icons/icon.svg'
];

const STATIC_EXT_REGEX = /\.(?:css|js|svg|png|jpg|jpeg|webp|ico|woff2?)$/i;

function isLocalAiOrBypassRequest(request, url) {
  // Nunca interceptar métodos que não sejam GET (POST /api/chat, /v1/chat/completions, ponte local, etc.)
  if (request.method !== 'GET') return true;

  // Bypass explícito para localhost e 127.0.0.1 em qualquer porta (IA local e dih-bridge)
  if (
    url.hostname === '127.0.0.1' ||
    url.hostname === 'localhost' ||
    url.hostname === '[::1]'
  ) {
    return true;
  }

  // Nunca interceptar requisições cross-origin (ex.: GitHub Pages -> servidor local ou LAN)
  if (url.origin !== self.location.origin) return true;

  // Nunca interceptar o próprio sw.js nem endpoints de API de IA / sync mesmo se proxied na mesma origem
  if (
    url.pathname.endsWith('/sw.js') ||
    url.pathname.includes('/api/') ||
    url.pathname.includes('/v1/') ||
    url.pathname.endsWith('/models') ||
    url.pathname.endsWith('/tags') ||
    url.pathname.endsWith('/sync')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch (_) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  if (isLocalAiOrBypassRequest(request, url)) {
    return;
  }

  // Estratégia Network-First para navegação / páginas HTML / documentos
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match('./index.html')))
    );
    return;
  }

  // Estratégia Cache-First para assets estáticos da mesma origem
  if (STATIC_EXT_REGEX.test(url.pathname) || url.pathname.endsWith('/manifest.json')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // Demais requisições GET da mesma origem: Network-First com fallback para cache
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
