'use strict';

// Maintainer-only extraction from the reference checkout. Never used to run/build Pokébros.
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Dex } = require('../dist/sim/dex');
const dex = Dex.mod('gen4');
const species = dex.species.all().filter(entry =>
  entry.num > 0 && entry.num <= 493 && entry.gen <= 4 && !entry.isNonstandard
);
const names = new Set(species.map(entry => entry.name));
const pokemon = species.map(entry => ({
  id: entry.id, name: entry.name, num: entry.num, gen: entry.gen, types: entry.types,
  baseSpecies: entry.baseSpecies, forme: entry.forme, baseStats: entry.baseStats, bst: entry.bst,
  heightm: entry.heightm, weightkg: entry.weightkg,
  abilities: [...new Set(Object.entries(entry.abilities).filter(([slot]) => slot !== 'H').map(([, name]) => name))]
    .map(name => ({ name, description: dex.text.get(dex.abilities.get(name), 'en').shortDesc })),
  prevo: names.has(entry.prevo) ? entry.prevo : '',
  evos: entry.evos.filter(name => names.has(name)),
})).sort((a, b) => a.num - b.num || Number(!!a.forme) - Number(!!b.forme) || a.name.localeCompare(b.name));
if (pokemon.filter(entry => !entry.forme).length !== 493 || pokemon.length !== 530) {
  throw new Error('Unexpected catalogue coverage; review source data before exporting.');
}
writeFileSync(resolve(__dirname, '../pokebros/data/pokemon-gen4.json'), JSON.stringify(pokemon, null, 2) + '\n');
console.log('Exported 493 base species and 37 alternate forms from Generations 1–4.');
