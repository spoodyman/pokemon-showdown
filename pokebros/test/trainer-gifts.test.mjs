import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';

const gift = (kind, choice, quantity = 1) => ({ requestId: randomUUID(), kind, choice, quantity, expectedAccount: 'admin', version: 0 });
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-gifts-')), filename = join(directory, 'accounts.db');
  let portal = new TrainerPortal(filename);
  t.after(() => { portal.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'], ['bro','trainer'], ['other','trainer']]) portal.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'fixture',role,Date.now());
  return { get p() { return portal; }, reopen() { portal.close(); portal = new TrainerPortal(filename); void portal.db; } };
}

test('item gifts add to initial or depleted bags, persist, and retries never give twice', t => {
  const f = fixture(t), p = f.p, body = gift('item', 'potion', 7);
  const first = p.trainerGifts.give('admin', 'bro', body);
  assert.equal(first.created, true);
  assert.deepEqual(first.bag.items.filter(item => item.quantity > 0).map(item => item.quantity), [12,10]);
  p.db.prepare("UPDATE trainer_items SET quantity=0 WHERE owner='bro' AND item='potion'").run();
  assert.equal(p.trainerGifts.give('admin', 'bro', body).created, false);
  assert.deepEqual(p.trainerGifts.give('admin', 'bro', body).receipt, first.receipt);
  assert.equal(p.missions.bag('bro').items[0].quantity, 0, 'Retry after consuming items cannot restore them');
  assert.equal(p.trainerGifts.give('admin', 'bro', gift('item', 'potion', 2)).bag.items[0].quantity, 2);
  assert.equal(p.trainerGifts.give('admin', 'admin', gift('item', 'pokeball', 999)).bag.items[1].quantity, 1009);
  for (const change of [{ quantity: 8 }, { kind: 'pokemon', choice: 'bulbasaur', quantity: 1 }, { choice: 'pokeball' }]) {
    assert.throws(() => p.trainerGifts.give('admin', 'bro', { ...body, ...change }), { code: 'gift-conflict' });
  }
  assert.throws(() => p.trainerGifts.give('admin', 'other', body), { code: 'gift-conflict' });
  f.reopen();
  assert.equal(f.p.trainerGifts.give('admin', 'bro', body).created, false);
  assert.deepEqual(f.p.missions.bag('bro').items.filter(item => item.quantity > 0).map(item => item.quantity), [2,10]);
  assert.deepEqual(f.p.missions.bag('other').items.filter(item => item.quantity > 0).map(item => item.quantity), [5,10]);
});

test('coin gifts add to wallets once, persist after spending/restart and do not debit the admin', t => {
  const f = fixture(t), body = gift('coins', 'pokecoins', 25);
  const first = f.p.trainerGifts.give('admin', 'bro', body);
  assert.equal(first.created, true); assert.equal(first.bag.coins, 35);
  assert.deepEqual(first.receipt, { kind: 'coins', quantity: 25, coins: { from: 10, to: 35, amount: 25 } });
  assert.equal(f.p.missions.bag('admin').coins, 10);
  f.p.missions.inventory.changeCoins('bro', -20);
  for (const change of [{ quantity: 26 }, { kind: 'item', choice: 'potion' }]) {
    assert.throws(() => f.p.trainerGifts.give('admin', 'bro', { ...body, ...change }), { code: 'gift-conflict' });
  }
  assert.throws(() => f.p.trainerGifts.give('admin', 'other', body), { code: 'gift-conflict' });
  f.reopen();
  const retry = f.p.trainerGifts.give('admin', 'bro', body);
  assert.equal(retry.created, false); assert.deepEqual(retry.receipt, first.receipt); assert.equal(retry.bag.coins, 15);
  assert.equal(f.p.trainerGifts.give('admin', 'bro', gift('coins', 'pokecoins', 999)).bag.coins, 1014);
  assert.equal(f.p.trainerGifts.give('admin', 'admin', gift('coins', 'pokecoins', 1)).bag.coins, 11);
  assert.deepEqual(retry.bag.items.filter(item => item.quantity).map(item => item.quantity), [5, 10]);
});

test('coin gifts validate amounts, authorization and wallet capacity, and failed receipts roll back balances', t => {
  const { p } = fixture(t), give = body => p.trainerGifts.give('admin', 'bro', body);
  for (const quantity of [0, -1, 1000, 1.5, '2', null, NaN, Infinity]) {
    assert.throws(() => give(gift('coins', 'pokecoins', quantity)), { code: 'gift-request' });
  }
  assert.throws(() => give(gift('coins', 'potion', 10)), { code: 'gift-request' });
  assert.throws(() => p.trainerGifts.give('bro', 'other', gift('coins', 'pokecoins', 10)), { code: 'forbidden' });
  assert.throws(() => p.trainerGifts.give('admin', 'missing', gift('coins', 'pokecoins', 10)), { code: 'gift-recipient' });
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='other'").run();
  assert.throws(() => p.trainerGifts.give('admin', 'other', gift('coins', 'pokecoins', 10)), { code: 'gift-inactive' });
  assert.equal(p.missions.bag('bro').coins, 10);
  p.db.exec("CREATE TRIGGER fail_coin_gift BEFORE INSERT ON trainer_gifts BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => give(gift('coins', 'pokecoins', 20)), /fixture failure/);
  assert.equal(p.missions.bag('bro').coins, 10);
  p.db.exec('DROP TRIGGER fail_coin_gift');
  p.db.prepare('UPDATE trainer_wallets SET coins=? WHERE owner=?').run(Number.MAX_SAFE_INTEGER, 'bro');
  assert.throws(() => give(gift('coins', 'pokecoins', 1)), { code: 'gift-wallet-full' });
  assert.equal(p.missions.bag('bro').coins, Number.MAX_SAFE_INTEGER);
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM trainer_gifts').get().n, 0);
});

test('Pokémon gifts save the first starter, respect shared level, max IVs, moves and party overflow', t => {
  const { p } = fixture(t), gifts = p.trainerGifts, c = p.pokemonCollection;
  assert.throws(() => gifts.give('admin', 'bro', gift('pokemon', 'pidgey')), { code: 'gift-starter' });
  const body = gift('pokemon', 'bulbasaur'), first = gifts.give('admin', 'bro', body);
  assert.equal(first.starterChosen, true); assert.equal(first.receipt.starter, true);
  assert.equal(c.get('bro').party[0].isStarter, true);
  assert.ok(p.chapters.overview('admin').trainers.some(trainer => trainer.id === 'bro' || trainer.account?.id === 'bro' || trainer.gamertag === 'bro'));
  assert.ok(!p.chapters.remainingStarters().includes('bulbasaur'));
  c.levelUp('bro');
  for (let i = 0; i < 5; i++) gifts.give('admin', 'bro', gift('pokemon', 'pidgey'));
  const overflow = gifts.give('admin', 'bro', gift('pokemon', 'eevee'));
  const pokemon = c.get('bro').box[0];
  assert.equal(overflow.receipt.location, 'box'); assert.equal(overflow.partyCount, 6); assert.equal(overflow.boxCount, 1);
  assert.equal(pokemon.level, 6); assert.equal(pokemon.hp, pokemon.maxHp);
  assert.ok(Object.values(pokemon.ivs).every(value => value === 31));
  assert.ok(pokemon.moves.length > 0);
  const species = gifts.overview('admin', 'bro').pokemon;
  assert.ok(species.every(p => p.num <= 493 && p.gen <= 4));
  assert.ok(species.some(p => p.id === 'rotomwash'));
  assert.equal(gifts.give('admin', 'bro', body).receipt.pokemonId, first.receipt.pokemonId);
  assert.equal(c.get('bro').party.length + c.get('bro').box.length, 7);
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM starter_claims WHERE account=?').get('bro').n, 1);
});

test('invalid gifts and failed writes leave inventory untouched; active battles keep their team', t => {
  const { p } = fixture(t), gifts = p.trainerGifts;
  for (const quantity of [0, -1, 1000, 1.5, '2', null]) assert.throws(() => gifts.give('admin', 'bro', gift('item', 'potion', quantity)), { code: 'gift-request' });
  for (const body of [gift('item', 'assaultvest'), gift('pokemon', 'rowlet'), gift('pokemon', 'bulbasaur', 2),
    { ...gift('item', 'potion'), requestId: 'bad' }, { ...gift('item', 'potion'), level: 100 }]) assert.throws(() => gifts.give('admin', 'bro', body), { code: 'gift-request' });
  assert.throws(() => gifts.overview('bro', 'other'), { code: 'forbidden' });
  assert.throws(() => gifts.give('bro', 'other', gift('item', 'potion')), { code: 'forbidden' });
  assert.throws(() => gifts.overview('admin', 'missing'), { code: 'gift-recipient' });
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='other'").run();
  assert.throws(() => gifts.give('admin', 'other', gift('item', 'potion')), { code: 'gift-inactive' });
  p.db.exec("CREATE TRIGGER fail_gift BEFORE INSERT ON trainer_gifts BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => gifts.give('admin', 'bro', gift('pokemon', 'bulbasaur')), /fixture failure/);
  assert.equal(p.pokemonCollection.get('bro').party.length, 0);
  assert.equal(p.pokemonCollection.get('bro').starterChosen, false);
  assert.throws(() => gifts.give('admin', 'bro', gift('item', 'potion')), /fixture failure/);
  assert.deepEqual(p.missions.bag('bro').items.filter(item => item.quantity > 0).map(item => item.quantity), [5,10]);
  p.db.exec('DROP TRIGGER fail_gift');
  gifts.give('admin', 'bro', gift('pokemon', 'bulbasaur'));
  p.chapters.chooseRivalStarter('admin', {});
  const battle = p.missions.start('bro', {}).battle;
  gifts.give('admin', 'bro', gift('pokemon', 'eevee'));
  gifts.give('admin', 'bro', gift('item', 'potion', 4));
  gifts.give('admin', 'bro', gift('coins', 'pokecoins', 20));
  const next = p.missions.overview('bro');
  assert.equal(next.battle.id, battle.id); assert.equal(next.battle.party.length, 1);
  assert.equal(next.collection.party.length, 2); assert.equal(next.bag.items[0].quantity, 9);
  assert.equal(next.bag.coins, 30);
  p.adventureReset.reset('admin', { confirmation: 'RESET', version: 0 });
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM trainer_gifts').get().n, 0);
  assert.equal(p.missions.bag('bro').coins, 10);
  assert.deepEqual(p.missions.bag('bro').items.filter(item => item.quantity > 0).map(item => item.quantity), [5,10]);
});

test('gift API enforces admin, recipient, account, origin and adventure version; simultaneous retries are safe', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-gift-api-'));
  const app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => { await new Promise(resolve => app.server.close(resolve)); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Admin', 'test-only-password-123');
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const request = async (route, cookie = '', body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', { gamertag: 'Admin', password: 'test-only-password-123', admin: true })).cookie;
  const code = (await request('accounts', admin, { gamertag: 'Trainer' })).body.accessCode;
  const trainer = (await request('login', '', { gamertag: 'Trainer', password: code })).cookie;
  const route = 'accounts/trainer/gifts', body = gift('item', 'potion', 3);
  const coins = gift('coins', 'pokecoins', 25);
  for (const cookie of ['', trainer]) {
    assert.equal((await request(route, cookie)).status, 403);
    assert.equal((await request(route, cookie, body)).status, 403);
    assert.equal((await request(route, cookie, coins)).status, 403);
  }
  for (const headers of [{ Origin: 'https://attacker.invalid' }, { 'X-Portal-Request': '' }]) assert.equal((await request(route, admin, body, headers)).status, 403);
  assert.equal((await request(route, admin, { ...body, expectedAccount: 'trainer' })).status, 403);
  const preview = (await request(route, admin)).body;
  assert.equal(preview.version, 0); assert.deepEqual(Object.keys(preview.account), ['id','gamertag']);
  assert.equal((await request('accounts/missing/gifts', admin, body)).status, 404);
  const receipts = await Promise.all([request(route, admin, body), request(route, admin, body)]);
  assert.ok(receipts.every(r => r.status === 200));
  assert.equal(receipts.filter(r => r.body.created).length, 1);
  assert.equal((await request('bag', trainer)).body.items[0].quantity, 8);
  for (const headers of [{ Origin: 'https://attacker.invalid' }, { 'X-Portal-Request': '' }]) assert.equal((await request(route, admin, coins, headers)).status, 403);
  assert.equal((await request(route, admin, { ...coins, expectedAccount: 'trainer' })).status, 403);
  const coinReceipts = await Promise.all([request(route, admin, coins), request(route, admin, coins)]);
  assert.ok(coinReceipts.every(r => r.status === 200));
  assert.equal(coinReceipts.filter(r => r.body.created).length, 1);
  assert.equal((await request('bag', trainer)).body.coins, 35);
  assert.equal((await request('bag', trainer)).body.coins, 35);
  assert.equal((await request(route, admin, { ...coins, quantity: 26 })).status, 409);
  await request('adventure/reset', admin, { confirmation: 'RESET', version: 0, expectedAccount: 'admin' });
  assert.equal((await request(route, admin, body)).status, 409);
  assert.equal((await request(route, admin, coins)).status, 409);
  assert.equal((await request(route, admin, coins, { 'X-Pokebros-Adventure-Version': '1' })).status, 409);
  assert.equal((await request('bag', trainer)).body.coins, 10);
  assert.equal((await request(route, admin, body, { 'X-Pokebros-Adventure-Version': '1' })).status, 409, 'Old payload stays invalid even under a fresh request header');
  assert.equal((await request(route, admin, { ...gift('pokemon', 'piplup'), version: 1 }, { 'X-Pokebros-Adventure-Version': '1' })).status, 200);
  assert.equal((await request('collection', trainer)).body.party[0].species, 'piplup');
});
