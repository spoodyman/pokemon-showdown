'use strict';
const CACHE = 'pokebros-static-v60';
const SPRITES = 'pokebros-idle-v1';
const MOVE_AUDIO = 'pokebros-diamond-audio-v1';
const STATIC = [
  '/', '/manifest.webmanifest', '/manifest-phone.webmanifest', '/portal/portal.css', '/portal/adventure.css',
  '/portal/phone-orientation.css', '/portal/phone-orientation.js',
  '/portal/party.css', '/portal/pokemon-summary.js',
  '/portal/evolution-scene.css', '/portal/evolution-scene.js',
  '/portal/trainer-artwork.css', '/portal/trainer-artwork.js',
  '/portal/trainer-gifts.css', '/portal/trainer-gifts.js',
  '/portal/trainer-overview.css', '/portal/trainer-overview.js',
  '/portal/npcs.css', '/portal/npcs.js',
  '/portal/chapters.css', '/portal/chapter-lessons.js', '/portal/chapters.js',
  '/portal/journey.css', '/portal/journey.js',
  '/portal/battles.css', '/portal/battles.js', '/portal/music-settings.js',
  '/portal/shop.css', '/portal/shop.js', '/portal/item-art.js', '/portal/assets/items-gen4.png',
  '/portal/battle-scene.css', '/portal/battle-scene.js',
  '/portal/battle-audio.js', '/portal/assets/pokemon-cries.json',
  '/portal/assets/battle/diamond/moves.json',
  ...['pokeball','hitmarker','waterwisp','fireball','leaf1','electroball','iceball','shadowball','purplewisp','wisp','leftclaw','rightclaw'].map(name => `/portal/assets/battle/fx/${name}.png`),
  '/portal/purple-background.js',
  '/portal/portal.js', '/portal/router.js', '/portal/pokemon-finder.js', '/portal/pokemon-center.js', '/portal/pokemon-center.css', '/portal/adventure.js', '/portal/offline.js', '/portal/starter-print.js',
  '/vendor/qrcodegen-1.8.0.js', '/vendor/jsQR-1.4.0.js',
  '/portal/assets/rajdhani.ttf', '/portal/assets/pokeball.svg', '/portal/assets/charizard.png', '/portal/assets/pikachu.png',
  '/portal/assets/pokemon-icons.json', '/portal/assets/pokemonicons-sheet.png', '/portal/assets/pokemon-idle.json',
  '/portal/assets/pokemon-back.json', '/portal/assets/battle/bg-gen4.png',
  '/portal/assets/app-icon-192.png', '/portal/assets/app-icon-512.png',
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(STATIC)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => (key.startsWith('pokebros-static-') && key !== CACHE) || (key.startsWith('pokebros-idle-') && key !== SPRITES) || (key.startsWith('pokebros-diamond-audio-') && key !== MOVE_AUDIO)).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // Never cache sessions, admin accounts, access codes, starter tokens or API responses.
  if (url.origin !== self.location.origin || event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (/^\/portal\/assets\/battle\/diamond\/\d+\.mp3$/.test(url.pathname)) {
    event.respondWith(caches.open(MOVE_AUDIO).then(async cache => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
      return response;
    }).catch(() => Response.error()));
  } else if (/^\/portal\/assets\/pokemon-(?:(?:idle|back)\/[a-z0-9-]+\.gif|cries\/[a-z0-9-]+\.mp3)$/.test(url.pathname)) {
    // Cache only encountered sprites/cries, not the whole library at installation.
    event.respondWith(caches.open(SPRITES).then(async cache => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
      return response;
    }).catch(() => Response.error()));
  } else if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/')));
  } else if (STATIC.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then(cached => cached || fetch(event.request)));
  }
});
