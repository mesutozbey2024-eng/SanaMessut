const RELOAD_FLAG = 'sw-cleanup-reloaded';

export function isPageControlled(): boolean {
  return 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
}

export async function cleanupStaleServiceWorkers(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  let foundWorker = false;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    foundWorker = registrations.length > 0;
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch {
    // unregistering is best-effort; ignore failures
  }
  try {
    if (window.caches && window.caches.keys) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // cache clearing is best-effort; ignore failures
  }
  return foundWorker;
}

export async function repairAndReload(): Promise<void> {
  await cleanupStaleServiceWorkers();
  try {
    sessionStorage.setItem(RELOAD_FLAG, '1');
  } catch {
    // storage may be unavailable; the repair reload still proceeds
  }
  const url = new URL(window.location.href);
  url.searchParams.set('sw-repair', String(Date.now()));
  window.location.replace(url.href);
}
