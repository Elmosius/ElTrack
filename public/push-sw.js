self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};

  try {
    const parsed = event.data ? event.data.json() : {};
    payload = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_error) {
    payload = {};
  }

  let url = '/langganan';
  if (typeof payload.url === 'string') {
    try {
      const candidate = new URL(payload.url, self.location.origin);
      if (candidate.origin === self.location.origin) {
        url = `${candidate.pathname}${candidate.search}${candidate.hash}`;
      }
    } catch (_error) {
      url = '/langganan';
    }
  }
  const title = typeof payload.title === 'string' ? payload.title : 'Reminder Langganan';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : 'Ada langganan yang perlu dicek.',
    icon: '/logo192.png',
    badge: '/logo192.png',
    tag: typeof payload.tag === 'string' ? payload.tag : 'langganan-reminder',
    data: { url },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  let targetUrl = new URL('/langganan', self.location.origin).href;
  try {
    const candidate = new URL(event.notification.data?.url || '/langganan', self.location.origin);
    if (candidate.origin === self.location.origin) targetUrl = candidate.href;
  } catch (_error) {
    targetUrl = new URL('/langganan', self.location.origin).href;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const existingClient = clients.find((client) => client.url === targetUrl);

      if (existingClient) {
        return existingClient.focus();
      }

      return self.clients.openWindow(targetUrl);
    }),
  );
});
