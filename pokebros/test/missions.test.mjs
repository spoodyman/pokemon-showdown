import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-missions-')), filename = join(directory, 'accounts.db');
  let portal = new TrainerPortal(filename);
  t.after(() => { portal.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'], ['bro','trainer'], ['other','trainer']]) portal.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'fixture',role,Date.now());
  const collection = portal.pokemonCollection;
  const starter = collection.claim('bro', collection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code).pokemon;
  return { get portal() { return portal; }, starter, filename, rival() {
    const rival = collection.insert('npc:rival', 'chikorita', 'chapter:2', true);
    portal.db.prepare("INSERT INTO npc_partners VALUES ('rival',?)").run(rival.id);
    portal.db.prepare('UPDATE pokemon_details SET moves=? WHERE pokemon=?').run(JSON.stringify([{id:'tackle',pp:35}]),rival.id);
    return rival;
  }, reopen() { portal.close(); portal = new TrainerPortal(filename); void portal.db; } };
}
const action = (view, type, index) => ({ battleId: view.battle.id, revision: view.battle.revision, type, ...(index ? { index } : {}) });

test('a fainted partner forces a switch, and exhausted moves use Struggle', t => {
  const f = fixture(t); f.rival();
  f.portal.pokemonCollection.receive('bro', 'mewtwo', 'backup');
  let state = f.portal.missions.start('bro', {});
  const row = f.portal.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id);
  const battle = engine.Battle.fromJSON(row.state);
  battle.p1.active[0].hp = 1;
  battle.p1.active[0].status = 'psn';
  battle.p1.active[0].statusState = { id: 'psn', target: battle.p1.active[0] };
  battle.makeRequest('move');
  f.portal.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()), state.battle.id);
  battle.destroy();
  state = f.portal.missions.turn('bro', action(state, 'move', 2));
  assert.equal(state.battle.forceSwitch, true);
  assert.equal(state.battle.status, 'active');
  assert.throws(() => f.portal.missions.turn('bro', action(state, 'potion')), { code: 'potion-unavailable' });
  assert.throws(() => f.portal.missions.turn('bro', action(state, 'move', 1)), { code: 'battle-choice' });
  state = f.portal.missions.turn('bro', action(state, 'switch', 2));
  assert.equal(state.battle.party.find(p => p.active).species, 'mewtwo');
  assert.equal(state.battle.forceSwitch, false);
  const depleted = engine.Battle.fromJSON(f.portal.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
  for (const move of depleted.p1.active[0].moveSlots) move.pp = 0;
  depleted.makeRequest('move');
  f.portal.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(depleted.toJSON()), state.battle.id);
  depleted.destroy();
  state = f.portal.missions.overview('bro');
  assert.equal(state.battle.moves[0].id, 'struggle');
  assert.equal(state.battle.moves[0].disabled, false);
  const next = f.portal.missions.turn('bro', action(state, 'move', 1));
  assert.equal(next.battle.revision, state.battle.revision + 1);
  assert.ok(next.battle.log.some(line => line.includes('used Struggle')));
});

test('bag is allocated once; mission stays locked until a saved rival starter exists', t => {
  const f = fixture(t), missions = f.portal.missions;
  assert.deepEqual(missions.bag('bro').items.filter(item => item.quantity > 0).map(i => i.quantity), [5,10]);
  f.portal.db.prepare("UPDATE trainer_items SET quantity=0 WHERE owner='bro' AND item='potion'").run();
  assert.equal(missions.bag('bro').items[0].quantity, 0);
  assert.deepEqual(missions.bag('other').items.filter(item => item.quantity > 0).map(i => i.quantity), [5,10]);
  assert.equal(missions.overview('bro').mission.status, 'locked');
  assert.throws(() => missions.start('bro', {}), { code: 'mission-locked' });
  f.rival();
  assert.equal(missions.overview('bro').mission.status, 'available');
  assert.throws(() => missions.start('other', {}), { code: 'mission-starter' });
  assert.throws(() => missions.start('bro', { winner: 'You' }), { code: 'request' });
  f.reopen();
  assert.equal(f.portal.missions.bag('bro').items[0].quantity, 0);
  assert.equal(f.portal.missions.overview('bro').mission.status, 'available');
});

test('battle state, items and revision checks persist, loss allows a fresh attempt, and writes stay owner-only', t => {
  const f = fixture(t); f.rival();
  let state = f.portal.missions.start('bro', {});
  assert.equal(JSON.parse(f.portal.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state).formatid, 'pokebrosrival');
  assert.equal(state.battle.moves.find(move => move.id === 'tackle').power, 35, 'Generation 4 Tackle');
  assert.equal(f.portal.missions.start('bro', {}).battle.id, state.battle.id);
  assert.throws(() => f.portal.missions.turn('other', action(state, 'move', 1)), { code: 'battle-missing' });
  assert.throws(() => f.portal.pokemonCollection.updateDetails('bro', f.starter.id, { nature: 'adamant', ability: 'Overgrow', moves: ['tackle'] }), { code: 'battle-active' });
  assert.throws(() => f.portal.pokemonCollection.move('bro', f.starter.id, 'box'), { code: 'battle-active' });
  assert.throws(() => f.portal.missions.turn('bro', action(state, 'potion')), { code: 'potion-unavailable' });
  assert.throws(() => f.portal.missions.turn('bro', action(state, 'move', 6)), { code: 'battle-choice' });
  assert.throws(() => f.portal.missions.turn('bro', { ...action(state, 'move', 1), win: true }), { code: 'request' });
  const command = action(state, 'move', 2);
  state = f.portal.missions.turn('bro', command);
  assert.deepEqual(f.portal.missions.turn('bro', command), state, 'Lost response retry does not advance twice');
  f.reopen();
  assert.deepEqual(f.portal.missions.overview('bro'), state);
  while (!state.battle.canPotion && state.battle.status === 'active') state = f.portal.missions.turn('bro', action(state, 'move', 2));
  const potion = action(state, 'potion');
  const healed = f.portal.missions.turn('bro', potion);
  assert.equal(healed.bag.items[0].quantity, 4);
  assert.equal(healed.battle.turn, state.battle.turn + 1, 'Potion consumes a turn');
  assert.equal(f.portal.missions.turn('bro', potion).bag.items[0].quantity, 4);
  state = healed;
  for (let i = 0; i < 100 && state.battle.status === 'active'; i++) state = f.portal.missions.turn('bro', action(state, 'move', 2));
  assert.equal(state.battle.status, 'lost');
  assert.equal(state.mission.status, 'available'); assert.equal(state.level, 5);
  const again = f.portal.missions.start('bro', {});
  assert.notEqual(again.battle.id, state.battle.id);
  assert.equal(again.battle.party[0].hp, again.battle.party[0].maxHp);
  assert.equal(again.bag.items[0].quantity, 4);
  const left = f.portal.missions.turn('bro', action(again, 'forfeit'));
  assert.equal(left.battle.status, 'lost'); assert.equal(left.level, 5);
});

test('a verified victory rewards the whole collection exactly once, including future gifts, and survives restart', t => {
  const f = fixture(t), collection = f.portal.pokemonCollection; f.rival();
  const strong = collection.receive('bro', 'mewtwo', 'strong').pokemon;
  for (let i = 0; i < 5; i++) collection.receive('bro', 'pidgey', `bird:${i}`);
  const before = collection.get('bro');
  assert.equal(before.box.length, 1);
  let state = f.portal.missions.start('bro', {});
  const switchTo = state.battle.party.find(p => p.id === strong.id).index;
  assert.match(state.battle.story.intro, /kampioen van de Pokémon League/);
  assert.match(state.battle.story.intro, /Chikorita/);
  assert.equal(state.battle.rewards, null);
  state = f.portal.missions.turn('bro', action(state, 'switch', switchTo));
  assert.equal(state.battle.party.find(p => p.active).id, strong.id, 'Switching preserves the correct saved Pokémon identity');
  let winningCommand;
  for (let i = 0; i < 100 && state.battle.status === 'active'; i++) {
    const attack = state.battle.moves.find(m => m.id === 'confusion') || state.battle.moves.find(m => !m.disabled && m.category !== 'Status') || state.battle.moves.find(m => !m.disabled);
    winningCommand = state.battle.forceSwitch ? action(state, 'switch', state.battle.party.find(p => !p.active && !p.fainted).index) : action(state, 'move', attack.index);
    state = f.portal.missions.turn('bro', winningCommand);
  }
  assert.equal(state.battle.status, 'won'); assert.equal(state.mission.status, 'completed'); assert.equal(state.level, 6);
  const receipt = { level: { from: 5, to: 6 }, coins: { from: 10, to: 15, amount: 5 }, items: [] };
  assert.deepEqual(state.battle.rewards, receipt);
  assert.match(state.battle.story.defeat, /Deze overwinning is voor jou/);
  for (const pokemon of [...state.collection.party, ...state.collection.box]) {
    assert.equal(pokemon.level, 6); assert.ok(Object.values(pokemon.ivs).every(iv => iv === 31));
    const old = [...before.party, ...before.box].find(p => p.id === pokemon.id);
    assert.deepEqual(pokemon.nature, old.nature); assert.deepEqual(pokemon.moves, old.moves);
  }
  assert.equal(f.portal.missions.turn('bro', winningCommand).level, 6);
  assert.throws(() => f.portal.missions.start('bro', {}), { code: 'mission-completed' });
  assert.equal(collection.receive('bro', 'eevee', 'later').pokemon.level, 6);
  assert.equal(f.portal.chapters.rivalStarter().level, 5);
  f.reopen();
  assert.equal(f.portal.missions.overview('bro').mission.status, 'completed');
  assert.equal(f.portal.pokemonCollection.get('bro').level, 6);
  assert.deepEqual(f.portal.missions.overview('bro').battle.rewards, receipt);
  assert.throws(() => f.portal.missions.start('bro', {}), { code: 'mission-completed' });
  f.portal.pokemonCollection.levelUp('bro');
  assert.deepEqual(f.portal.missions.overview('bro').battle.rewards, receipt, 'Later levels do not change the saved reward presentation');
  f.portal.db.prepare('UPDATE mission_battles SET playback=NULL WHERE id=?').run(state.battle.id);
  assert.deepEqual(f.portal.missions.overview('bro').battle.rewards, { level: receipt.level, items: [] }, 'Legacy wins recover their level receipt without inventing a coin reward');
});

test('a victory at the level cap records no level increase and no item reward', t => {
  const f = fixture(t); f.rival();
  f.portal.db.prepare("UPDATE trainer_progress SET level=100 WHERE owner='bro'").run();
  f.portal.pokemonCollection.levelUp('bro');
  let state = f.portal.missions.start('bro', {});
  for (let i = 0; i < 10 && state.battle.status === 'active'; i++) state = f.portal.missions.turn('bro', action(state, 'move', 1));
  assert.equal(state.battle.status, 'won');
  assert.deepEqual(state.battle.rewards, { level: { from: 100, to: 100 }, coins: { from: 10, to: 15, amount: 5 }, items: [] });
  assert.equal(state.level, 100);
  assert.deepEqual(state.bag.items.filter(item => item.quantity > 0).map(item => item.quantity), [5, 10]);
});

test('mission API rejects forged ownership, results, cross-origin writes and concurrent duplicate turns', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-mission-api-'));
  const app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => { await new Promise(resolve => app.server.close(resolve)); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Admin', 'test-only-password-123');
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const request = async (route, cookie = '', body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`, { method: body ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const admin = (await request('login', '', { gamertag: 'Admin', password: 'test-only-password-123' })).cookie;
  const code = (await request('accounts', admin, { gamertag: 'Trainer' })).body.accessCode;
  const cookie = (await request('login', '', { gamertag: 'Trainer', password: code })).cookie;
  const collection = app.accounts.pokemonCollection;
  collection.claim('trainer', collection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code);
  app.accounts.chapters.chooseRivalStarter('admin', {});
  for (const route of ['bag','missions']) assert.equal((await request(route)).status, 403);
  assert.equal((await request('missions/rival/start', cookie, { expectedAccount: 'admin' })).status, 403);
  assert.equal((await request('missions/rival/start', cookie, {})).status, 403);
  for (const headers of [{ Origin: 'https://attacker.invalid' }, { 'X-Portal-Request': '' }]) assert.equal((await request('missions/rival/start', cookie, { expectedAccount: 'trainer' }, headers)).status, 403);
  const start = await request('missions/rival/start', cookie, { expectedAccount: 'trainer' });
  assert.equal(start.status, 200);
  const body = { ...action(start.body, 'move', 1), expectedAccount: 'trainer' };
  assert.equal((await request('missions/rival/turn', cookie, { ...body, winner: 'You' })).status, 400);
  const replies = await Promise.all([request('missions/rival/turn', cookie, body), request('missions/rival/turn', cookie, body)]);
  assert.ok(replies.every(reply => reply.status === 200 && reply.body.battle.revision === 1));
  assert.deepEqual(replies[0].body, replies[1].body);
  assert.equal((await request('missions/rival/turn', admin, { ...body, expectedAccount: 'admin' })).status, 404);
});
