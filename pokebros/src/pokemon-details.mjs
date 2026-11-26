import { randomInt } from 'node:crypto';
import { battle } from './battle-data.mjs';
import { getTrainerPokedex } from './pokedex.mjs';
import { PortalError } from './errors.mjs';
import { ITEM_BY_ID, itemId } from './items.mjs';

const catalog = new Map(getTrainerPokedex().map(pokemon => [pokemon.id, pokemon]));
const natures = new Map(battle.natures.map(nature => [nature.id, nature]));
const stats = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const maxIvs = Object.freeze(Object.fromEntries(stats.map(stat => [stat, 31])));

export function calculateStats(base, level, nature, ivs, evs) {
  return Object.fromEntries(stats.map(stat => {
    const core = Math.floor((2 * base[stat] + ivs[stat] + Math.floor(evs[stat] / 4)) * level / 100);
    if (stat === 'hp') return [stat, base.hp === 1 ? 1 : core + level + 10];
    const modifier = nature.plus === stat ? 110 : nature.minus === stat ? 90 : 100;
    return [stat, Math.floor((core + 5) * modifier / 100)];
  }));
}

export class PokemonDetails {
  constructor(database) {
    this.db = database;
    database.exec(`CREATE TABLE IF NOT EXISTS pokemon_details (
      pokemon TEXT PRIMARY KEY REFERENCES owned_pokemon(id) ON DELETE CASCADE,
      level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 100),
      gender TEXT NOT NULL CHECK(gender IN ('M','F','N')),
      nature TEXT NOT NULL, ability TEXT NOT NULL,
      hp INTEGER NOT NULL CHECK(hp >= 0), held_item TEXT,
      status TEXT NOT NULL CHECK(status IN ('','psn','tox','par','brn','slp','frz')),
      ivs TEXT NOT NULL, evs TEXT NOT NULL, moves TEXT NOT NULL
    )`);
    // Initialize old partners once. Their IDs, locations and acquisition history
    // stay intact, and reopening/importing the database never rerolls details.
    database.exec('BEGIN IMMEDIATE');
    try {
      for (const row of database.prepare('SELECT p.* FROM owned_pokemon p LEFT JOIN pokemon_details d ON d.pokemon=p.id WHERE d.pokemon IS NULL').all()) this.create(row);
      // Upgrade existing partners without healing damage or reviving fainted ones.
      for (const row of database.prepare('SELECT d.*, p.species FROM pokemon_details d JOIN owned_pokemon p ON p.id=d.pokemon').all()) {
        const ivs = JSON.parse(row.ivs);
        if (stats.every(stat => ivs[stat] === 31)) continue;
        const base = catalog.get(row.species).baseStats, nature = natures.get(row.nature), evs = JSON.parse(row.evs);
        const oldHp = calculateStats(base, row.level, nature, ivs, evs).hp;
        const newHp = calculateStats(base, row.level, nature, maxIvs, evs).hp;
        const hp = row.hp === 0 ? 0 : Math.min(newHp, Math.max(1, row.hp + newHp - oldHp));
        database.prepare('UPDATE pokemon_details SET ivs=?, hp=? WHERE pokemon=?').run(JSON.stringify(maxIvs), hp, row.pokemon);
      }
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
  }
  create(row, level = 5) {
    const species = catalog.get(row.species), metadata = battle.species[row.species];
    const nature = battle.natures[randomInt(battle.natures.length)];
    const ivs = maxIvs;
    const evs = Object.fromEntries(stats.map(stat => [stat, 0]));
    const gender = metadata.gender || (randomInt(1000000) < metadata.genderRatio.F * 1000000 ? 'F' : 'M');
    const ability = species.abilities[randomInt(species.abilities.length)].name;
    const moves = metadata.learnset.filter(move => move.level <= level).slice(-4).map(move => ({ id: move.id, pp: battle.moves[move.id].pp }));
    const hp = calculateStats(species.baseStats, level, nature, ivs, evs).hp;
    this.db.prepare('INSERT INTO pokemon_details (pokemon,level,gender,nature,ability,hp,held_item,status,ivs,evs,moves) VALUES (?,?,?,?,?,?,NULL,\'\',?,?,?)')
      .run(row.id, level, gender, nature.id, ability, hp, JSON.stringify(ivs), JSON.stringify(evs), JSON.stringify(moves));
  }
  setLevel(pokemon, level) {
    const before = this.view(pokemon);
    if (before.level === level) return;
    const maxHp = calculateStats(catalog.get(pokemon.species).baseStats, level, before.nature, before.ivs, before.evs).hp;
    const hp = before.hp === 0 ? 0 : Math.max(1, Math.min(maxHp, before.hp + maxHp - before.maxHp));
    this.db.prepare('UPDATE pokemon_details SET level=?, hp=? WHERE pokemon=?').run(level, hp, pokemon.id);
  }
  trainingOptions(pokemon) {
    const row = this.db.prepare('SELECT level,moves FROM pokemon_details WHERE pokemon=?').get(pokemon.id);
    const moves = battle.species[pokemon.species].learnset.filter(move => move.level <= row.level)
      .map(move => ({ ...battle.moves[move.id], level: move.level }));
    // An evolved partner keeps its pre-evolution moves and their remaining PP.
    // Retained moves remain valid when changing nature/ability or other slots.
    const inherited = new Set();
    if (pokemon.original_species && pokemon.original_species !== pokemon.species) {
      let ancestor = catalog.get(pokemon.species);
      while (ancestor?.prevo) {
        ancestor = catalog.get(ancestor.prevo.toLowerCase().replace(/[^a-z0-9]/g, ''));
        for (const move of battle.species[ancestor?.id]?.learnset || []) {
          if (move.level <= row.level) inherited.add(move.id);
        }
        if (ancestor?.id === pokemon.original_species) break;
      }
    }
    for (const move of JSON.parse(row.moves)) if (inherited.has(move.id) && !moves.some(option => option.id === move.id)) {
      moves.push({ ...battle.moves[move.id], level: row.level, retained: true });
    }
    return {
      level: row.level, natures: battle.natures, abilities: catalog.get(pokemon.species).abilities,
      moves,
    };
  }
  update(pokemon, changes) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
      Object.keys(changes).some(key => !['nature', 'ability', 'moves', 'expectedAccount'].includes(key))) throw new PortalError(400, 'request');
    const options = this.trainingOptions(pokemon);
    if (!natures.has(changes.nature)) throw new PortalError(400, 'pokemon-nature');
    if (!options.abilities.some(ability => ability.name === changes.ability)) throw new PortalError(400, 'pokemon-ability');
    if (!Array.isArray(changes.moves) || changes.moves.length < 1 || changes.moves.length > 4 ||
      new Set(changes.moves).size !== changes.moves.length) throw new PortalError(400, 'pokemon-moves');
    const available = new Set(options.moves.map(move => move.id));
    if (changes.moves.some(move => !available.has(move))) throw new PortalError(400, 'pokemon-move-level');
    const row = this.db.prepare('SELECT moves FROM pokemon_details WHERE pokemon=?').get(pokemon.id);
    const previous = new Map(JSON.parse(row.moves).map(move => [move.id, move.pp]));
    // Reordering or keeping a move must never refill its PP.
    const moves = changes.moves.map(id => ({ id, pp: previous.has(id) ? previous.get(id) : battle.moves[id].pp }));
    this.db.prepare('UPDATE pokemon_details SET nature=?, ability=?, moves=? WHERE pokemon=?')
      .run(changes.nature, changes.ability, JSON.stringify(moves), pokemon.id);
  }
  view(pokemon) {
    const row = this.db.prepare('SELECT * FROM pokemon_details WHERE pokemon=?').get(pokemon.id);
    const species = catalog.get(pokemon.species), nature = natures.get(row.nature);
    const ivs = JSON.parse(row.ivs), evs = JSON.parse(row.evs);
    const calculated = calculateStats(species.baseStats, row.level, nature, ivs, evs);
    return {
      level: row.level, gender: row.gender, nature, ability: species.abilities.find(ability => ability.name === row.ability),
      hp: Math.min(row.hp, calculated.hp), maxHp: calculated.hp, item: ITEM_BY_ID.get(itemId(row.held_item))?.name || row.held_item, status: row.status,
      stats: calculated, ivs, evs,
      moves: JSON.parse(row.moves).map(move => ({ ...battle.moves[move.id], pp: Math.max(0, Math.min(move.pp, battle.moves[move.id].pp)), maxPp: battle.moves[move.id].pp })),
    };
  }
}
