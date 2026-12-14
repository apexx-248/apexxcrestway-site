/* APEXXCRESTWAY Progressive Web App & Background Web Push Service Worker */
const SW_VERSION = 'apexx-pwa-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      return cached || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
    })
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'APEXXCRESTWAY',
    body: 'You have a new update on your account.',
    url: '/dashboard',
    tag: 'apexx-notify-' + Date.now()
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch (_) {
      payload.body = event.data.text() || payload.body;
    }
  }

  const showPromise = self.registration.showNotification(payload.title || 'APEXXCRESTWAY', {
    body: payload.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag || 'apexx-notify',
    renotify: true,
    silent: false,
    vibrate: [180, 80, 180],
    data: {
      url: payload.url || '/dashboard',
      kind: payload.kind || 'general',
      threadEmail: payload.threadEmail || null
    }
  });

  const broadcastPromise = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
    for (const client of windowClients) {
      client.postMessage({ type: 'APEXX_PUSH_RECEIVED', payload });
    }
  });

  event.waitUntil(Promise.all([showPromise, broadcastPromise]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/dashboard';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          client.postMessage({
            type: 'APEXX_NOTIFICATION_CLICK',
            data: event.notification.data || { url: targetUrl }
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
