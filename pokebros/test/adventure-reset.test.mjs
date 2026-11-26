import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';

const confirmation = version => ({ confirmation: 'RESET', version });
const progressTables = ['owned_pokemon', 'pokemon_details', 'starter_claims', 'npc_partners', 'chapter_completions', 'chapter_unlocks', 'center_visits', 'mission_battles', 'mission_completions', 'trainer_items', 'trainer_progress', 'trainer_gifts', 'trainer_wallets', 'item_uses'];
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-reset-')), filename = join(directory, 'accounts.db');
  let portal = new TrainerPortal(filename);
  t.after(() => { portal.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'], ['bro','trainer'], ['retired','trainer']]) portal.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'saved-password',role,Date.now());
  const c = portal.pokemonCollection;
  const starter = c.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code;
  const shared = c.createGiftCodes('admin', { species: 'charmander', mode: 'reusable' })[0].code;
  const gift = c.createGiftCodes('admin', { species: 'pidgey', mode: 'single' })[0].code;
  c.claim('admin', starter); c.claimGift('bro', shared); c.claimGift('retired', shared);
  c.claimGift('admin', gift);
  for (let i = 0; i < 6; i++) c.receive('admin', 'eevee', 'reward:' + i);
  portal.chapters.chooseRivalStarter('admin', {});
  for (const chapter of [0, 1, 2]) portal.chapters.complete('admin', { chapter });
  const win = portal.missions.start('admin', {}).battle;
  portal.db.prepare("UPDATE mission_battles SET status='won' WHERE id=?").run(win.id);
  const level = c.levelUp('admin');
  portal.db.prepare('INSERT INTO mission_completions VALUES (?,?,?,?,?)').run('admin','rival-1',Date.now(),win.id,level);
  portal.missions.start('bro', {});
  portal.db.prepare("UPDATE trainer_items SET quantity=0 WHERE item='potion'").run();
  portal.db.prepare("UPDATE accounts SET active=0 WHERE id='retired'").run();
  // All configured slots are preserved byte-for-byte, including image metadata.
  const image = readFileSync(new URL('../public/portal/assets/app-icon-192.png', import.meta.url));
  for (const slot of ['front','back','avatar']) portal.artwork.put('admin', slot, image);
  for (const npc of portal.npcs.list()) {
    portal.npcs.rename(npc.id, { name: 'Configured ' + npc.id });
    for (const slot of ['front','back','avatar']) portal.npcs.putArtwork(npc.id, slot, image);
  }
  return { get portal() { return portal; }, starter, shared, gift,
    reopen() { portal.close(); portal = new TrainerPortal(filename); void portal.db; } };
}
const rows = (portal, tables) => Object.fromEntries(tables.map(table => [table, portal.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));

test('full adventure reset preserves the roster and all NPC configuration, restocks bags and reuses printed cards', t => {
  const f = fixture(t), p = f.portal;
  const kept = rows(p, ['accounts','sessions','trainer_artwork','npcs','npc_artwork']);
  assert.deepEqual(p.adventureReset.overview('admin'), { version: 0, trainers: 3, pokemon: 10, battles: 1, completedMissions: 1, rivalChosen: true });
  for (const actor of ['bro','retired','missing']) assert.throws(() => p.adventureReset.reset(actor, confirmation(0)), { code: 'forbidden' });
  for (const body of [{}, { ...confirmation(0), confirmation: 'reset' }, { ...confirmation(0), version: '0' }, { ...confirmation(0), deleteAccounts: true }]) assert.throws(() => p.adventureReset.reset('admin', body), { code: 'reset-confirmation' });
  assert.equal(p.adventureReset.version(), 0);
  assert.deepEqual(p.adventureReset.reset('admin', confirmation(0)), { ok: true, version: 1 });
  for (const table of progressTables) assert.equal(p.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, table);
  assert.deepEqual(rows(p, Object.keys(kept)), kept);
  assert.equal(p.chapters.rivalStarter(), null);
  assert.equal(p.chapters.overview('admin').trainers.length, 0);
  assert.equal(p.chapters.remainingStarters().length, 12);
  for (const owner of ['admin','bro']) {
    assert.deepEqual(p.pokemonCollection.get(owner), { services: { center: false, mart: false }, level: 5, party: [], box: [], starterChosen: false });
    assert.deepEqual(p.missions.bag(owner).items.filter(item => item.quantity > 0).map(item => item.quantity), [5,10]);
    assert.equal(p.missions.overview(owner).mission.status, 'locked');
  }
  const newStarter = p.pokemonCollection.claim('bro', f.starter).pokemon;
  assert.equal(newStarter.level, 5);
  assert.equal(p.pokemonCollection.claimGift('bro', f.gift).pokemon.species, 'pidgey');
  assert.equal(p.pokemonCollection.claimGift('admin', f.shared).pokemon.level, 5);
  assert.throws(() => p.adventureReset.reset('admin', confirmation(0)), { code: 'adventure-reset' });
  assert.equal(p.pokemonCollection.get('bro').party.length, 2, 'A retried reset cannot delete new progress');
  assert.throws(() => p.db.prepare("DELETE FROM owned_pokemon WHERE owner='admin'").run(), /last-party-member/);
  f.reopen();
  assert.equal(f.portal.adventureReset.version(), 1);
  assert.equal(f.portal.pokemonCollection.get('bro').party.length, 2);
  assert.deepEqual(rows(f.portal, Object.keys(kept)), kept);
  assert.equal(f.portal.chapters.chooseRivalStarter('admin', {}).created, true);
  assert.equal(f.portal.missions.start('bro', {}).battle.status, 'active');
});

test('a failed reset rolls back every deletion, QR claim and the party protection trigger', t => {
  const { portal: p } = fixture(t);
  const tables = [...progressTables, 'starter_codes', 'pokemon_qr_codes', 'adventure_state'];
  const before = rows(p, tables);
  const guard = p.db.prepare("SELECT sql FROM sqlite_master WHERE name='keep_last_party_member_on_delete'").get().sql;
  p.db.exec("CREATE TRIGGER fail_reset BEFORE DELETE ON owned_pokemon BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(() => p.adventureReset.reset('admin', confirmation(0)), /fixture failure/);
  assert.deepEqual(rows(p, tables), before);
  assert.equal(p.db.prepare("SELECT sql FROM sqlite_master WHERE name='keep_last_party_member_on_delete'").get().sql, guard);
});

test('reset API checks admin, confirmation, account, origin and version, and rejects old adventure writes', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-reset-api-'));
  const app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => { await new Promise(resolve => app.server.close(resolve)); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Admin', 'test-only-password-123');
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const request = async (route, cookie = '', body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), version: response.headers.get('X-Pokebros-Adventure-Version'), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', { gamertag: 'Admin', password: 'test-only-password-123', admin: true })).cookie;
  const code = (await request('accounts', admin, { gamertag: 'Trainer' })).body.accessCode;
  const trainer = (await request('login', '', { gamertag: 'Trainer', password: code })).cookie;
  const roster = (await request('accounts', admin)).body;
  const body = { ...confirmation(0), expectedAccount: 'admin' };
  for (const cookie of ['', trainer]) {
    assert.equal((await request('adventure', cookie)).status, 403);
    assert.equal((await request('adventure/reset', cookie, body)).status, 403);
  }
  for (const headers of [{ Origin: 'https://attacker.invalid' }, { 'X-Portal-Request': '' }]) assert.equal((await request('adventure/reset', admin, body, headers)).status, 403);
  assert.equal((await request('adventure/reset', admin, { ...body, expectedAccount: 'trainer' })).status, 403);
  assert.equal((await request('adventure/reset', admin, { ...body, confirmation: '' })).status, 400);
  const codes = app.accounts.pokemonCollection.createCodes('admin', { species: 'bulbasaur', mode: 'reusable' });
  app.accounts.pokemonCollection.claim('trainer', codes[0].code);
  const results = await Promise.all([request('adventure/reset', admin, body), request('adventure/reset', admin, body)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200,409]);
  assert.ok(results.every(result => result.version === '1'));
  assert.deepEqual((await request('accounts', admin)).body, roster);
  assert.equal((await request('session', trainer)).body.account.id, 'trainer');
  for (const headers of [{}, { 'X-Pokebros-Adventure-Version': '0' }]) {
    const stale = await request('starter', trainer, { code: codes[0].code }, headers);
    assert.equal(stale.status, 409); assert.equal(stale.body.error, 'adventure-reset');
    assert.equal((await request('chapters/rival-starter', admin, {}, headers)).status, 409);
    assert.equal((await request('chapters/complete', admin, { chapter: 0, version: 0 }, headers)).status, 409);
    assert.equal((await request('missions/rival/start', trainer, { expectedAccount: 'trainer' }, headers)).status, 409);
  }
  assert.equal((await request('collection', trainer)).body.party.length, 0);
  assert.equal((await request('starter', trainer, { code: codes[0].code }, { 'X-Pokebros-Adventure-Version': '1' })).status, 200);
  assert.equal((await request('adventure/reset', admin, body)).status, 409);
  assert.equal((await request('collection', trainer)).body.party.length, 1);
  assert.equal((await request('login', '', { gamertag: 'Trainer', password: code })).status, 200, 'Existing access code still works');
});
