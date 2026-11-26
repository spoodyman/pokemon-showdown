import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { createApp } from '../server.mjs';
import { MAX_ARTWORK_BYTES, normalizeArtwork } from '../src/trainer-artwork.mjs';
import { importAccounts } from '../tools/import-accounts.mjs';
import { request as httpRequest } from 'node:http';

function chunk(type, data = Buffer.alloc(0)) {
  const header = Buffer.alloc(4), checksum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]);
  header.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([header, body, checksum]);
}
function png({ width = 2, height = 3, color = 6, filter = 0, interlace = 0, pixels, metadata = false, value = 0 } = {}) {
  const header = Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height, 4);header[8] = 8;header[9] = color;header[12] = interlace;
  const raw = pixels || Buffer.alloc(((color === 6 ? 4 : 3) * width + 1) * height, value);
  if (!pixels) for (let y = 0; y < height; y++) raw[y * ((color === 6 ? 4 : 3) * width + 1)] = filter;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), ...(metadata ? [chunk('tEXt', Buffer.from('Private\0Remove this metadata'))] : []), chunk('IDAT', deflateSync(raw)), chunk('IEND')]);
}

test('artwork normalization preserves dimensions and transparency and strips metadata', () => {
  const normalized = normalizeArtwork(png({ metadata: true }), 'front');
  assert.equal(normalized.width, 2);assert.equal(normalized.height, 3);
  assert.deepEqual(normalized.bytes, png());
  assert.equal(normalized.bytes.includes(Buffer.from('Private')), false);
  assert.equal(normalizeArtwork(png({ color: 2 }), 'back').height, 3);
});

test('artwork rejects corrupt, oversized, disguised and decompression-bomb images', () => {
  const corrupt = Buffer.from(png());corrupt[corrupt.length - 1] ^= 1;
  const bad = [Buffer.from('<svg onload="alert(1)"></svg>'), Buffer.from('not a PNG'), corrupt, png().subarray(0, 40), Buffer.concat([png(), Buffer.from('trailing')]), png({ filter: 5 }), png({ interlace: 1 }), png({ pixels: Buffer.alloc(2000000) }), png({ pixels: Buffer.alloc(1) })];
  for (const value of bad) assert.throws(() => normalizeArtwork(value, 'front'), error => error.code === 'artwork-invalid');
  for (const [value, slot] of [[png({ width: 1025 }), 'front'], [png({ width: 513 }), 'avatar'], [Buffer.alloc(MAX_ARTWORK_BYTES + 1), 'front']]) {
    assert.throws(() => normalizeArtwork(value, slot), error => error.code === 'artwork-size');
  }
  assert.throws(() => normalizeArtwork(png(), 'side'), error => error.code === 'artwork-invalid');
});

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-artwork-'));
  const filename = join(directory, 'accounts.db');
  let app = createApp({ database: filename }), base;
  const start = async () => { await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));base = `http://127.0.0.1:${app.server.address().port}`; };
  await app.accounts.provisionAdmin('ArtAdmin', 'test-only-password-123');await start();
  t.after(async () => {
    if (app.server.listening) await new Promise(resolve => app.server.close(resolve));
    assert.equal(dirname(directory), resolve(tmpdir()));rmSync(directory, { recursive: true, force: true });
  });
  const request = async (route, cookie = '', method = 'GET', body, headers = {}) => {
    const response = await fetch(base + '/api/trainer-portal/' + route, { method, headers: { cookie, 'X-Portal-Request': '1', 'Content-Type': Buffer.isBuffer(body) ? 'image/png' : 'application/json', ...headers }, ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }) });
    return { status: response.status, headers: response.headers, body: method === 'HEAD' ? null : response.headers.get('content-type')?.startsWith('image/') ? Buffer.from(await response.arrayBuffer()) : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', 'POST', { gamertag: 'ArtAdmin', password: 'test-only-password-123', admin: true })).cookie;
  const ownerCode = (await request('accounts', admin, 'POST', { gamertag: 'ArtBro' })).body.accessCode;
  const owner = (await request('login', '', 'POST', { gamertag: 'ArtBro', password: ownerCode })).cookie;
  const otherCode = (await request('accounts', admin, 'POST', { gamertag: 'OtherBro' })).body.accessCode;
  const other = (await request('login', '', 'POST', { gamertag: 'OtherBro', password: otherCode })).cookie;
  return { request, admin, owner, other, filename, directory, get app() { return app; }, get base() { return base; }, async reopen(database = filename) { await new Promise(resolve => app.server.close(resolve));app = createApp({ database });await start(); } };
}

test('only admins edit artwork; authenticated owners and admins may view it', async t => {
  const f = await fixture(t), route = 'accounts/artbro/artwork/front';
  for (const cookie of ['', f.owner, f.other]) {
    assert.equal((await f.request(route, cookie, 'PUT', png())).status, 403);
    assert.equal((await f.request(route, cookie, 'DELETE')).status, 403);
  }
  for (const headers of [{ Origin: 'https://attacker.example' }, { 'X-Portal-Request': '' }]) {
    assert.equal((await f.request(route, f.admin, 'PUT', png(), headers)).status, 403);
    assert.equal((await f.request(route, f.admin, 'DELETE', undefined, headers)).status, 403);
  }
  assert.equal((await f.request(route, f.admin, 'PUT', png(), { 'Content-Type': 'image/svg+xml' })).status, 415);
  assert.equal((await f.request(route, f.admin, 'PUT', png())).status, 200);
  for (const cookie of ['', f.other]) assert.equal((await f.request(route, cookie)).status, 403);
  for (const cookie of [f.admin, f.owner]) {
    const image = await f.request(route, cookie);assert.equal(image.status, 200);assert.deepEqual(image.body, png());
    assert.equal(image.headers.get('cache-control'), 'no-store');assert.equal(image.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(image.headers.get('content-type'), 'image/png');
    assert.equal((await f.request(route, cookie, 'HEAD')).headers.get('content-length'), String(png().length));
  }
  assert.equal((await f.request('accounts/noone/artwork/front', f.admin, 'PUT', png())).status, 404);
  assert.equal((await f.request('accounts/artbro/artwork/side', f.admin, 'PUT', png())).status, 405);
});

test('independent artwork slots persist through restart, promotion and database import', async t => {
  const f = await fixture(t), route = 'accounts/artbro/artwork/';
  const before = f.app.accounts.db.prepare('SELECT * FROM accounts WHERE id=?').get('artbro');
  const sessions = f.app.accounts.db.prepare('SELECT * FROM sessions ORDER BY token').all();
  const first = (await f.request(route + 'front', f.admin, 'PUT', png())).body.artwork.front;
  await f.request(route + 'back', f.admin, 'PUT', png({ value: 5 }));
  await f.request(route + 'avatar', f.admin, 'PUT', png({ width: 4, height: 4 }));
  const metadata = (await f.request('session', f.owner)).body.account.artwork;
  assert.deepEqual(Object.keys(metadata).sort(), ['avatar', 'back', 'front']);
  assert.deepEqual(f.app.accounts.db.prepare('SELECT * FROM accounts WHERE id=?').get('artbro'), before);
  assert.deepEqual(f.app.accounts.db.prepare('SELECT * FROM sessions ORDER BY token').all(), sessions);
  const replaced = (await f.request(route + 'front', f.admin, 'PUT', png({ width: 3 }))).body.artwork;
  assert.notEqual(replaced.front.url, first.url);assert.deepEqual(replaced.back, metadata.back);assert.deepEqual(replaced.avatar, metadata.avatar);
  const removed = await f.request(route + 'back', f.admin, 'DELETE');
  assert.deepEqual(Object.keys(removed.body.artwork).sort(), ['avatar', 'front']);
  assert.equal((await f.request(route + 'back', f.owner)).status, 404);
  assert.equal((await f.request(route + 'back', f.admin, 'DELETE')).status, 200);
  await f.reopen();assert.deepEqual((await f.request(route + 'front', f.owner)).body, png({ width: 3 }));
  assert.equal((await f.request('accounts/artbro', f.admin, 'PATCH', { role: 'admin' })).status, 200);
  assert.equal((await f.request(route + 'back', f.admin, 'PUT', png())).status, 200);
  assert.equal((await f.request('accounts/artadmin/artwork/avatar', f.admin, 'PUT', png())).status, 200);
  const imported = join(f.directory, 'imported.db');await importAccounts(f.filename, imported);await f.reopen(imported);
  assert.deepEqual((await f.request(route + 'front', f.admin)).body, png({ width: 3 }));
  assert.equal((await f.request('accounts', f.admin)).body.accounts.find(account => account.id === 'artbro').artwork.avatar.width, 4);
});

test('failed uploads keep existing artwork, and byte limits return a readable error', async t => {
  const f = await fixture(t), route = 'accounts/artbro/artwork/avatar';
  await f.request(route, f.admin, 'PUT', png());
  for (const bytes of [Buffer.from('bad'), png({ width: 513 }), Buffer.alloc(MAX_ARTWORK_BYTES + 1)]) {
    const response = await f.request(route, f.admin, 'PUT', bytes);
    assert.ok([400, 413].includes(response.status));assert.match(response.body.error, /^artwork-/);
    assert.deepEqual((await f.request(route, f.owner)).body, png());
  }
});

test('chunked oversized and interrupted uploads leave the server and saved image intact', async t => {
  const f = await fixture(t), route = 'accounts/artbro/artwork/front';
  await f.request(route, f.admin, 'PUT', png());
  const options = { method: 'PUT', headers: { Cookie: f.admin, 'Content-Type': 'image/png', 'X-Portal-Request': '1' } };
  const oversized = await new Promise((resolveResponse, reject) => {
    const request = httpRequest(f.base + '/api/trainer-portal/' + route, options, response => {
      let body = '';response.on('data', data => body += data);response.on('end', () => resolveResponse({ status: response.statusCode, body: JSON.parse(body) }));
    });
    request.on('error', reject);
    for (let i = 0; i < 81; i++) request.write(Buffer.alloc(65536));
    request.end();
  });
  assert.equal(oversized.status, 413);assert.equal(oversized.body.error, 'artwork-size');
  await new Promise(resolveClosed => {
    const request = httpRequest(f.base + '/api/trainer-portal/' + route, options);
    request.on('error', () => {});request.on('close', resolveClosed);
    request.write(png().subarray(0, 24));setTimeout(() => request.destroy(), 30);
  });
  assert.deepEqual((await f.request(route, f.owner)).body, png());
});
