'use strict';

(() => {
  const PROFILE = 'pokebros.offline-profile.v1';
  // Keep the existing key so saved starter scans survive the gift QR update.
  const PENDING = 'pokebros.pending-starter.v1';
  const LOGOUT = 'pokebros.pending-logout.v1';
  const POKEDEX = 'pokebros.pokedex.v1';
  const ADVENTURE = 'pokebros.adventure-version.v1';
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const remove = key => { try { localStorage.removeItem(key); } catch {} };
  globalThis.PokeOffline = {
    progressVersion: () => read(ADVENTURE),
    acceptProgressVersion(version) {
      const previous = read(ADVENTURE);
      if (previous !== version && (previous !== null || version > 0)) {
        const saved = read(PROFILE);
        if (saved) { saved.collection = null; saved.game = {}; write(PROFILE, saved); }
        remove(PENDING);
      }
      write(ADVENTURE, version);
    },
    profile: () => read(PROFILE),
    pending: () => read(PENDING),
    pokedex: () => read(POKEDEX),
    savePokedex({ pokemon, moves, starters }) { return write(POKEDEX, { pokemon, moves, starters }); },
    save(account, collection) {
      const old = read(PROFILE);
      if (old?.account.id !== account.id) remove(PENDING);
      return write(PROFILE, { account: { id: account.id, gamertag: account.gamertag, role: account.role },
        game: old?.account.id === account.id ? old.game || {} : {},
        collection: collection || (old?.account.id === account.id ? old.collection : null), savedAt: Date.now() });
    },
    game(owner, page) { const saved = read(PROFILE); return saved?.account.id === owner ? saved.game?.[page] : null; },
    saveGame(account, page, data) {
      this.save(account);
      const saved = read(PROFILE);
      if (saved?.account.id !== account.id) return false;
      saved.game[page] = data;
      return write(PROFILE, saved);
    },
    queue(owner, code) { return write(PENDING, { owner, code, scannedAt: Date.now() }); },
    clearPending() { remove(PENDING); },
    clear() { remove(PROFILE); remove(PENDING); remove(POKEDEX); },
    needsLogout: () => read(LOGOUT) === true,
    deferLogout() { write(LOGOUT, true); this.clear(); },
    finishLogout() { remove(LOGOUT); this.clear(); },
  };
  if (!globalThis.POKEBROS_LIVE_RELOAD && 'serviceWorker' in navigator && globalThis.isSecureContext) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  globalThis.addEventListener('beforeinstallprompt', event => {
    if (globalThis.POKEBROS_LIVE_RELOAD) event.preventDefault();
  });
})();
