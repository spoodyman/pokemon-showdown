// Maintainer asset packaging only; Pokébros serves these files locally.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
const catalog = JSON.parse(await readFile(new URL('../pokebros/data/pokemon-gen4.json', import.meta.url), 'utf8'));
const destination = new URL('../pokebros/public/portal/assets/pokemon-idle/', import.meta.url);
const source = 'https://play.pokemonshowdown.com/sprites/gen5ani/';
const listingResponse = await fetch(source);
if (!listingResponse.ok) throw new Error(`Sprite listing: HTTP ${listingResponse.status}`);
const listing = await listingResponse.text();
const names = [...listing.matchAll(/href="(?:\.\/)?([a-z0-9-]+\.gif)"/g)].map(match => match[1]);
const byId = new Map(names.map(name => [name.slice(0, -4).replaceAll('-', ''), name]));
const manifest = {}, downloads = [], missing = [];
for (const pokemon of catalog) {
  const name = byId.get(pokemon.id);
  if (!name) { missing.push(pokemon.id); continue; }
  manifest[pokemon.id] = { file: `${pokemon.id}.gif`, source: name };
  downloads.push([name, `${pokemon.id}.gif`]);
  const female = name.replace('.gif', '-f.gif');
  if (names.includes(female)) {
    manifest[pokemon.id].female = `${pokemon.id}-f.gif`;
    downloads.push([female, `${pokemon.id}-f.gif`]);
  }
}
await mkdir(destination, { recursive: true });
let completed = 0;
async function worker() {
  while (downloads.length) {
    const [name, filename] = downloads.shift();
    const target = new URL(filename, destination);
    let present = false;
    try { await access(target); present = true; } catch {}
    if (!present) {
      const response = await fetch(source + name, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) throw new Error(`Invalid GIF: ${name}`);
      await writeFile(target, bytes);
    }
    completed++;
    if (completed % 100 === 0) console.log(`${completed} idle sprites packaged.`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(new URL('../pokemon-idle.json', destination), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Packaged ${completed} local animations for ${Object.keys(manifest).length} supported species/forms.`);
if (missing.length) console.log(`Keeping the existing still sprite for: ${missing.join(', ')}.`);
