import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { createApp } from '../server.mjs';

test('training API authenticates owners, rejects forged edits and persists valid changes', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-training-'));
  const app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => {
    await new Promise(resolve => app.server.close(resolve));
    assert.equal(dirname(directory), resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  });
  await app.accounts.provisionAdmin('Admin', 'test-only-password-123');
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}/api/trainer-portal/`;
  const request = async (route, cookie = '', method = 'GET', body, extra = {}) => {
    const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1', cookie, ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', 'POST', { gamertag: 'Admin', password: 'test-only-password-123' })).cookie;
  const created = await request('accounts', admin, 'POST', { gamertag: 'Trainer' });
  const trainer = (await request('login', '', 'POST', { gamertag: 'Trainer', password: created.body.accessCode })).cookie;
  const collection = app.accounts.pokemonCollection;
  const pokemon = collection.claim('trainer', collection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code).pokemon;
  const route = `collection/${pokemon.id}/training`;
  const changes = { nature: 'modest', ability: 'Overgrow', moves: ['growl','tackle'], expectedAccount: 'trainer' };
  assert.equal((await request(route)).status, 403);
  assert.equal((await request(route, '', 'PATCH', changes)).status, 403);
  assert.equal((await request(route, admin)).status, 404);
  assert.equal((await request(route, admin, 'PATCH', { ...changes, expectedAccount: 'admin' })).status, 404);
  for (const headers of [{ 'X-Portal-Request': '' }, { Origin: 'https://example.invalid' }]) {
    assert.equal((await request(route, trainer, 'PATCH', changes, headers)).status, 403);
  }
  assert.equal((await request(route, trainer, 'PATCH', { ...changes, expectedAccount: 'admin' })).status, 403);
  assert.equal((await request(route, trainer, 'PATCH', { ...changes, moves: ['leechseed'] })).body.error, 'pokemon-move-level');
  assert.equal((await request(route, trainer, 'PATCH', { ...changes, ability: 'Chlorophyll' })).body.error, 'pokemon-ability');
  assert.equal((await request(route, trainer, 'PATCH', { ...changes, hp: 999 })).status, 400);
  const options = await request(route, trainer);
  assert.equal(options.status, 200); assert.equal(options.body.natures.length, 25);
  assert.deepEqual(options.body.moves.map(move => move.id), ['tackle','growl']);
  const saved = await request(route, trainer, 'PATCH', changes);
  assert.equal(saved.status, 200); assert.equal(saved.body.party[0].nature.id, 'modest');
  assert.deepEqual(saved.body.party[0].moves.map(move => move.id), ['growl','tackle']);
  assert.deepEqual((await request('collection', trainer)).body, saved.body);
  await request('accounts/trainer', admin, 'PATCH', { active: false });
  assert.equal((await request(route, trainer)).status, 403);
  assert.equal((await request(route, trainer, 'PATCH', changes)).status, 403);
});
