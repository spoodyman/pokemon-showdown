import { readFileSync } from 'node:fs';
import { battle } from './battle-data.mjs';

// A checked-in snapshot: starting Pokébros never loads or builds Showdown.
const pokemon = JSON.parse(readFileSync(new URL('../data/pokemon-gen4.json', import.meta.url), 'utf8'))
  .map(entry => ({ ...entry, learnset: battle.species[entry.id].learnset }));
export function getTrainerPokedex() {
  return pokemon;
}

export function getPokedexMoves() {
  return battle.moves;
}
