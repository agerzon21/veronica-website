/*
 * Service worker for the admin app (Add to Home Screen), scope /admin.
 *
 * PUSH ONLY. It shows notifications and opens the admin when one is tapped,
 * and that is all: there is no fetch handler and no cache, so it can never
 * serve a stale admin or get between the app and the network. Registered by
 * src/utils/adminPush.ts; the server side is api/_push.ts.
 *
 * Served with Cache-Control: no-cache (vercel.json), so a change here reaches
 * phones on their next open.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Vero Admin';
  const options = {
    body: data.body || '',
    icon: data.icon || '/assets/images/admin-icon-192.png',
    badge: '/assets/images/admin-icon-192.png',
    // One notification per conversation: a newer message replaces the older one.
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    data: { url: typeof data.url === 'string' && data.url.startsWith('/admin') ? data.url : '/admin' },
  };
  const work = [self.registration.showNotification(title, options)];
  // The number on the app icon, when the server sent one.
  if (typeof data.badge === 'number' && self.navigator && 'setAppBadge' in self.navigator) {
    work.push(
      (data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge()).catch(() => {}),
    );
  }
  event.waitUntil(Promise.all(work));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/admin';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const admin = windows.find((w) => new URL(w.url).pathname.startsWith('/admin'));
      if (admin) {
        // The open admin handles it in place (src/pages/Admin.tsx), so a
        // half-typed reply elsewhere in the app is not thrown away by a reload.
        admin.postMessage({ type: 'admin-push-open', url });
        try {
          await admin.focus();
        } catch (e) {
          /* focus is best effort */
        }
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
