'use strict';

// Maintainer only: the application reads the standalone snapshot, never this Dex.
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Dex } = require('../dist/sim/dex');
const dex = Dex.mod('gen4');
// These effects are implemented in moves/weather rather than item callbacks.
const durationItems = new Set(['damprock', 'heatrock', 'icyrock', 'smoothrock', 'lightclay', 'gripclaw']);
function battleHeld(item) {
  // Generic Fling/Natural Gift interactions and Mail's take-item protection do
  // not make an ordinary collectible a battle-benefit item. Empty onEat hooks
  // on contest/EV berries likewise provide no held benefit.
  return !item.isPokeball && (durationItems.has(item.id) || typeof item.onFractionalPriority === 'number' || Object.entries(item).some(([key, value]) =>
    key.startsWith('on') && !['onEat', 'onTakeItem'].includes(key) && typeof value === 'function'));
}
const prices = { pokeball: 2, greatball: 4, ultraball: 6, masterball: 50, leftovers: 12,
  choiceband: 16, choicespecs: 16, choicescarf: 16, lifeorb: 16, focussash: 10,
  souldew: 20, adamantorb: 20, lustrousorb: 20, griseousorb: 20 };
const items = dex.items.all().filter(item => item.exists && item.gen > 0 && item.gen <= 4 && !item.isNonstandard)
  .map(item => ({ id: item.id, name: item.id === 'pokeball' ? 'Poké Ball' : item.name, num: item.num, gen: item.gen,
    description: dex.text.get(item, 'en').shortDesc || 'An item your Pokémon can hold.', holdable: true,
    battleHeld: battleHeld(item),
    category: item.isPokeball ? 'balls' : item.isBerry ? 'berries' : 'held',
    price: prices[item.id] || (item.isBerry ? 4 : item.isPokeball ? 6 : 10),
    ...(item.itemUser ? { itemUser: item.itemUser } : {}) }))
  .sort((a, b) => a.num - b.num || a.id.localeCompare(b.id));
writeFileSync(resolve(__dirname, '../pokebros/data/items-gen4.json'), JSON.stringify(items, null, 2) + '\n');
console.log(`Exported ${items.length} Gen 1–4 Showdown items.`);
