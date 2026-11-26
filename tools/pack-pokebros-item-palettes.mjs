// Preserve the source pixel indices; replace only the palette for shared Diamond graphics.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
const source = new URL('../tmp/item-sprite-source/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', source)));
function chunk(type, data) {
  const contents = Buffer.concat([Buffer.from(type), data]), header = Buffer.alloc(4), checksum = Buffer.alloc(4);
  header.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(contents));
  return Buffer.concat([header, contents, checksum]);
}
for (const item of manifest.items) {
  const png = readFileSync(new URL(item.png, source));
  if (item.source !== 'diamond') { writeFileSync(new URL(item.id + '.png', source), png); continue; }
  const colors = item.palette && readFileSync(new URL(item.palette, source), 'utf8').trim().split(/\r?\n/).slice(3, 19).flatMap(line => line.trim().split(/\s+/).map(Number));
  const chunks = [png.subarray(0, 8)];
  for (let offset = 8; offset < png.length;) {
    const size = png.readUInt32BE(offset), type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'PLTE') {
      chunks.push(colors ? chunk('PLTE', Buffer.from(colors)) : png.subarray(offset, offset + 12 + size));
      chunks.push(chunk('tRNS', Buffer.from([0])));
    } else if (type !== 'tRNS') chunks.push(png.subarray(offset, offset + 12 + size));
    offset += 12 + size;
  }
  writeFileSync(new URL(item.id + '.png', source), Buffer.concat(chunks));
}
const cells = Object.fromEntries(manifest.items.map(item => [item.id, item.cell]));
writeFileSync(new URL('../pokebros/public/portal/item-art.js', import.meta.url), `'use strict';
globalThis.PokeItemArt = { cells: ${JSON.stringify(cells)},
  html(id) {
    const cell = this.cells[String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '')];
    return cell === undefined ? '' : \`<span class="item-pixel" aria-hidden="true" style="--item-x:\${-(cell % 12) * 32}px;--item-y:\${-Math.floor(cell / 12) * 32}px"></span>\`;
  }
};
`);
