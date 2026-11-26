import { battle } from './battle-data.mjs';
import { getTrainerPokedex } from './pokedex.mjs';
import { calculateStats } from './pokemon-details.mjs';
import { ITEM_BY_ID } from './items.mjs';

// Read-only examples from the same Gen 4 data used by real parties and battles.
// Opening the story never grants a Pokémon, changes a team or spends an item.
export function chapterLessons() {
  const catalog = getTrainerPokedex(), species = catalog.find(p => p.id === 'bulbasaur');
  const nature = battle.natures.find(n => n.id === 'adamant');
  const ivs = Object.fromEntries(['hp','atk','def','spa','spd','spe'].map(key => [key, 31]));
  const evs = Object.fromEntries(Object.keys(ivs).map(key => [key, 0]));
  const stats = calculateStats(species.baseStats, 5, nature, ivs, evs);
  const learnset = battle.species.bulbasaur.learnset.map(move => ({ ...battle.moves[move.id], level: move.level }));
  return {
    pokemon: { id: 'story-example', species: species.id, name: species.name, num: species.num, types: species.types,
      level: 5, gender: 'M', hp: stats.hp, maxHp: stats.hp, stats, ivs, evs, status: '', item: null,
      nature, ability: species.abilities[0], moves: learnset.filter(move => move.level <= 5).slice(-4) },
    nextMove: learnset.find(move => move.level > 5),
    abilities: catalog.find(p => p.id === 'pidgey').abilities,
    items: ['potion', 'antidote', 'leftovers', 'pokeball', 'greatball', 'ultraball'].map(id => ITEM_BY_ID.get(id)),
  };
}
