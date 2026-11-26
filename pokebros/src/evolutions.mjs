import { readFileSync } from 'node:fs';
import { getTrainerPokedex } from './pokedex.mjs';
import { calculateStats } from './pokemon-details.mjs';
import { PortalError } from './errors.mjs';

export const EVOLUTIONS = JSON.parse(readFileSync(new URL('../data/evolutions-gen4.json', import.meta.url), 'utf8'));
const catalog = new Map(getTrainerPokedex().map(p => [p.id, p]));
// Gen 4 location/friendship/held-level rules must not become stone evolutions
// just because the inherited modern Dex still carries an evoItem field.
export const EVOLUTION_ITEMS = new Set(EVOLUTIONS.filter(r => r.item && ['useItem', 'trade'].includes(r.type)).map(r => r.item));

export class Evolutions {
  constructor(collection) { this.collection = collection; this.db = collection.db; }
  options(pokemon, trigger) {
    return EVOLUTIONS.filter(rule => rule.from === pokemon.species && (
      trigger.kind === 'item' ? rule.item === trigger.item && ['useItem', 'trade'].includes(rule.type) :
      trigger.kind === 'level' ? rule.type === 'level' && rule.level && pokemon.level >= rule.level && !rule.condition : false
    )).map(rule => ({ ...rule, name: catalog.get(rule.to).name,
      eligible: !rule.gender || rule.gender === pokemon.gender,
      reason: rule.gender && rule.gender !== pokemon.gender ? `Requires a ${rule.gender === 'M' ? 'male' : 'female'} ${pokemon.name}.` : '',
    }));
  }
  // Called inside the acquisition/reward transaction. The trigger and target
  // are validated here so item use and future level-up rewards share the rules.
  evolve(owner, id, trigger) {
    const row = this.collection.owned(owner, id), from = this.collection.view(row);
    const rule = this.options(from, trigger).find(rule => rule.eligible);
    if (!rule) throw new PortalError(409, 'evolution-unavailable');
    const beforeSpecies = catalog.get(from.species), next = catalog.get(rule.to);
    const slot = beforeSpecies.abilities.findIndex(a => a.name === from.ability?.name);
    const ability = (next.abilities[slot] || next.abilities[0]).name;
    const maxHp = calculateStats(next.baseStats, from.level, from.nature, from.ivs, from.evs).hp;
    const hp = from.hp === 0 ? 0 : Math.max(1, Math.min(maxHp, from.hp + maxHp - from.maxHp));
    this.db.prepare('UPDATE owned_pokemon SET species=? WHERE id=? AND owner=?').run(rule.to, id, owner);
    this.db.prepare('UPDATE pokemon_details SET ability=?,hp=? WHERE pokemon=?').run(ability, hp, id);
    const to = this.collection.view({ ...row, species: rule.to });
    return { from, to, trigger };
  }
}
