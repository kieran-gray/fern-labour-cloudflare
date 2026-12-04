/*
 * Runs on the closed page. It removes what the app left on the device: any service worker
 * still registered (if sw.js has not yet run), its caches, and the app's local storage and
 * IndexedDB, which held the offline queue and cached labour and contraction data.
 */
(async () => {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
    if ('caches' in self) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    localStorage.clear();
    sessionStorage.clear();
    // indexedDB.databases() is missing in some older browsers; there the data is left in place.
    if (indexedDB.databases) {
      const databases = await indexedDB.databases();
      databases.forEach(({ name }) => name && indexedDB.deleteDatabase(name));
    }
  } catch {
    // Best effort: the page reads the same whether or not this finishes.
  }
})();
