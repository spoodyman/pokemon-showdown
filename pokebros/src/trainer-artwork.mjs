import { createHash } from 'node:crypto';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { PortalError } from './errors.mjs';

export const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const invalid = () => new PortalError(400, 'artwork-invalid');
function chunk(type, data = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const header = Buffer.alloc(4), checksum = Buffer.alloc(4);
  header.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([header, body, checksum]);
}

// The browser normalizes uploads to non-interlaced, 8-bit RGB/RGBA PNG.
// Validate the complete stream and re-encode it without metadata or trailing data.
// PNG structure: https://www.w3.org/TR/png/#11Chunks
export function normalizeArtwork(input, slot) {
  if (!['front', 'back', 'avatar'].includes(slot)) throw invalid();
  if (input.length > MAX_ARTWORK_BYTES) throw new PortalError(413, 'artwork-size');
  if (!input.subarray(0, 8).equals(signature)) throw invalid();
  let header, width, height, channels, ended = false, seenData = false, dataEnded = false;
  const data = [];
  for (let offset = 8; offset < input.length;) {
    if (offset + 12 > input.length) throw invalid();
    const size = input.readUInt32BE(offset), end = offset + 12 + size;
    if (end > input.length) throw invalid();
    const type = input.toString('ascii', offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(type) || crc32(input.subarray(offset + 4, end - 4)) !== input.readUInt32BE(end - 4)) throw invalid();
    const contents = input.subarray(offset + 8, end - 4);
    if (!header && type !== 'IHDR') throw invalid();
    if (type === 'IHDR') {
      if (header || size !== 13) throw invalid();
      header = contents; width = contents.readUInt32BE(0); height = contents.readUInt32BE(4);
      const limit = slot === 'avatar' ? 512 : 1024;
      if (!width || !height || width > limit || height > limit) throw new PortalError(413, 'artwork-size');
      if (contents[8] !== 8 || ![2, 6].includes(contents[9]) || contents[10] || contents[11] || contents[12]) throw invalid();
      channels = contents[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') {
      if (dataEnded) throw invalid();
      data.push(contents); seenData = true;
    } else if (type === 'IEND') {
      if (size || !seenData || end !== input.length) throw invalid();
      ended = true;
    } else {
      // Only the normalized RGB/RGBA format is accepted; no palette or animation chunks.
      if (type[0] === type[0].toUpperCase() || ['tRNS', 'acTL', 'fcTL', 'fdAT'].includes(type)) throw invalid();
      if (seenData) dataEnded = true;
    }
    offset = end;
  }
  if (!header || !ended) throw invalid();
  const stride = width * channels + 1, expected = stride * height;
  let pixels;
  try { pixels = inflateSync(Buffer.concat(data), { maxOutputLength: expected }); } catch { throw invalid(); }
  if (pixels.length !== expected) throw invalid();
  for (let offset = 0; offset < pixels.length; offset += stride) if (pixels[offset] > 4) throw invalid();
  return { width, height, bytes: Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND')]) };
}

export function readArtwork(req) {
  return new Promise((resolve, reject) => {
    let length = 0;
    const chunks = [];
    const cleanup = () => {
      req.off('data', data); req.off('end', end); req.off('error', fail); req.off('aborted', aborted);
      // A disconnected upload can emit an error after its aborted event.
      req.once('error', () => {});
    };
    const fail = error => { cleanup(); req.resume(); reject(error); };
    const aborted = () => fail(new PortalError(400, 'request'));
    const data = value => {
      length += value.length;
      if (length > MAX_ARTWORK_BYTES) { fail(new PortalError(413, 'artwork-size')); return; }
      chunks.push(value);
    };
    const end = () => { cleanup(); resolve(Buffer.concat(chunks)); };
    if (Number(req.headers['content-length']) > MAX_ARTWORK_BYTES) { fail(new PortalError(413, 'artwork-size')); return; }
    req.on('data', data); req.on('end', end); req.on('error', fail); req.on('aborted', aborted);
  });
}

export class TrainerArtwork {
  constructor(db) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS trainer_artwork (
      account TEXT NOT NULL REFERENCES accounts(id), slot TEXT NOT NULL CHECK(slot IN ('front','back','avatar')),
      image BLOB NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
      revision TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(account,slot)
    )`);
  }
  metadata(account) {
    return Object.fromEntries(this.db.prepare('SELECT slot,width,height,revision,updated FROM trainer_artwork WHERE account=?').all(account).map(row => [row.slot, {
      url: `/api/trainer-portal/accounts/${account}/artwork/${row.slot}?v=${row.revision}`,
      width: row.width, height: row.height, updated: row.updated,
    }]));
  }
  put(account, slot, input) {
    const { bytes, width, height } = normalizeArtwork(input, slot);
    const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
    this.db.prepare(`INSERT INTO trainer_artwork VALUES (?,?,?,?,?,?,?) ON CONFLICT(account,slot)
      DO UPDATE SET image=excluded.image,width=excluded.width,height=excluded.height,revision=excluded.revision,updated=excluded.updated`)
      .run(account, slot, bytes, width, height, revision, Date.now());
    return this.metadata(account);
  }
  remove(account, slot) {
    this.db.prepare('DELETE FROM trainer_artwork WHERE account=? AND slot=?').run(account, slot);
    return this.metadata(account);
  }
  get(account, slot) { return this.db.prepare('SELECT image FROM trainer_artwork WHERE account=? AND slot=?').get(account, slot); }
}
