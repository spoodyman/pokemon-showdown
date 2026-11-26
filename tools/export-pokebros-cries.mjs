// Maintainer packaging only; the standalone application never contacts Showdown.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const assets = new URL('../pokebros/public/portal/assets/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('../pokebros/data/pokemon-gen4.json', import.meta.url), 'utf8'));
const manifest = Object.fromEntries(catalog.map(pokemon => [pokemon.id,
  // Showdown uses the base species cry for these generations, except Shaymin-Sky.
  (pokemon.id === 'shayminsky' ? 'shaymin-sky' : pokemon.baseSpecies.toLowerCase().replace(/[^a-z0-9]/g, '')) + '.mp3',
]));
const files = [...new Set(Object.values(manifest))];
await mkdir(new URL('pokemon-cries/', assets), { recursive: true });
const valid = bytes => bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224;
let completed = 0;
async function worker() {
  while (files.length) {
    const file = files.shift(), target = new URL('pokemon-cries/' + file, assets);
    let present = false;
    try { present = valid(await readFile(target)); } catch {}
    if (!present) {
      const response = await fetch('https://play.pokemonshowdown.com/audio/cries/' + file, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!valid(bytes)) throw new Error(`Invalid MP3: ${file}`);
      await writeFile(target, bytes);
    }
    if (++completed % 100 === 0) console.log(`${completed} cries packaged.`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(new URL('pokemon-cries.json', assets), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Packaged ${completed} cries for all ${catalog.length} supported species/forms.`);
