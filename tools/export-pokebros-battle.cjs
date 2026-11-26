'use strict';

// Maintainer-only snapshot generation. Pokébros never imports the reference Dex.
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Dex } = require('../dist/sim/dex');
const dex = Dex.mod('gen4');
const catalog = JSON.parse(readFileSync(resolve(__dirname, '../pokebros/data/pokemon-gen4.json'), 'utf8'));
const species = {}, moves = {};
for (const entry of catalog) {
  const pokemon = dex.species.get(entry.id);
  const raw = { ...(entry.forme ? dex.species.getLearnsetData(dex.species.get(entry.baseSpecies).id).learnset : {}), ...dex.species.getLearnsetData(entry.id).learnset };
  const learnset = Object.entries(raw).flatMap(([id, sources]) => {
    const levels = sources.filter(source => /^4L\d+$/.test(source)).map(source => Number(source.slice(2)));
    if (!levels.length) return [];
    const move = dex.moves.get(id);
    if (!move.exists || move.gen > 4) throw new Error('Invalid Generation 4 move: ' + id);
    moves[id] = { id, name: move.name, type: move.type, category: move.category, power: move.basePower,
      accuracy: move.accuracy === true ? null : move.accuracy, pp: move.pp, description: dex.text.get(move, 'en').shortDesc };
    return [{ id, level: Math.min(...levels) }];
  }).sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
  if (!learnset.some(move => move.level <= 5)) throw new Error('No starting moves: ' + entry.id);
  species[entry.id] = { gender: pokemon.gender || '', genderRatio: pokemon.genderRatio, learnset };
}
const natures = dex.natures.all().map(nature => ({ id: nature.id, name: nature.name, plus: nature.plus || null, minus: nature.minus || null }));
writeFileSync(resolve(__dirname, '../pokebros/data/battle-gen4.json'), JSON.stringify({ species, moves, natures }, null, 2) + '\n');
console.log(`Exported battle metadata for ${Object.keys(species).length} species/forms, ${Object.keys(moves).length} moves and ${natures.length} natures.`);
