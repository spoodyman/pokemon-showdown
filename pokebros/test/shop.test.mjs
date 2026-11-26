import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';
import { ITEMS, HELD_ITEMS, ITEM_BY_ID } from '../src/items.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-shop-')), filename = join(directory, 'accounts.db');
  let p = new TrainerPortal(filename);
  t.after(() => { p.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'],['bro','trainer'],['other','trainer']]) p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id, id, 'fixture', role, Date.now());
  p.db.prepare('INSERT INTO chapter_completions VALUES (4,?,?)').run(Date.now(), 'admin');
  const starter = p.pokemonCollection.claim('bro', p.pokemonCollection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code).pokemon;
  return { get p() { return p; }, starter, reopen() { p.close(); p = new TrainerPortal(filename); void p.db; } };
}
const trade = (action, item = 'potion', quantity = 1) => ({ action, item, quantity, requestId: randomUUID(), expectedAccount: 'bro' });
const hold = item => ({ action: 'hold', item, requestId: randomUUID(), expectedAccount: 'bro' });
const qty = (bag, item) => bag.items.find(entry => entry.id === item).quantity;
function stock(p, item, quantity = 1) { p.missions.bag('bro'); p.db.prepare('UPDATE trainer_items SET quantity=? WHERE owner=? AND item=?').run(quantity, 'bro', item); }

test('shop covers all 210 standard Showdown Gen 1–4 items and medicines, with local sprite coverage', () => {
  const supported = engine.Dex.mod('gen4').items.all().filter(item => item.exists && item.gen > 0 && item.gen <= 4 && !item.isNonstandard).map(item => item.id).sort();
  assert.equal(supported.length, 210); assert.deepEqual(HELD_ITEMS.map(item => item.id).sort(), supported);
  assert.equal(ITEMS.length, 223); assert.equal(new Set(ITEMS.map(item => item.id)).size, 223);
  assert.ok(ITEMS.every(item => item.description && Number.isSafeInteger(item.price) && item.price >= 2 && item.sellPrice === Math.floor(item.price / 2)));
  assert.ok(!ITEMS.some(item => item.id === 'assaultvest'));
  const sandbox = {}; runInNewContext(readFileSync(new URL('../public/portal/item-art.js', import.meta.url), 'utf8'), sandbox);
  assert.deepEqual(Object.keys(sandbox.PokeItemArt.cells).sort(), ITEMS.map(item => item.id).sort());
  const sprite = readFileSync(new URL('../public/portal/assets/items-gen4.png', import.meta.url));
  assert.equal(sprite.readUInt32BE(16), 384); assert.equal(sprite.readUInt32BE(20), 608);
});

test('ownership caps distinguish held battle effects from medicine, Balls and evolution-only items', () => {
  for (const id of ['leftovers', 'metalcoat', 'kingsrock', 'razorclaw', 'choicescarf', 'griseousorb', 'toxicorb', 'laggingtail', 'fullincense',
    'lightclay', 'gripclaw', 'heatrock', 'damprock', 'icyrock', 'smoothrock', 'oranberry', 'lumberry', 'chopleberry', 'custapberry', 'berryjuice']) {
    assert.equal(ITEM_BY_ID.get(id).maxOwned, 1, id);
  }
  for (const id of ['pokeball', 'greatball', 'ultraball', 'masterball', 'thunderstone', 'firestone', 'dragonscale', 'reapercloth', 'helixfossil',
    'potion', 'revive', 'antidote', 'razzberry', 'pomegberry', 'mail']) assert.equal(ITEM_BY_ID.get(id).maxOwned, null, id);
});

test('one copy per item includes bag, party and box, while unlimited items can be stocked repeatedly', t => {
  const f = fixture(t), p = f.p, c = p.pokemonCollection;
  p.missions.inventory.changeCoins('bro', 2000);
  const buy = trade('buy', 'leftovers');
  let result = p.shop.trade('bro', buy);
  assert.equal(result.bag.items.find(item => item.id === 'leftovers').ownedQuantity, 1);
  assert.equal(p.shop.trade('bro', buy).bag.coins, result.bag.coins, 'Retries remain valid at the limit');
  const unchanged = p.shop.overview('bro').bag;
  assert.throws(() => p.shop.trade('bro', trade('buy', 'leftovers')), { code: 'item-limit' });
  assert.throws(() => p.shop.trade('bro', trade('buy', 'metalcoat', 2)), { code: 'item-limit' });
  assert.deepEqual(p.shop.overview('bro').bag, unchanged);
  p.shop.trade('bro', trade('buy', 'metalcoat'));
  p.missions.inventory.use('bro', f.starter.id, hold('leftovers'));
  const equipped = p.shop.overview('bro').bag.items.find(item => item.id === 'leftovers');
  assert.equal(equipped.quantity, 0); assert.equal(equipped.heldQuantity, 1); assert.equal(equipped.ownedQuantity, 1);
  c.receive('bro', 'pidgey', 'backup'); c.move('bro', f.starter.id, 'box');
  p.db.prepare('UPDATE pokemon_details SET hp=0,held_item=? WHERE pokemon=?').run('Leftovers', f.starter.id);
  assert.throws(() => p.shop.trade('bro', trade('buy', 'leftovers')), { code: 'item-limit' });
  f.reopen();
  assert.throws(() => f.p.shop.trade('bro', trade('buy', 'leftovers')), { code: 'item-limit' });
  f.p.missions.inventory.use('bro', f.starter.id, hold(''));
  f.p.shop.trade('bro', trade('sell', 'leftovers'));
  assert.equal(qty(f.p.shop.trade('bro', trade('buy', 'leftovers')).bag, 'leftovers'), 1);
  for (const id of ['thunderstone', 'pokeball', 'potion']) {
    const before = qty(f.p.missions.bag('bro'), id);
    f.p.shop.trade('bro', trade('buy', id, 3)); f.p.shop.trade('bro', trade('buy', id, 3));
    assert.equal(qty(f.p.missions.bag('bro'), id), before + 6);
  }
});

test('admin gifts cannot bypass ownership caps and a consumed held item can be replaced', t => {
  const { p, starter } = fixture(t);
  const gift = (choice, quantity = 1) => ({ requestId: randomUUID(), kind: 'item', choice, quantity, expectedAccount: 'admin', version: 0 });
  const request = gift('oranberry');
  p.trainerGifts.give('admin', 'bro', request);
  assert.equal(p.trainerGifts.give('admin', 'bro', request).created, false);
  assert.throws(() => p.trainerGifts.give('admin', 'bro', gift('oranberry')), { code: 'item-limit' });
  assert.throws(() => p.trainerGifts.give('admin', 'bro', gift('leftovers', 2)), { code: 'item-limit' });
  p.missions.inventory.use('bro', starter.id, hold('oranberry'));
  assert.throws(() => p.trainerGifts.give('admin', 'bro', gift('oranberry')), { code: 'item-limit' });
  p.chapters.chooseRivalStarter('admin', {});
  const state = p.missions.start('bro', {});
  const battle = engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
  battle.p1.active[0].hp = 1; assert.equal(battle.p1.active[0].eatItem(), true);
  p.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()), state.battle.id); battle.destroy();
  p.missions.turn('bro', { battleId: state.battle.id, revision: state.battle.revision, type: 'forfeit' });
  assert.equal(qty(p.trainerGifts.give('admin', 'bro', request).bag, 'oranberry'), 0, 'Retrying the consumed gift cannot refill it');
  assert.equal(qty(p.trainerGifts.give('admin', 'bro', gift('oranberry')).bag, 'oranberry'), 1);
  assert.equal(qty(p.trainerGifts.give('admin', 'bro', gift('thunderstone', 999)).bag, 'thunderstone'), 999);
  assert.equal(qty(p.trainerGifts.give('admin', 'bro', gift('thunderstone', 999)).bag, 'thunderstone'), 1998);
});

test('battle item transfers preserve one copy, including swaps, retained holders and items already in the box', t => {
  const { p, starter } = fixture(t), c = p.pokemonCollection, inventory = p.missions.inventory;
  const other = c.receive('bro', 'pidgey', 'backup').pokemon;
  stock(p, 'leftovers', 1); inventory.use('bro', starter.id, hold('leftovers'));
  const updates = [{ id: other.id, before: '', item: 'leftovers' }, { id: starter.id, before: 'Leftovers', item: '' }];
  assert.deepEqual(c.transaction(() => inventory.saveBattleHeldItems('bro', updates)), []);
  assert.equal(inventory.pokemon('bro', other.id).item, 'Leftovers');
  assert.deepEqual(c.transaction(() => inventory.saveBattleHeldItems('bro', [
    { id: starter.id, before: '', item: 'leftovers' }, { id: other.id, before: 'Leftovers', item: 'leftovers' },
  ])), ['Leftovers']);
  assert.equal(inventory.pokemon('bro', starter.id).item, null); assert.equal(inventory.pokemon('bro', other.id).item, 'Leftovers');
  c.move('bro', other.id, 'box'); p.chapters.chooseRivalStarter('admin', {});
  const state = p.missions.start('bro', {});
  const battle = engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
  battle.p1.active[0].setItem('leftovers');
  p.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()), state.battle.id); battle.destroy();
  const done = p.missions.turn('bro', { battleId: state.battle.id, revision: state.battle.revision, type: 'forfeit' });
  assert.equal(done.collection.party[0].item, null); assert.equal(done.collection.box[0].item, 'Leftovers');
  assert.ok(done.battle.log.some(line => line.includes('extra copy was not kept')));
  assert.equal(done.bag.items.find(item => item.id === 'leftovers').ownedQuantity, 1);
});

test('buying and selling update coins and stock once, including retries after restart', t => {
  const f = fixture(t), buy = trade('buy', 'greatball', 2), sell = trade('sell', 'pokeball', 3);
  let result = f.p.shop.trade('bro', buy);
  assert.equal(result.bag.coins, 2); assert.equal(qty(result.bag, 'greatball'), 2);
  result = f.p.shop.trade('bro', sell);
  assert.equal(result.bag.coins, 5); assert.equal(qty(result.bag, 'pokeball'), 7);
  f.reopen();
  assert.equal(f.p.shop.trade('bro', buy).bag.coins, 5); assert.equal(f.p.shop.trade('bro', sell).bag.coins, 5);
  assert.throws(() => f.p.shop.trade('bro', { ...buy, quantity: 1 }), { code: 'shop-conflict' });
  assert.throws(() => f.p.shop.trade('bro', { ...sell, action: 'buy' }), { code: 'shop-conflict' });
  assert.equal(f.p.shop.overview('other').bag.coins, 10);
});

test('invalid, over-budget, oversold, overflowing and failed trades never change balances', t => {
  const { p } = fixture(t), before = p.missions.bag('bro');
  for (const quantity of [0, -1, 1.5, 1000, Number.MAX_SAFE_INTEGER, '1', null]) assert.throws(() => p.shop.trade('bro', trade('buy', 'potion', quantity)), { code: 'shop-request' });
  for (const body of [{ ...trade('buy'), price: 0 }, trade('buy', 'assaultvest'), trade('refund'), { ...trade('buy'), requestId: 'bad' }]) assert.throws(() => p.shop.trade('bro', body), { code: 'shop-request' });
  assert.throws(() => p.shop.trade('bro', trade('buy', 'ultraball', 2)), { code: 'shop-coins' });
  assert.throws(() => p.shop.trade('bro', trade('sell', 'potion', 6)), { code: 'shop-stock' });
  assert.deepEqual(p.missions.bag('bro'), before);
  p.db.exec("CREATE TRIGGER fail_shop BEFORE INSERT ON shop_transactions BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => p.shop.trade('bro', trade('buy')), /fixture failure/);
  assert.deepEqual(p.missions.bag('bro'), before); p.db.exec('DROP TRIGGER fail_shop');
  stock(p, 'potion', Number.MAX_SAFE_INTEGER);
  assert.throws(() => p.shop.trade('bro', trade('buy')), { code: 'shop-capacity' });
  p.db.prepare('UPDATE trainer_wallets SET coins=? WHERE owner=?').run(Number.MAX_SAFE_INTEGER, 'bro');
  assert.throws(() => p.shop.trade('bro', trade('sell')), { code: 'shop-capacity' });
});

test('held item swaps and returns conserve inventory and work in the box without duplication', t => {
  const f = fixture(t), p = f.p, id = f.starter.id, inventory = p.missions.inventory;
  stock(p, 'leftovers'); stock(p, 'metalcoat');
  const first = hold('leftovers'), second = hold('metalcoat'), take = hold('');
  let result = inventory.use('bro', id, first);
  assert.equal(result.pokemon.item, 'Leftovers'); assert.equal(qty(result.bag, 'leftovers'), 0);
  assert.equal(inventory.use('bro', id, first).pokemon.item, 'Leftovers');
  result = inventory.use('bro', id, second);
  assert.equal(result.pokemon.item, 'Metal Coat'); assert.equal(qty(result.bag, 'leftovers'), 1); assert.equal(qty(result.bag, 'metalcoat'), 0);
  p.pokemonCollection.receive('bro', 'pidgey', 'backup'); p.pokemonCollection.move('bro', id, 'box');
  result = inventory.use('bro', id, take);
  assert.equal(result.pokemon.item, null); assert.equal(qty(result.bag, 'metalcoat'), 1);
  f.reopen(); assert.equal(qty(f.p.missions.inventory.use('bro', id, take).bag, 'metalcoat'), 1);
  assert.throws(() => f.p.missions.inventory.use('other', id, hold('leftovers')), { code: 'pokemon-missing' });
  assert.throws(() => f.p.missions.inventory.use('bro', id, { ...first, item: 'metalcoat' }), { code: 'item-conflict' });
  stock(f.p, 'griseousorb'); assert.throws(() => f.p.missions.inventory.use('bro', id, hold('griseousorb')), { code: 'item-holder' });
  assert.throws(() => f.p.missions.inventory.use('bro', id, hold('potion')), { code: 'item-request' });
  f.p.missions.inventory.use('bro', id, hold('pokeball'));
  assert.equal(qty(f.p.missions.inventory.use('bro', id, hold('')).bag, 'pokeball'), 10);
});

test('held items cannot be sold from a Pokémon or changed mid-battle; consumed berries stay spent', t => {
  const { p, starter } = fixture(t);
  stock(p, 'oranberry', 1); const equip = hold('oranberry'); p.missions.inventory.use('bro', starter.id, equip);
  assert.throws(() => p.shop.trade('bro', trade('sell', 'oranberry')), { code: 'shop-stock' });
  p.chapters.chooseRivalStarter('admin', {});
  const state = p.missions.start('bro', {});
  assert.throws(() => p.shop.trade('bro', trade('buy')), { code: 'battle-active' });
  assert.throws(() => p.missions.inventory.use('bro', starter.id, hold('')), { code: 'battle-active' });
  assert.ok(p.missions.inventory.use('bro', starter.id, equip).receipt);
  const battle = engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
  assert.equal(battle.p1.active[0].item, 'oranberry'); battle.p1.active[0].hp = 1;
  assert.equal(battle.p1.active[0].eatItem(), true); assert.equal(battle.p1.active[0].hp, 11);
  p.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()), state.battle.id); battle.destroy();
  const done = p.missions.turn('bro', { battleId: state.battle.id, revision: state.battle.revision, type: 'forfeit' });
  assert.equal(done.collection.party[0].item, null); assert.equal(qty(done.bag, 'oranberry'), 0);
  assert.equal(done.collection.party[0].hp, 11);
  p.missions.inventory.use('bro', starter.id, hold('pokeball'));
  const retry = p.missions.start('bro', {});
  const ended = p.missions.turn('bro', { battleId: retry.battle.id, revision: retry.battle.revision, type: 'forfeit' });
  assert.equal(ended.collection.party[0].item, 'Poké Ball');
  assert.equal(qty(p.missions.inventory.use('bro', starter.id, hold('')).bag, 'pokeball'), 10);
});

test('adventure reset clears trades, balances and equipped items but keeps the shopkeeper', t => {
  const { p, starter } = fixture(t);
  p.npcs.rename('shopkeeper', { name: 'Mister Mart' });
  p.shop.trade('bro', trade('buy', 'metalcoat')); p.missions.inventory.use('bro', starter.id, hold('metalcoat'));
  p.adventureReset.reset('admin', { confirmation: 'RESET', version: 0 });
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM shop_transactions').get().n, 0);
  assert.deepEqual(p.shop.overview('bro'), { unlocked: false });
  assert.equal(p.npcs.get('shopkeeper').name, 'Mister Mart'); assert.equal(p.missions.bag('bro').coins, 10);
  assert.equal(qty(p.missions.bag('bro'), 'metalcoat'), 0); assert.equal(p.pokemonCollection.get('bro').party.length, 0);
});

test('shop HTTP API enforces sessions, ownership, origin and adventure version; concurrent retries trade once', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-shop-api-')), app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => { await new Promise(resolve => app.server.close(resolve)); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Admin', 'test-password-123'); await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const request = async (route, cookie = '', body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', { gamertag: 'Admin', password: 'test-password-123' })).cookie;
  const code = (await request('accounts', admin, { gamertag: 'Bro' })).body.accessCode;
  const cookie = (await request('login', '', { gamertag: 'Bro', password: code })).cookie, body = trade('buy');
  app.accounts.db.prepare('INSERT INTO chapter_completions VALUES (4,?,?)').run(Date.now(), 'admin');
  assert.equal((await request('shop')).status, 403); assert.equal((await request('shop', cookie)).body.bag.items.length, 223);
  assert.equal((await request('shop', cookie, { ...body, expectedAccount: 'admin' })).status, 403);
  assert.equal((await request('shop', cookie, body, { Origin: 'https://invalid.example' })).status, 403);
  assert.equal((await request('shop', cookie, body, { 'X-Portal-Request': '0' })).status, 403);
  const results = await Promise.all([request('shop', cookie, body), request('shop', cookie, body)]);
  assert.ok(results.every(result => result.status === 200 && result.body.bag.coins === 8 && qty(result.body.bag, 'potion') === 6));
  app.accounts.missions.inventory.changeCoins('bro', 100);
  assert.equal((await request('shop', cookie, trade('buy', 'leftovers', 2))).body.error, 'item-limit');
  const competing = await Promise.all([
    request('shop', cookie, trade('buy', 'leftovers')),
    request('accounts/bro/gifts', admin, { requestId: randomUUID(), kind: 'item', choice: 'leftovers', quantity: 1, expectedAccount: 'admin', version: 0 }),
  ]);
  assert.deepEqual(competing.map(result => result.status).sort(), [200, 409]);
  assert.equal(competing.find(result => result.status === 409).body.error, 'item-limit');
  assert.equal(qty(app.accounts.missions.bag('bro'), 'leftovers'), 1);
  app.accounts.adventureReset.reset('admin', { confirmation: 'RESET', version: 0 });
  assert.equal((await request('shop', cookie, body, { 'X-Pokebros-Adventure-Version': '0' })).status, 409);
  assert.equal(app.accounts.missions.bag('bro').coins, 10);
});
