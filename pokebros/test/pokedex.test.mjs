import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getTrainerPokedex, getPokedexMoves } from '../src/pokedex.mjs';

const pokemon = getTrainerPokedex();
const find = id => pokemon.find(entry => entry.id === id);
test('every Pokédex species and form has complete level-up move details and required levels', () => {
  const moves = getPokedexMoves();
  for (const entry of pokemon) {
    assert.ok(entry.learnset.length > 0, entry.id);
    assert.equal(new Set(entry.learnset.map(move => move.id)).size, entry.learnset.length, entry.id);
    for (const learned of entry.learnset) {
      assert.ok(Number.isInteger(learned.level) && learned.level >= 1 && learned.level <= 100, entry.id);
      const move = moves[learned.id];
      assert.ok(move?.name && move.type && move.description, `${entry.id}: ${learned.id}`);
      assert.ok(['Physical', 'Special', 'Status'].includes(move.category), move.id);
      assert.ok(move.pp > 0 && move.power >= 0, move.id);
      assert.ok(move.accuracy === null || move.accuracy > 0 && move.accuracy <= 100, move.id);
    }
  }
  assert.equal(find('bulbasaur').learnset.find(move => move.id === 'leechseed').level, 7);
  assert.equal(find('pidgey').learnset.find(move => move.id === 'gust').level, 9);
  assert.deepEqual(find('ditto').learnset, [{ id: 'transform', level: 1 }]);
  assert.equal(moves.tackle.power, 35);
  assert.equal(moves.tackle.accuracy, 95);
});

test('catalogue contains exactly the first 493 species and their supported Generation 1–4 forms', () => {
  const base = pokemon.filter(entry => !entry.forme);
  assert.deepEqual(base.map(entry => entry.num), Array.from({ length: 493 }, (_, i) => i + 1));
  assert.deepEqual([1, 2, 3, 4].map(gen => base.filter(entry => entry.gen === gen).length), [151, 100, 135, 107]);
  assert.equal(pokemon.length, 530);
  assert.equal(new Set(pokemon.map(entry => entry.id)).size, 530);
  assert.ok(pokemon.every(entry => entry.gen >= 1 && entry.gen <= 4 && entry.num <= 493));
  assert.deepEqual(pokemon.filter(entry => entry.forme).map(entry => entry.id).sort(), [
    'castformrainy', 'castformsnowy', 'castformsunny', 'deoxysattack', 'deoxysdefense', 'deoxysspeed',
    'pichuspikyeared', 'burmysandy', 'burmytrash', 'wormadamsandy', 'wormadamtrash', 'cherrimsunshine',
    'shelloseast', 'gastrodoneast', 'rotomheat', 'rotomwash', 'rotomfrost', 'rotomfan', 'rotommow',
    'giratinaorigin', 'shayminsky',
    ...['bug', 'dark', 'dragon', 'electric', 'fighting', 'fire', 'flying', 'ghost', 'grass', 'ground',
      'ice', 'poison', 'psychic', 'rock', 'steel', 'water'].map(type => `arceus${type}`),
  ].sort());
  for (const included of ['turtwig', 'chimchar', 'piplup', 'dialga', 'palkia', 'arceus']) {
    assert.equal(find(included).gen, 4);
  }
  for (const excluded of ['victini', 'snivy', 'sylveon', 'charizardmegax', 'raichualola', 'arceusfairy']) {
    assert.equal(find(excluded), undefined);
  }
});
test('stats, types, abilities and evolution links reflect Generation 4 without leaking later Pokémon', () => {
  const names = new Set(pokemon.map(entry => entry.name));
  for (const entry of pokemon) {
    assert.ok(!entry.prevo || names.has(entry.prevo), entry.name);
    assert.ok(entry.evos.every(name => names.has(name)), entry.name);
    assert.ok(names.has(entry.baseSpecies), entry.name);
    assert.ok(!entry.types.includes('Fairy'), entry.name);
    assert.ok(entry.abilities.every(ability => !ability.hidden && ability.description), entry.name);
    assert.equal(entry.bst, Object.values(entry.baseStats).reduce((sum, stat) => sum + stat, 0));
  }
  assert.deepEqual(find('clefairy').types, ['Normal']);
  assert.deepEqual(find('pikachu').evos, ['Raichu']);
  assert.equal(find('pikachu').baseStats.def, 30);
  assert.equal(find('roselia').prevo, 'Budew');
  assert.deepEqual(find('roselia').evos, ['Roserade']);
  assert.equal(find('mrmime').prevo, 'Mime Jr.');
  assert.deepEqual([...find('eevee').evos].sort(), ['Espeon', 'Flareon', 'Glaceon', 'Jolteon', 'Leafeon', 'Umbreon', 'Vaporeon']);
  assert.deepEqual(find('rotomwash').types, ['Electric', 'Ghost']);
  assert.deepEqual(find('rotomheat').types, ['Electric', 'Ghost']);
  assert.deepEqual(find('gengar').abilities.map(ability => ability.name), ['Levitate']);
  assert.deepEqual(find('bulbasaur').abilities.map(ability => ability.name), ['Overgrow']);
  assert.equal(find('geodude').abilities.find(ability => ability.name === 'Sturdy').description,
    'OHKO moves fail when used against this Pokemon.');
});
test('the shipped icon atlas and index contain only supported Pokémon', () => {
  const icons = JSON.parse(readFileSync(new URL('../public/portal/assets/pokemon-icons.json', import.meta.url)));
  assert.deepEqual(Object.keys(icons).sort(), pokemon.map(entry => entry.id).sort());
  assert.deepEqual(Object.values(icons).sort((a, b) => a - b), Array.from({ length: 530 }, (_, i) => i + 1));
  const atlas = readFileSync(new URL('../public/portal/assets/pokemonicons-sheet.png', import.meta.url));
  assert.equal(atlas.readUInt32BE(16), 480);
  assert.equal(atlas.readUInt32BE(20), 1350);
});
