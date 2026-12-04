// Replaces the service worker of an app that moved off GitHub Pages.
// Installed copies of the old app check this URL for updates; this version
// clears their caches, unregisters itself and reloads open tabs so they
// follow the redirect instead of serving the old bundle forever.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => client.navigate(client.url));
    })()
  );
});
