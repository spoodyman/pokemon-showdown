import { readFileSync } from 'node:fs';

export const HELD_ITEMS = JSON.parse(readFileSync(new URL('../data/items-gen4.json', import.meta.url), 'utf8'));
const prices = { potion: 2, superpotion: 4, hyperpotion: 8, maxpotion: 12, antidote: 2,
  paralyzeheal: 2, awakening: 2, burnheal: 2, iceheal: 2, fullheal: 4, fullrestore: 16, revive: 8, maxrevive: 16 };
const medicine = [
  { id: 'potion', name: 'Potion', description: 'Restores up to 20 HP. Cannot revive a fainted Pokémon.', initial: 5, heal: 20 },
  { id: 'superpotion', name: 'Super Potion', description: 'Restores up to 50 HP.', heal: 50 },
  { id: 'hyperpotion', name: 'Hyper Potion', description: 'Restores up to 200 HP.', heal: 200 },
  { id: 'maxpotion', name: 'Max Potion', description: 'Fully restores HP. Cannot revive a fainted Pokémon.', heal: 'full' },
  { id: 'antidote', name: 'Antidote', description: 'Cures poison, including bad poisoning.', cures: ['psn', 'tox'] },
  { id: 'paralyzeheal', name: 'Paralyze Heal', description: 'Cures paralysis.', cures: ['par'] },
  { id: 'awakening', name: 'Awakening', description: 'Wakes a sleeping Pokémon.', cures: ['slp'] },
  { id: 'burnheal', name: 'Burn Heal', description: 'Cures a burn.', cures: ['brn'] },
  { id: 'iceheal', name: 'Ice Heal', description: 'Thaws a frozen Pokémon.', cures: ['frz'] },
  { id: 'fullheal', name: 'Full Heal', description: 'Cures any persistent status condition.', cures: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'] },
  { id: 'fullrestore', name: 'Full Restore', description: 'Fully restores HP and cures status conditions. Cannot revive a fainted Pokémon.', heal: 'full', cures: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'] },
  { id: 'revive', name: 'Revive', description: 'Revives a fainted Pokémon with half its maximum HP.', revive: .5 },
  { id: 'maxrevive', name: 'Max Revive', description: 'Revives a fainted Pokémon with full HP.', revive: 1 },
].map(item => ({ ...item, category: 'medicine', price: prices[item.id], holdable: false }));
const pokeball = { ...HELD_ITEMS.find(item => item.id === 'pokeball'), initial: 10,
  description: 'For catching wild Pokémon. Cannot be used in a trainer battle.' };
export const ITEMS = [medicine[0], pokeball, ...medicine.slice(1), ...HELD_ITEMS.filter(item => item.id !== 'pokeball')]
  .map(item => ({ ...item, sellPrice: Math.floor(item.price / 2), maxOwned: item.battleHeld ? 1 : null }));
export const itemId = value => String(value || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
export const ITEM_BY_ID = new Map(ITEMS.map(item => [item.id, item]));
export const isMedicine = item => !!(item.heal || item.cures || item.revive);
