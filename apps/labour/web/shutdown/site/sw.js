/*
 * Kill switch for the Fern Labour PWA.
 *
 * Installed copies of the app registered a Workbox service worker at /sw.js that serves the
 * whole app from its cache. Browsers re-fetch /sw.js on every navigation, find this file
 * instead, and install it. It takes over at once, deletes every cache the old worker made,
 * unregisters itself and reloads open windows, which then load the closed page from the
 * network. It has no fetch handler, so it never serves anything itself.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const windows = await self.clients.matchAll({ type: 'window' });
      windows.forEach((client) => client.navigate(client.url));
    })()
  );
});
