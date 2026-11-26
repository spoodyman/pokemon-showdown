import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { createApp } from '../server.mjs';
import { importAccounts } from '../tools/import-accounts.mjs';

function png(width = 2) {
  const chunk = (type, data) => {
    const header = Buffer.alloc(4), checksum = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]);
    header.writeUInt32BE(data.length); checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([header, body, checksum]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(3, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.alloc((width * 4 + 1) * 3))), chunk('IEND', Buffer.alloc(0))]);
}
async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-npcs-')), filename = join(directory, 'accounts.db');
  let app = createApp({ database: filename }), base;
  const start = async () => { await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${app.server.address().port}`; };
  await app.accounts.provisionAdmin('NpcAdmin', 'test-only-password-123'); await start();
  t.after(async () => {
    if (app.server.listening) await new Promise(resolve => app.server.close(resolve));
    assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true });
  });
  const request = async (route, cookie = '', method = 'GET', body, headers = {}) => {
    const response = await fetch(base + '/api/trainer-portal/' + route, { method, headers: { cookie, 'X-Portal-Request': '1', 'Content-Type': Buffer.isBuffer(body) ? 'image/png' : 'application/json', ...headers }, ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }) });
    return { status: response.status, headers: response.headers, body: method === 'HEAD' ? null : response.headers.get('content-type')?.startsWith('image/') ? Buffer.from(await response.arrayBuffer()) : await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', 'POST', { gamertag: 'NpcAdmin', password: 'test-only-password-123', admin: true })).cookie;
  const code = (await request('accounts', admin, 'POST', { gamertag: 'NpcBro' })).body.accessCode;
  const trainer = (await request('login', '', 'POST', { gamertag: 'NpcBro', password: code })).cookie;
  return { admin, trainer, request, filename, directory, get app() { return app; }, async reopen(database = filename) { await new Promise(resolve => app.server.close(resolve)); app = createApp({ database }); await start(); } };
}

test('admins configure thirteen fixed NPC roles with validated names without changing trainer accounts', async t => {
  const f = await fixture(t);
  const accounts = f.app.accounts.db.prepare('SELECT * FROM accounts ORDER BY id').all();
  const sessions = f.app.accounts.db.prepare('SELECT * FROM sessions ORDER BY token').all();
  for (const cookie of ['', f.trainer]) {
    assert.equal((await f.request('npcs', cookie)).status, 403);
    assert.equal((await f.request('npcs/nurse', cookie, 'PATCH', { name: 'Joy' })).status, 403);
  }
  const npcs = (await f.request('npcs', f.admin)).body.npcs;
  assert.equal(npcs.length, 13); assert.equal(new Set(npcs.map(npc => npc.id)).size, 13);
  assert.equal(npcs.find(npc => npc.id === 'professor').label, 'Professor');
  assert.equal((await f.request('npcs/professor', f.admin, 'PATCH', { name: 'Professor Oak' })).body.npc.name, 'Professor Oak');
  assert.deepEqual(npcs.slice(0, 3).map(npc => npc.label), ['Nurse', 'Team Rocket Grunt', 'Rival']);
  assert.deepEqual(npcs.filter(npc => npc.role === 'gym-leader').map(npc => npc.gym), [1, 2, 3, 4, 5, 6, 7, 8]);
  const result = await f.request('npcs/nurse', f.admin, 'PATCH', { name: '  Nurse José  ' });
  assert.equal(result.body.npc.name, 'Nurse José'); assert.equal(result.body.npc.role, 'nurse');
  for (const name of ['', ' ', 'x'.repeat(41), 'two\nlines', 3, null]) assert.equal((await f.request('npcs/nurse', f.admin, 'PATCH', { name })).status, 400);
  assert.equal((await f.request('npcs/nurse', f.admin, 'PATCH', { name: 'Rival', role: 'rival' })).status, 400);
  assert.equal((await f.request('npcs/missing', f.admin, 'PATCH', { name: 'Missing' })).status, 404);
  assert.equal((await f.request('npcs/nurse', f.admin, 'PATCH', { name: 'Blocked' }, { Origin: 'https://attacker.example' })).status, 403);
  assert.equal((await f.request('npcs/nurse', f.admin, 'PATCH', { name: 'Blocked' }, { 'X-Portal-Request': '' })).status, 403);
  assert.deepEqual(f.app.accounts.db.prepare('SELECT * FROM accounts ORDER BY id').all(), accounts);
  assert.deepEqual(f.app.accounts.db.prepare('SELECT * FROM sessions ORDER BY token').all(), sessions);
});

test('NPC artwork editing is admin-only; trainers may view the rival for their mission', async t => {
  const f = await fixture(t), route = 'npcs/nurse/artwork/';
  for (const cookie of ['', f.trainer]) {
    for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) assert.equal((await f.request(route + 'front', cookie, method, method === 'PUT' ? png() : undefined)).status, 403);
  }
  for (const slot of ['front', 'back', 'avatar']) assert.equal((await f.request(route + slot, f.admin, 'PUT', png())).status, 200);
  for (const slot of ['front', 'back', 'avatar']) {
    const rival = 'npcs/rival/artwork/' + slot;
    assert.equal((await f.request(rival, f.admin, 'PUT', png())).status, 200);
    assert.deepEqual((await f.request(rival, f.trainer)).body, png());
    assert.equal((await f.request(rival, f.trainer, 'HEAD')).status, 200);
    assert.equal((await f.request(rival)).status, 403);
    for (const method of ['PUT', 'DELETE']) assert.equal((await f.request(rival, f.trainer, method, method === 'PUT' ? png() : undefined)).status, 403);
  }
  assert.equal((await f.request('npcs/gym-leader-8/artwork/front', f.admin, 'PUT', png(4))).status, 200);
  for (const slot of ['front', 'back', 'avatar']) {
    const shopRoute = `npcs/shopkeeper/artwork/${slot}`;
    assert.equal((await f.request(shopRoute, f.admin, 'PUT', png())).status, 200);
    assert.equal((await f.request(shopRoute, f.trainer)).status, 200);
    assert.equal((await f.request(shopRoute, f.trainer, 'PUT', png())).status, 403);
    assert.equal((await f.request(shopRoute, f.trainer, 'DELETE')).status, 403);
  }
  const before = (await f.request('npcs', f.admin)).body.npcs.find(npc => npc.id === 'nurse').artwork;
  const updated = (await f.request(route + 'front', f.admin, 'PUT', png(3))).body.artwork;
  assert.notEqual(updated.front.url, before.front.url); assert.deepEqual(updated.back, before.back); assert.deepEqual(updated.avatar, before.avatar);
  const image = await f.request(route + 'front', f.admin);
  assert.deepEqual(image.body, png(3)); assert.equal(image.headers.get('content-type'), 'image/png'); assert.equal(image.headers.get('cache-control'), 'no-store');
  assert.equal((await f.request(route + 'front', f.admin, 'HEAD')).headers.get('content-length'), String(png(3).length));
  for (const headers of [{ Origin: 'https://attacker.example' }, { 'X-Portal-Request': '' }]) {
    assert.equal((await f.request(route + 'front', f.admin, 'PUT', png(), headers)).status, 403);
    assert.equal((await f.request(route + 'front', f.admin, 'DELETE', undefined, headers)).status, 403);
  }
  assert.equal((await f.request(route + 'front', f.admin, 'PUT', Buffer.from('bad PNG'))).status, 400);
  assert.equal((await f.request(route + 'avatar', f.admin, 'PUT', png(513))).status, 413);
  assert.equal((await f.request(route + 'front', f.admin, 'PUT', png(), { 'Content-Type': 'image/svg+xml' })).status, 415);
  assert.deepEqual((await f.request(route + 'front', f.admin)).body, png(3));
  assert.equal((await f.request('npcs/missing/artwork/front', f.admin, 'PUT', png())).status, 404);
  assert.equal((await f.request('npcs/nurse/artwork/side', f.admin, 'PUT', png())).status, 405);
  const removed = (await f.request(route + 'back', f.admin, 'DELETE')).body.artwork;
  assert.deepEqual(Object.keys(removed).sort(), ['avatar', 'front']);
  assert.equal((await f.request(route + 'back', f.admin)).status, 404);
  assert.deepEqual((await f.request('npcs/gym-leader-8/artwork/front', f.admin)).body, png(4));
});

test('NPC names and all three image slots survive restart and database import without reseeding edits', async t => {
  const f = await fixture(t);
  await f.request('npcs/professor', f.admin, 'PATCH', { name: 'Professor Oak' });
  for (const slot of ['front', 'back', 'avatar']) await f.request(`npcs/professor/artwork/${slot}`, f.admin, 'PUT', png());
  await f.request('npcs/gym-leader-1', f.admin, 'PATCH', { name: 'Brock' });
  for (const slot of ['front', 'back', 'avatar']) await f.request(`npcs/gym-leader-1/artwork/${slot}`, f.admin, 'PUT', png());
  const expected = (await f.request('npcs', f.admin)).body.npcs;
  await f.reopen(); assert.deepEqual((await f.request('npcs', f.admin)).body.npcs, expected);
  const imported = join(f.directory, 'imported.db'); await importAccounts(f.filename, imported); await f.reopen(imported);
  assert.deepEqual((await f.request('npcs', f.admin)).body.npcs, expected);
  for (const slot of ['front', 'back', 'avatar']) assert.deepEqual((await f.request(`npcs/gym-leader-1/artwork/${slot}`, f.admin)).body, png());
  for (const slot of ['front', 'back', 'avatar']) assert.deepEqual((await f.request(`npcs/professor/artwork/${slot}`, f.admin)).body, png());
});
