import { readFileSync } from 'node:fs';

// Shared by collection rules and the Pokédex so move details and levels agree.
export const battle = JSON.parse(readFileSync(new URL('../data/battle-gen4.json', import.meta.url), 'utf8'));
