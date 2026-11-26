// Maintainer packaging only. No Showdown connection is needed by the running app.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';

const assets = new URL('../pokebros/public/portal/assets/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('../pokebros/data/pokemon-gen4.json', import.meta.url), 'utf8'));
const origin = 'https://play.pokemonshowdown.com/';
const source = origin + 'sprites/gen5ani-back/';
const listingResponse = await fetch(source);
if (!listingResponse.ok) throw new Error(`Back sprite listing: HTTP ${listingResponse.status}`);
const names = [...(await listingResponse.text()).matchAll(/href="(?:\.\/)?([a-z0-9-]+\.gif)"/g)].map(match => match[1]);
const byId = new Map(names.map(name => [name.slice(0, -4).replaceAll('-', ''), name]));
const manifest = {}, downloads = [], missing = [];
await mkdir(new URL('pokemon-back/', assets), { recursive: true });
await mkdir(new URL('battle/', assets), { recursive: true });
await mkdir(new URL('battle/fx/', assets), { recursive: true });
for (const pokemon of catalog) {
  const name = byId.get(pokemon.id);
  if (!name) { missing.push(pokemon.id); continue; }
  manifest[pokemon.id] = { file: `${pokemon.id}.gif` };
  downloads.push([source + name, `pokemon-back/${pokemon.id}.gif`]);
  const female = name.replace('.gif', '-f.gif');
  if (names.includes(female)) {
    manifest[pokemon.id].female = `${pokemon.id}-f.gif`;
    downloads.push([source + female, `pokemon-back/${pokemon.id}-f.gif`]);
  }
}
for (const track of ['dpp-trainer','hgss-johto-trainer','hgss-kanto-trainer']) downloads.push([origin + `audio/${track}.mp3`, `battle/${track}.mp3`]);
downloads.push([origin + 'audio/dpp-rival.mp3', 'battle/dpp-rival.mp3'], [origin + 'fx/bg-gen4.png', 'battle/bg-gen4.png']);
downloads.push(['https://jetta.vgmtreasurechest.com/soundtracks/pokemon-diamond-and-pearl-super-music-collection/qgkfvncz/1-21.%20Victory%21%20%28Trainer%20Battle%29.mp3', 'battle/dpp-victory-trainer.mp3']);
for (const name of ['pokeball','hitmarker','waterwisp','fireball','leaf1','electroball','iceball','shadowball','purplewisp','wisp','leftclaw','rightclaw']) {
  downloads.push([origin + `fx/${name}.png`, `battle/fx/${name}.png`]);
}
let completed = 0;
async function worker() {
  while (downloads.length) {
    const [url, filename] = downloads.shift(), target = new URL(filename, assets);
    let present = false;
    try { await access(target); present = true; } catch {}
    if (!present) {
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (filename.endsWith('.gif') && !/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) throw new Error(`Invalid GIF: ${filename}`);
      if (filename.endsWith('.png') && bytes.toString('ascii', 1, 4) !== 'PNG') throw new Error(`Invalid PNG: ${filename}`);
      if (filename.endsWith('.mp3') && bytes.toString('ascii', 0, 3) !== 'ID3' && !(bytes[0] === 255 && (bytes[1] & 224) === 224)) throw new Error(`Invalid MP3: ${filename}`);
      await writeFile(target, bytes);
    }
    if (++completed % 100 === 0) console.log(`${completed} battle assets packaged.`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(new URL('pokemon-back.json', assets), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Packaged ${completed} assets, including rear animations for ${Object.keys(manifest).length} supported species/forms.`);
if (missing.length) console.log(`Using the existing front/still fallback for: ${missing.join(', ')}.`);
