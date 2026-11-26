import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pokebros-overview-'));
  const p = new TrainerPortal(join(dir, 'accounts.db'));
  t.after(() => { p.close(); assert.equal(dirname(dir), resolve(tmpdir())); rmSync(dir, { recursive: true, force: true }); });
  for (const [id, role] of [['admin', 'admin'], ['bro', 'trainer'], ['other', 'trainer']]) {
    p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id, id, 'private-password', role, Date.now());
  }
  return p;
}
const changes = p => p.db.prepare('SELECT total_changes() AS n').get().n;
function starter(p) { p.pokemonCollection.claim('bro', p.pokemonCollection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code); }

test('admin overview projects new bags and empty collections without initializing or changing progress', t => {
  const p = fixture(t), before = changes(p);
  const view = p.trainerOverview('admin', 'bro');
  assert.deepEqual(view.collection, { services: { center: false, mart: false }, level: 5, starterChosen: false, party: [], box: [] });
  assert.deepEqual(view.bag.items.filter(i => i.quantity > 0).map(i => [i.id, i.quantity]), [['potion', 5], ['pokeball', 10]]);
  assert.equal(view.bag.coins, 10); assert.equal(view.battling, false);
  assert.equal(changes(p), before, 'Read-only overview does not initialize inventory, wallets or level rows');
  assert.deepEqual(Object.keys(view.account).sort(), ['active', 'artwork', 'created', 'gamertag', 'id', 'role']);
  assert.deepEqual(view.bag, p.missions.bag('bro'));
  assert.deepEqual(view.collection, p.pokemonCollection.get('bro'));
});

test('overview preserves current party/box details, depleted balances, held items and battle state', t => {
  const p = fixture(t), c = p.pokemonCollection;
  starter(p);
  for (let i = 0; i < 26; i++) c.receive('bro', i === 25 ? 'eevee' : 'pidgey', `fixture:${i}`);
  c.levelUp('bro');
  const first = c.get('bro').party[0];
  p.db.prepare("UPDATE pokemon_details SET hp=3,status='psn',held_item='leftovers' WHERE pokemon=?").run(first.id);
  p.missions.bag('bro');
  p.db.prepare("UPDATE trainer_items SET quantity=0 WHERE owner='bro' AND item IN ('potion','pokeball')").run();
  p.db.prepare("UPDATE trainer_items SET quantity=4 WHERE owner='bro' AND item='antidote'").run();
  p.missions.inventory.changeCoins('bro', -10);
  const collection = c.get('bro'), bag = p.missions.bag('bro'), before = changes(p);
  const view = p.trainerOverview('admin', 'bro');
  assert.deepEqual(view.collection, collection); assert.deepEqual(view.bag, bag);
  assert.equal(changes(p), before);
  assert.equal(view.collection.party.length, 6); assert.equal(view.collection.box.length, 21);
  assert.equal(view.collection.party.find(p => p.id === first.id).hp, 3);
  assert.ok([...view.collection.party, ...view.collection.box].every(p => p.level === 6 && p.moves.length && Object.values(p.ivs).every(v => v === 31)));
  const held = view.bag.items.find(i => i.id === 'leftovers');
  assert.equal(held.quantity, 0); assert.equal(held.heldQuantity, 1); assert.equal(held.ownedQuantity, 1);
  assert.equal(view.bag.coins, 0); assert.equal(view.bag.items.find(i => i.id === 'potion').quantity, 0);
  p.chapters.chooseRivalStarter('admin', {});
  p.missions.start('bro', {});
  const active = p.missions.active('bro'), during = changes(p);
  assert.equal(p.trainerOverview('admin', 'bro').battling, true);
  assert.deepEqual(p.missions.active('bro'), active); assert.equal(changes(p), during);
});

test('only active admins can inspect; disabled targets stay disabled and player ownership checks remain intact', t => {
  const p = fixture(t); starter(p);
  const pokemon = p.pokemonCollection.get('bro').party[0];
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='bro'").run();
  const before = changes(p), view = p.trainerOverview('admin', 'bro');
  assert.equal(view.account.active, false); assert.equal(view.collection.party[0].id, pokemon.id);
  assert.equal(changes(p), before);
  assert.throws(() => p.pokemonCollection.get('bro'), { code: 'forbidden' });
  assert.throws(() => p.missions.bag('bro'), { code: 'forbidden' });
  assert.throws(() => p.pokemonCollection.owned('other', pokemon.id), { code: 'pokemon-missing' });
  for (const actor of ['bro', 'other', 'missing']) assert.throws(() => p.trainerOverview(actor, 'bro'), { code: 'forbidden' });
  assert.throws(() => p.trainerOverview('admin', 'missing'), { code: 'trainer-missing' });
  assert.equal(p.trainerOverview('admin', 'admin').account.role, 'admin');
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='admin'").run();
  assert.throws(() => p.trainerOverview('admin', 'bro'), { code: 'forbidden' });
});

test('overview API requires admin, is read only and never replaces the signed-in trainer collection', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pokebros-overview-api-'));
  const app = createApp({ database: join(dir, 'accounts.db') });
  t.after(async () => { await new Promise(r => app.server.close(r)); assert.equal(dirname(dir), resolve(tmpdir())); rmSync(dir, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Admin', 'test-only-password-123');
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const request = async (route, cookie = '', body) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`, {
      method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0], cache: response.headers.get('cache-control') };
  };
  const admin = (await request('login', '', { gamertag: 'Admin', password: 'test-only-password-123' })).cookie;
  const code = (await request('accounts', admin, { gamertag: 'Bro' })).body.accessCode;
  const bro = (await request('login', '', { gamertag: 'Bro', password: code })).cookie;
  starter(app.accounts);
  for (const cookie of ['', bro]) for (const target of ['bro', 'admin', 'missing']) {
    assert.equal((await request(`accounts/${target}/overview`, cookie)).status, 403);
  }
  const result = await request('accounts/bro/overview', admin);
  assert.equal(result.status, 200); assert.match(result.cache, /no-store/);
  assert.equal(result.body.version, 0); assert.equal(result.body.collection.party[0].species, 'bulbasaur');
  assert.equal(result.body.account.id, 'bro'); assert.ok(!('accessCode' in result.body.account)); assert.ok(!('password' in result.body.account));
  assert.equal((await request('accounts/missing/overview', admin)).status, 404);
  assert.notEqual((await request('accounts/bro/overview', admin, { coins: 999, expectedAccount: 'admin' })).status, 200);
  assert.equal((await request('collection', admin)).body.party.length, 0);
  assert.equal((await request('bag', admin)).body.coins, 10);
  app.accounts.db.prepare("UPDATE accounts SET active=0 WHERE id='bro'").run();
  assert.equal((await request('accounts/bro/overview', admin)).body.account.active, false);
  await request('adventure/reset', admin, { confirmation: 'RESET', version: 0, expectedAccount: 'admin' });
  const reset = await request('accounts/bro/overview', admin);
  assert.equal(reset.body.version, 1); assert.equal(reset.body.collection.party.length, 0); assert.equal(reset.body.bag.coins, 10);
});
