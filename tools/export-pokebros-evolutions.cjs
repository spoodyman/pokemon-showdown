'use strict';
// Maintainer-only export. The standalone app reads this snapshot, never Showdown.
const { readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Dex } = require('../dist/sim/dex');
const dex = Dex.mod('gen4');
const catalog = JSON.parse(readFileSync(resolve(__dirname, '../pokebros/data/pokemon-gen4.json'), 'utf8'));
const supported = new Set(catalog.map(p => p.id));
const rules = catalog.flatMap(entry => {
  const p = dex.species.get(entry.id), from = dex.species.get(p.prevo).id;
  if (!p.prevo || !supported.has(from)) return [];
  return [{ from, to: entry.id, type: p.evoType || 'level', level: p.evoLevel || null,
    item: p.evoItem ? dex.items.get(p.evoItem).id : null, condition: p.evoCondition || '',
    gender: ['M', 'F'].includes(p.gender) ? p.gender : null }];
});
writeFileSync(resolve(__dirname, '../pokebros/data/evolutions-gen4.json'), JSON.stringify(rules, null, 2) + '\n');
console.log(`Exported ${rules.length} Gen 4 evolution rules.`);
