const CACHE_NAME = 'dih-agents-v153';
const SHARE_CACHE_NAME = 'dih-share-target-temp';
const SHARE_TTL_MS = 30 * 60 * 1000;
const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './dih-tools.js',
  './office.js',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './changelog.json',
  './token-optimizer.js'
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
});

async function pruneExpiredShareCache() {
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const metaRes = await cache.match('./__share_target__/meta.json');
    if (!metaRes) {
      const keys = await cache.keys();
      if (keys.length > 0) await caches.delete(SHARE_CACHE_NAME);
      return;
    }
    const meta = await metaRes.json().catch(() => null);
    const createdAt = Number(meta?.createdAt || 0);
    if (!createdAt || (Date.now() - createdAt) > SHARE_TTL_MS) {
      await caches.delete(SHARE_CACHE_NAME);
    }
  } catch {
    // ignore cleanup errors
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== SHARE_CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      ),
      pruneExpiredShareCache()
    ]).then(() => self.clients.claim())
  );
});

async function handleShareTargetPost(request) {
  try {
    const formData = await request.formData();
    const title = String(formData.get('share_title') || '').trim();
    const text = String(formData.get('share_text') || '').trim();
    const url = String(formData.get('share_url') || '').trim();
    const MAX_SHARE_FILES = 5;
    const MAX_SHARE_FILE_BYTES = 15 * 1024 * 1024;
    const ALLOWED_MIME_RE = /^(image|audio|video|text)\/|^application\/pdf$/i;
    const mediaEntries = formData.getAll('media')
      .filter((item) => {
        if (!item || typeof item !== 'object' || typeof item.arrayBuffer !== 'function') return false;
        if (item.size <= 0 || item.size > MAX_SHARE_FILE_BYTES) return false;
        return ALLOWED_MIME_RE.test(String(item.type || ''));
      })
      .slice(0, MAX_SHARE_FILES);

    // Sem arquivos: redireciona direto com query params limpos
    if (mediaEntries.length === 0) {
      const qs = new URLSearchParams();
      if (title) qs.set('share_title', title);
      if (text) qs.set('share_text', text);
      if (url) qs.set('share_url', url);
      const target = qs.toString() ? `./?${qs.toString()}` : './';
      return Response.redirect(target, 303);
    }

    // Com arquivos: grava temporariamente no Cache API e redireciona com ?shared=1
    const cache = await caches.open(SHARE_CACHE_NAME);
    const oldKeys = await cache.keys();
    await Promise.all(oldKeys.map((k) => cache.delete(k)));

    const filesMeta = [];
    for (let i = 0; i < mediaEntries.length; i++) {
      const file = mediaEntries[i];
      const fileKey = `./__share_target__/file-${i}`;
      const fileName = file.name || `arquivo-${i + 1}`;
      const fileType = file.type || 'application/octet-stream';
      const buf = await file.arrayBuffer();
      await cache.put(
        fileKey,
        new Response(buf, {
          headers: {
            'Content-Type': fileType,
            'X-Share-File-Name': encodeURIComponent(fileName),
            'X-Share-File-Size': String(file.size || buf.byteLength)
          }
        })
      );
      filesMeta.push({ key: fileKey, name: fileName, type: fileType, size: file.size || buf.byteLength });
    }

    await cache.put(
      './__share_target__/meta.json',
      new Response(JSON.stringify({ title, text, url, files: filesMeta, createdAt: Date.now() }), {
        headers: { 'Content-Type': 'application/json' }
      })
    );

    return Response.redirect('./?shared=1', 303);
  } catch (err) {
    console.warn('[SW ShareTarget] Erro ao processar POST:', err);
    return Response.redirect('./', 303);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never cache external API calls (e.g., Gemini REST API)
  if (url.origin !== self.location.origin) return;

  // Intercept Web Share Target POST multipart/form-data
  if (request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShareTargetPost(request));
    return;
  }

  if (request.method !== 'GET') return;

  // Never persist share_target payloads in the static cache
  const isShareQuery =
    url.searchParams.has('share_text') ||
    url.searchParams.has('share_url') ||
    url.searchParams.has('share_title') ||
    url.searchParams.has('shared');
  if (isShareQuery) {
    event.respondWith(
      fetch(request).catch(() => (request.mode === 'navigate' ? caches.match('./index.html', { cacheName: CACHE_NAME }) : Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: CACHE_NAME }).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => (request.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
    })
  );
});
