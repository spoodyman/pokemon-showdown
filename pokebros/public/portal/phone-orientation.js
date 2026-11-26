'use strict';

(() => {
  const manifest = document.querySelector('link[rel="manifest"]');
  const touch = matchMedia('(pointer: coarse)');
  const guard = document.createElement('dialog');
  guard.id = 'portrait-guard';
  guard.setAttribute('aria-labelledby', 'portrait-title');
  guard.setAttribute('aria-describedby', 'portrait-copy');
  guard.innerHTML = `<div class="portrait-content"><div class="portrait-phone" aria-hidden="true"><span class="pokeball-mark"></span></div><h2 id="portrait-title" tabindex="-1">Turn your phone upright</h2><p id="portrait-copy">Pokébros plays in portrait.<br>Rotate your phone to continue your adventure.</p></div>`;
  guard.addEventListener('cancel', event => event.preventDefault());
  document.body.append(guard);

  // Screen dimensions stay stable when a portrait phone's keyboard opens.
  // A narrow desktop window must not activate the phone-only restriction.
  const isPhone = () => touch.matches && Math.min(screen.width, screen.height) < 700;
  const isLandscape = () => {
    if (screen.orientation?.type) return screen.orientation.type.startsWith('landscape');
    if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
    return screen.width > screen.height;
  };
  let locking = false, previousFocus;
  async function lockPortrait() {
    if (!isPhone() || document.hidden || locking || !screen.orientation?.lock) return;
    locking = true;
    try { await screen.orientation.lock('portrait'); } catch {
      // Browser tabs and some phone browsers reject locking; the guard remains.
    } finally { locking = false; }
  }
  function update() {
    const phone = isPhone();
    manifest.href = phone ? '/manifest-phone.webmanifest' : '/manifest.webmanifest';
    const blocked = phone && isLandscape();
    document.documentElement.classList.toggle('portrait-required', blocked);
    if (blocked && !guard.open) {
      previousFocus = document.activeElement;
      guard.showModal();
      guard.querySelector('h2').focus({ preventScroll: true });
    } else if (!blocked && guard.open) {
      guard.close();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    }
  }
  const orientationChanged = () => { update(); void lockPortrait(); };
  // A QR claim or another async action can open a dialog after rotation.
  // Keep the orientation prompt above it without discarding that dialog.
  new MutationObserver(records => {
    if (!guard.open || !records.some(({ target }) => target !== guard && target.tagName === 'DIALOG' && target.open)) return;
    previousFocus = document.activeElement;
    guard.close(); guard.showModal();
    guard.querySelector('h2').focus({ preventScroll: true });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  screen.orientation?.addEventListener('change', orientationChanged);
  window.addEventListener('orientationchange', orientationChanged);
  window.addEventListener('resize', update);
  window.addEventListener('pageshow', orientationChanged);
  touch.addEventListener('change', orientationChanged);
  document.addEventListener('fullscreenchange', orientationChanged);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) orientationChanged(); });
  document.addEventListener('pointerup', () => void lockPortrait(), { once: true });
  orientationChanged();
})();
