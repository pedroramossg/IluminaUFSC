const CACHE_NAME = 'ilumina-ufsc-shell-v2';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.svg',
  '/icons/icon-192.png',
  '/icons/apple-touch-icon-180.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_URLS)).catch(() => {})
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only cache strict same-origin shell/assets; never intercept external tile/API traffic
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('/index.html', clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((res) => {
          if (res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone)).catch(() => {});
          }
          return res;
        })
    )
  );
});

self.addEventListener('push', (event) => {
  let title = 'Ilumina UFSC';
  let body = 'Nova atualização de segurança no Campus Trindade.';
  let tag = 'ilumina-ufsc-notification';
  let url = '/';

  if (event.data) {
    try {
      const payload = event.data.json();
      if (payload && typeof payload === 'object') {
        if (typeof payload.title === 'string' && payload.title.trim()) {
          title = payload.title;
        }
        if (typeof payload.body === 'string' && payload.body.trim()) {
          body = payload.body;
        }
        if (typeof payload.tag === 'string' && payload.tag.trim()) {
          tag = payload.tag;
        }
        const candidateUrl =
          typeof payload.url === 'string'
            ? payload.url
            : typeof payload.data?.url === 'string'
              ? payload.data.url
              : null;
        if (candidateUrl && candidateUrl.trim()) {
          try {
            const parsed = new URL(candidateUrl, self.location.origin);
            if (parsed.origin === self.location.origin) {
              url = parsed.pathname + parsed.search + parsed.hash;
            }
          } catch {
            // Keep default same-origin root
          }
        }
      }
    } catch {
      const text = event.data.text();
      if (text && text.trim()) {
        body = text;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      data: { url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = event.notification.data?.url || '/';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url === targetUrl && 'focus' in client) {
            return client.focus();
          }
        }
        for (const client of windowClients) {
          try {
            if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
              if (targetPath !== '/' && typeof client.navigate === 'function') {
                return client
                  .navigate(targetUrl)
                  .then((navigated) => (navigated ? navigated.focus() : client.focus()))
                  .catch(() => client.focus());
              }
              return client.focus();
            }
          } catch {
            // Skip invalid client URL
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
