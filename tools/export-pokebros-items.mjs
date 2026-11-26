// Maintainer-only sprite download. Pair with export-pokebros-items.ps1 to pack the atlas.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ITEMS } from '../pokebros/src/items.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(root, 'tmp/item-sprite-source');
await mkdir(output, { recursive: true });
const get = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response;
};
const commit = (await (await get('https://api.github.com/repos/pret/pokediamond/commits/master')).json()).sha;
const base = `https://raw.githubusercontent.com/pret/pokediamond/${commit}/`;
const tree = (await (await get(`https://api.github.com/repos/pret/pokediamond/git/trees/${commit}?recursive=1`)).json()).tree;
const files = new Set(tree.map(entry => entry.path));
const source = await (await get(base + 'arm9/src/itemtool.c')).text();
const constants = await (await get(base + 'include/constants/items.h')).text();
const ids = new Map([...constants.matchAll(/^#define ITEM_(\w+)\s+(\d+)\s*$/gm)].map(match => [match[1].toLowerCase().replaceAll('_', ''), Number(match[2])]));
const table = source.split('sItemIndexMappings[][4] = {')[1].split('};')[0];
const graphics = [...table.matchAll(/\{\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\}/g)].map(match => ({ graphic: Number(match[2]), palette: Number(match[3]) }));
const prefix = 'files/itemtool/itemdata/item_icon/';
const filename = (num, ext) => `narc_${String(num).padStart(4, '0')}.${ext}`;
const downloads = new Map();
function download(url, name) {
  if (!downloads.has(name)) downloads.set(name, get(url).then(response => response.arrayBuffer()).then(bytes => writeFile(resolve(output, name), Buffer.from(bytes))));
  return downloads.get(name);
}
const manifest = [];
for (const [index, item] of ITEMS.entries()) {
  const alias = { mail: 'grassmail', paralyzeheal: 'parlyzheal' }[item.id] || item.id;
  const mapping = graphics[ids.get(alias)];
  if (mapping && files.has(prefix + filename(mapping.graphic, 'png'))) {
    const png = filename(mapping.graphic, 'png'), pal = filename(mapping.palette, 'pal');
    await download(base + prefix + png, png);
    let palette;
    if (files.has(prefix + pal)) { palette = pal; await download(base + prefix + pal, pal); }
    manifest.push({ id: item.id, cell: index, png, palette, source: 'diamond' });
  } else {
    // Use classic item icons where the Diamond repository has no extracted PNG.
    // HGSS balls and Platinum's Griseous Orb also need this source.
    const name = item.name.toLowerCase().replaceAll('é', 'e').replaceAll("'", '').replaceAll(' ', '-') + '.png';
    await download('https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/' + name, name);
    manifest.push({ id: item.id, cell: index, png: name, source: 'pokeapi' });
  }
}
await writeFile(resolve(output, 'manifest.json'), JSON.stringify({ commit, items: manifest }, null, 2));
console.log(`Downloaded ${manifest.length} items: ${manifest.filter(item => item.source === 'diamond').length} Diamond sprites; ${manifest.filter(item => item.source !== 'diamond').map(item => item.id).join(', ')} from PokeAPI.`);
