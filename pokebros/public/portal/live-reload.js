'use strict';

(() => {
  globalThis.POKEBROS_LIVE_RELOAD = true;
  const revision = document.currentScript.dataset.revision;
  let timer, checking = false, stopped = false;
  async function check() {
    if (stopped || checking || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const response = await fetch('/__dev/version', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(5000) });
      if (!stopped && response.ok && (await response.json()).revision !== revision) location.reload();
    } catch { /* The app may be restarting or the device may be offline. */ }
    finally { checking = false; }
  }
  async function start() {
    // Remove only this app's static cache; keep saved collections and pending scans.
    if ('serviceWorker' in navigator) {
      const ownWorker = worker => worker && new URL(worker.scriptURL).origin === location.origin && new URL(worker.scriptURL).pathname === '/sw.js';
      const controlled = ownWorker(navigator.serviceWorker.controller);
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.filter(registration => ownWorker(registration.active) || ownWorker(registration.waiting) || ownWorker(registration.installing)).map(registration => registration.unregister()));
        if ('caches' in globalThis) await Promise.all((await caches.keys()).filter(key => key.startsWith('pokebros-static-')).map(key => caches.delete(key)));
      } catch { /* Polling still works when browser storage is unavailable. */ }
      if (controlled) { location.reload(); return; }
    }
    if (stopped) return;
    timer = setInterval(check, 1500);
    void check();
  }
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  window.addEventListener('pagehide', () => { stopped = true; clearInterval(timer); });
  window.addEventListener('pageshow', event => { if (event.persisted) { stopped = false; timer = setInterval(check, 1500); void check(); } });
  void start();
})();
