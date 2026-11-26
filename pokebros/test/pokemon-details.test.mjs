import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PokemonCollection } from '../src/collection.mjs';
import { calculateStats } from '../src/pokemon-details.mjs';
import { getTrainerPokedex } from '../src/pokedex.mjs';
import { importAccounts } from '../tools/import-accounts.mjs';

const battle = JSON.parse(readFileSync(new URL('../data/battle-gen4.json', import.meta.url), 'utf8'));
const catalog = getTrainerPokedex();
const spread = value => Object.fromEntries(['hp', 'atk', 'def', 'spa', 'spd', 'spe'].map(stat => [stat, value]));
function fixture(filename = ':memory:') {
  const db = new DatabaseSync(filename);
  db.exec("CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,gamertag TEXT,password TEXT,role TEXT,active INTEGER,created INTEGER); INSERT OR IGNORE INTO accounts VALUES ('admin','Admin','hash','admin',1,1),('bro','Bro','hash','trainer',1,1)");
  const collection = new PokemonCollection(db);
  return { db, collection, starter: () => collection.claim('bro', collection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code).pokemon };
}
test('Generation 4 stats apply IVs, EVs, nature rounding, and Shedinja HP', () => {
  const base = catalog.find(p => p.id === 'bulbasaur').baseStats;
  assert.deepEqual(calculateStats(base, 5, { plus: null, minus: null }, spread(31), spread(0)), { hp: 21, atk: 11, def: 11, spa: 13, spd: 13, spe: 11 });
  assert.deepEqual(calculateStats(base, 5, { plus: 'spa', minus: 'atk' }, spread(31), spread(0)), { hp: 21, atk: 9, def: 11, spa: 14, spd: 13, spe: 11 });
  assert.equal(calculateStats(base, 5, { plus: 'atk' }, spread(31), { ...spread(0), atk: 252 }).atk, 15);
  assert.equal(calculateStats({ ...base, hp: 1 }, 100, {}, spread(31), spread(252)).hp, 1);
});
test('all supported species initialize at level 5 with valid persistent battle details', () => {
  const { db, collection, starter } = fixture();
  try {
    starter();
    assert.equal(Object.keys(battle.species).length, catalog.length);
    assert.equal(battle.natures.length, 25);
    for (const species of catalog) {
      const pokemon = collection.receive('bro', species.id, 'test:' + species.id).pokemon;
      assert.equal(pokemon.level, 5); assert.equal(pokemon.hp, pokemon.maxHp); assert.equal(pokemon.status, ''); assert.equal(pokemon.item, null);
      assert.ok(['M', 'F', 'N'].includes(pokemon.gender));
      if (battle.species[species.id].gender) assert.equal(pokemon.gender, battle.species[species.id].gender);
      assert.ok(battle.natures.some(nature => nature.name === pokemon.nature.name));
      assert.ok(species.abilities.some(ability => ability.name === pokemon.ability.name));
      assert.ok(pokemon.moves.length >= 1 && pokemon.moves.length <= 4, species.id);
      for (const move of pokemon.moves) {
        assert.ok(battle.species[species.id].learnset.some(known => known.id === move.id && known.level <= 5), species.id);
        assert.equal(move.pp, move.maxPp); assert.ok(move.pp > 0); assert.ok(move.description); assert.notEqual(move.type, 'Fairy');
      }
      assert.deepEqual(pokemon.ivs, spread(31));
      assert.ok(Object.values(pokemon.evs).every(value => value === 0));
    }
    assert.equal(battle.moves.tackle.power, 35); assert.equal(battle.moves.tackle.accuracy, 95);
    assert.deepEqual(collection.get('bro').party[0].moves.map(move => move.id), ['tackle', 'growl']);
  } finally { db.close(); }
});

test('existing IVs upgrade once while preserving damage, fainting and every other detail', () => {
  const { db, collection, starter } = fixture();
  try {
    const partners = [starter(), ...['pidgey', 'shedinja'].map(species => collection.receive('bro', species, species).pokemon)];
    const before = [];
    for (const [index, pokemon] of partners.entries()) {
      const hp = calculateStats(catalog.find(p => p.id === pokemon.species).baseStats, pokemon.level, pokemon.nature, spread(0), pokemon.evs).hp;
      db.prepare('UPDATE pokemon_details SET ivs=?,hp=?,status=?,held_item=? WHERE pokemon=?')
        .run(JSON.stringify(spread(0)), index === 2 ? 0 : hp - index * 3, 'psn', 'Oran Berry', pokemon.id);
      before.push(collection.get('bro').party.find(p => p.id === pokemon.id));
    }
    const upgraded = new PokemonCollection(db).get('bro').party;
    for (const [index, old] of before.entries()) {
      const pokemon = upgraded.find(p => p.id === old.id);
      assert.deepEqual(pokemon.ivs, spread(31));
      assert.equal(pokemon.hp, index === 2 ? 0 : pokemon.maxHp - index * 3);
      for (const key of ['id','species','nature','ability','moves','evs','status','item','location','gender','created','isStarter']) assert.deepEqual(pokemon[key], old[key], key);
    }
    assert.deepEqual(new PokemonCollection(db).get('bro').party, upgraded);
  } finally { db.close(); }
});

test('nature, ability and move edits persist in party and box without healing or resetting retained PP', () => {
  const { db, collection, starter } = fixture();
  try {
    starter(); const bird = collection.receive('bro', 'pidgey', 'bird').pokemon;
    db.prepare('UPDATE pokemon_details SET level=9,hp=3,status=?,held_item=?,moves=? WHERE pokemon=?')
      .run('par', 'Oran Berry', JSON.stringify([{ id: 'tackle', pp: 0 }, { id: 'sandattack', pp: 7 }]), bird.id);
    collection.move('bro', bird.id, 'box');
    const result = collection.updateDetails('bro', bird.id, { nature: 'adamant', ability: 'Tangled Feet', moves: ['sandattack','gust','tackle'] }).box[0];
    assert.equal(result.nature.id, 'adamant'); assert.equal(result.ability.name, 'Tangled Feet');
    assert.deepEqual(result.moves.map(m => [m.id,m.pp]), [['sandattack',7],['gust',35],['tackle',0]]);
    assert.equal(result.hp, 3); assert.equal(result.status, 'par'); assert.equal(result.item, 'Oran Berry');
    assert.equal(result.stats.atk, calculateStats(catalog.find(p => p.id === 'pidgey').baseStats, 9, result.nature, spread(31), spread(0)).atk);
    assert.deepEqual(result.ivs, spread(31));
    assert.deepEqual(new PokemonCollection(db).get('bro').box[0], result);
    collection.move('bro', bird.id, 'party');
    assert.deepEqual(collection.get('bro').party.find(p => p.id === bird.id), { ...result, location: 'party' });
    assert.deepEqual(collection.updateDetails('bro', bird.id, { nature: 'adamant', ability: 'Tangled Feet', moves: ['sandattack','gust','tackle'] }).party.find(p => p.id === bird.id), { ...result, location: 'party' });
  } finally { db.close(); }
});

test('training options and writes enforce species, current level, unique moves and ownership', () => {
  const { db, collection, starter } = fixture();
  try {
    const pokemon = starter();
    const options = collection.trainingOptions('bro', pokemon.id);
    assert.equal(options.natures.length, 25);
    assert.deepEqual(options.abilities.map(a => a.name), ['Overgrow']);
    assert.deepEqual(options.moves.map(m => [m.id, m.level]), [['tackle',1],['growl',3]]);
    const changes = { nature: 'modest', ability: 'Overgrow', moves: ['tackle','growl'] };
    for (const [patch, code] of [
      [{ nature: 'fake' }, 'pokemon-nature'], [{ ability: 'Chlorophyll' }, 'pokemon-ability'],
      [{ moves: [] }, 'pokemon-moves'], [{ moves: 'tackle' }, 'pokemon-moves'],
      [{ moves: ['tackle','tackle'] }, 'pokemon-moves'], [{ moves: Array(5).fill('tackle') }, 'pokemon-moves'],
      [{ moves: ['leechseed'] }, 'pokemon-move-level'], [{ moves: ['ember'] }, 'pokemon-move-level'],
      [{ moves: ['fake'] }, 'pokemon-move-level'], [{ ivs: spread(0) }, 'request'], [{ level: 100 }, 'request'],
    ]) {
      assert.throws(() => collection.updateDetails('bro', pokemon.id, { ...changes, ...patch }), error => error.code === code);
      assert.deepEqual(collection.get('bro').party[0], pokemon);
    }
    for (const owner of ['admin', 'missing']) {
      assert.throws(() => collection.trainingOptions(owner, pokemon.id));
      assert.throws(() => collection.updateDetails(owner, pokemon.id, changes));
    }
    db.prepare('UPDATE pokemon_details SET level=7 WHERE pokemon=?').run(pokemon.id);
    assert.ok(collection.trainingOptions('bro', pokemon.id).moves.some(m => m.id === 'leechseed' && m.level === 7));
    assert.equal(collection.updateDetails('bro', pokemon.id, { ...changes, moves: ['leechseed'] }).party[0].moves[0].id, 'leechseed');
    // Validate against the current server level even if options were loaded earlier.
    db.prepare('UPDATE pokemon_details SET level=5 WHERE pokemon=?').run(pokemon.id);
    assert.throws(() => collection.updateDetails('bro', pokemon.id, { ...changes, moves: ['leechseed'] }), error => error.code === 'pokemon-move-level');
  } finally { db.close(); }
});
test('legacy partners receive details once without changing IDs, slots or claims', () => {
  const { db, collection, starter } = fixture();
  try {
    starter(); collection.receive('bro', 'pidgey', 'test:pidgey');
    const before = db.prepare('SELECT * FROM owned_pokemon ORDER BY id').all();
    const claims = db.prepare('SELECT * FROM starter_claims').all();
    db.exec('DROP TABLE pokemon_details');
    const upgraded = new PokemonCollection(db), first = upgraded.get('bro');
    assert.equal(first.party.length, 2); assert.ok(first.party.every(pokemon => pokemon.level === 5));
    assert.deepEqual(db.prepare('SELECT * FROM owned_pokemon ORDER BY id').all(), before);
    assert.deepEqual(db.prepare('SELECT * FROM starter_claims').all(), claims);
    assert.deepEqual(new PokemonCollection(db).get('bro'), first);
  } finally { db.close(); }
});
test('HP, held items, status, move PP and identity survive transfers, retries and import', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-details-'));
  const source = join(directory, 'source.db'), target = join(directory, 'copy.db');
  const { db, collection, starter } = fixture(source);
  let copied;
  try {
    const first = starter(); collection.receive('bro', 'pidgey', 'bird');
    const moves = first.moves.map(move => ({ id: move.id, pp: move.maxPp - 1 }));
    db.prepare('UPDATE pokemon_details SET hp=3,status=?,held_item=?,moves=? WHERE pokemon=?').run('psn', 'Oran Berry', JSON.stringify(moves), first.id);
    const saved = collection.get('bro').party[0];
    collection.move('bro', first.id, 'box'); collection.move('bro', first.id, 'party');
    assert.deepEqual(collection.get('bro').party.find(p => p.id === first.id), saved);
    assert.deepEqual(new PokemonCollection(db).get('bro').party.find(p => p.id === first.id), saved);
    await importAccounts(source, target); copied = new DatabaseSync(target);
    assert.deepEqual(new PokemonCollection(copied).get('bro').party.find(p => p.id === first.id), saved);
    assert.equal(collection.receive('bro', 'pidgey', 'bird').pokemon.id, collection.get('bro').party.find(p => p.species === 'pidgey').id);
    assert.throws(() => db.prepare('UPDATE pokemon_details SET level=101').run(), /CHECK/);
    assert.throws(() => db.prepare('UPDATE pokemon_details SET hp=-1').run(), /CHECK/);
  } finally { copied?.close(); db.close(); rmSync(directory, { recursive: true, force: true }); }
});
