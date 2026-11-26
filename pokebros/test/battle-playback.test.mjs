import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { BattlePlayback, battleTeamView, protocolLines } from '../src/battle-playback.mjs';
import { Missions } from '../src/missions.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-playback-')), filename = join(directory, 'accounts.db');
  let p = new TrainerPortal(filename);
  t.after(() => { p.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'], ['bro','trainer']]) p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'fixture',role,Date.now());
  const c = p.pokemonCollection;
  c.claim('bro', c.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code);
  const rival = c.insert('npc:rival', 'charmander', 'chapter:2', true);
  p.db.prepare("INSERT INTO npc_partners VALUES ('rival',?)").run(rival.id);
  p.db.prepare("UPDATE pokemon_details SET nature='serious'").run();
  p.db.prepare("UPDATE pokemon_details SET moves=? WHERE pokemon IN (SELECT id FROM owned_pokemon WHERE owner='bro')")
    .run(JSON.stringify([{ id: 'scratch', pp: 35 }, { id: 'growl', pp: 40 }]));
  p.db.prepare('UPDATE pokemon_details SET moves=? WHERE pokemon=?').run(JSON.stringify([{ id: 'scratch', pp: 35 }]), rival.id);
  return { get p() { return p; }, reopen() { p.close(); p = new TrainerPortal(filename); void p.db; } };
}
const command = (state, type, index) => ({ battleId: state.battle.id, revision: state.battle.revision, type, ...(index ? { index } : {}) });

test('team indicators retain summoned identities and fixed slots across switches, reloads and retries', t => {
  const f = fixture(t), { p } = f;
  const duplicate = p.pokemonCollection.receive('bro', 'bulbasaur', 'duplicate').pokemon;
  const bench = p.pokemonCollection.receive('bro', 'pidgey', 'bench').pokemon;
  p.db.prepare("UPDATE pokemon_details SET moves=? WHERE pokemon IN (SELECT pokemon FROM npc_partners)").run(JSON.stringify([{ id: 'splash', pp: 40 }]));
  const first = p.missions.start('bro', {}), ids = first.battle.teams.player.map(mon => mon.id);
  assert.equal(ids.length, 3);
  assert.deepEqual(first.battle.teams.player.map(mon => mon.summoned), [true, false, false]);
  assert.equal(first.battle.teams.enemy.length, 1);
  assert.equal(first.battle.teams.enemy[0].summoned, true);
  assert.ok(Object.values(first.battle.playback.teams).flat().every(mon => !mon.summoned && !mon.active), 'Opening starts with balls until their summon plays');

  const switched = p.missions.turn('bro', command(first, 'switch', first.battle.party.find(mon => mon.id === duplicate.id).index));
  assert.deepEqual(switched.battle.playback.teams, first.battle.teams, 'Playback starts before the switch, without revealing the next partner');
  assert.deepEqual(switched.battle.teams.player.map(mon => mon.id), ids);
  assert.deepEqual(switched.battle.teams.player.map(mon => [mon.summoned, mon.active]), [[true, false], [true, true], [false, false]]);
  assert.equal(switched.battle.teams.player.find(mon => mon.id === bench.id).summoned, false);
  f.reopen(); assert.deepEqual(f.p.missions.overview('bro').battle.teams, switched.battle.teams);
  const returned = f.p.missions.turn('bro', command(switched, 'switch', switched.battle.party.find(mon => mon.id === ids[0]).index));
  assert.deepEqual(returned.battle.teams.player.map(mon => [mon.summoned, mon.active]), [[true, true], [true, false], [false, false]]);
  f.p.missions.turn('bro', command(returned, 'forfeit'));
  const retry = f.p.missions.start('bro', {});
  assert.deepEqual(retry.battle.teams.player.map(mon => mon.summoned), [true, false, false], 'A retry does not inherit the last attempt’s reveals');
});

test('both teams keep stable slots and fainted state when the engine reorders replacements', t => {
  const battle = new engine.Battle({ formatid: 'pokebrosrival', seed: [1, 2, 3, 4],
    p1: { name: 'You', team: [{ species: 'bulbasaur', level: 5, moves: ['dragonrage'] }, { species: 'bulbasaur', level: 5, moves: ['splash'] }] },
    p2: { name: 'Rival', team: [{ species: 'charmander', level: 5, moves: ['splash'] }, { species: 'squirtle', level: 5, moves: ['splash'] }] },
  });
  t.after(() => battle.destroy());
  const player = [{ id: 'p1-first' }, { id: 'p1-second' }], enemy = [{ id: 'p2-first' }, { id: 'p2-second' }];
  const before = battleTeamView(battle.p2, enemy);
  assert.deepEqual(before.map(mon => mon.summoned), [true, false]);
  battle.makeChoices('move 1', 'move 1');
  assert.equal(battleTeamView(battle.p2, enemy)[0].fainted, true);
  assert.equal(before[0].fainted, false, 'Earlier snapshots cannot inherit a later faint');
  battle.makeChoices('', 'switch 2');
  const after = battleTeamView(battle.p2, enemy);
  assert.deepEqual(after.map(mon => mon.id), ['p2-first', 'p2-second']);
  assert.deepEqual(after.map(mon => [mon.summoned, mon.active, mon.fainted]), [[true, false, true], [true, true, false]]);
  const resumed = engine.Battle.fromJSON(battle.toJSON());
  try {
    assert.deepEqual(battleTeamView(resumed.p2, enemy), after);
    assert.deepEqual(battleTeamView(resumed.p1, player).map(mon => mon.summoned), [true, false]);
  } finally { resumed.destroy(); }
});

function engineTurn(t, move, opponentMove = 'splash', prepare = () => {}, opponent = 'charmander') {
  const battle = new engine.Battle({ formatid: 'pokebrosrival', seed: [1, 2, 3, 4],
    p1: { name: 'You', team: [{ species: 'bulbasaur', level: 50, moves: [move] }] },
    p2: { name: 'Rival', team: [{ species: opponent, level: 50, moves: [opponentMove] }] },
  });
  t.after(() => battle.destroy()); prepare(battle);
  const recording = new BattlePlayback(battle, { party: [{ id: 'player' }], rival: { id: 'enemy' } }, 0);
  battle.makeChoices('move 1', 'move 1');
  return recording.finish(log => Missions.prototype.messages(log)).events;
}

test('impact effectiveness follows the engine for both sides, multihits, recoil and immunity', t => {
  const mixed = engineTurn(t, 'vinewhip', 'ember');
  assert.deepEqual(mixed.filter(e => e.kind === 'damage').map(e => [e.side, e.effectiveness]), [['player', 'super'], ['enemy', 'resisted']]);
  const neutral = engineTurn(t, 'tackle');
  assert.equal(neutral.find(e => e.kind === 'damage').effectiveness, 'normal');
  const multihit = engineTurn(t, 'bulletseed').filter(e => e.kind === 'damage');
  assert.ok(multihit.length > 1);
  assert.ok(multihit.every(e => e.effectiveness === 'resisted'));
  const recoil = engineTurn(t, 'takedown').filter(e => e.kind === 'damage');
  assert.deepEqual(recoil.map(e => e.effectiveness), ['normal', null]);
  const burn = engineTurn(t, 'watergun', 'splash', battle => { battle.p1.active[0].setStatus('brn'); }).filter(e => e.kind === 'damage');
  assert.deepEqual(burn.map(e => e.effectiveness), ['super', null]);
  const immune = engineTurn(t, 'tackle', 'splash', () => {}, 'gastly');
  assert.ok(immune.some(e => e.text?.includes('immune')));
  assert.ok(!immune.some(e => e.kind === 'damage'));
});

test('stat events retain direction, stat and actual stages, including capped changes', t => {
  const events = engineTurn(t, 'growl', 'swordsdance');
  assert.deepEqual(events.filter(e => ['boost', 'unboost'].includes(e.kind)).map(e => [e.kind, e.side, e.stat, e.stages]),
    [['boost', 'enemy', 'atk', 2], ['unboost', 'enemy', 'atk', -1]]);
  assert.match(events.find(e => e.kind === 'boost').text, /rose sharply/);
  const capped = engineTurn(t, 'growl', 'splash', battle => { battle.p2.active[0].boosts.atk = -6; });
  const limit = capped.find(e => e.kind === 'unboost');
  assert.equal(Math.abs(limit.stages), 0); assert.match(limit.text, /cannot go any lower/);
  const partial = engineTurn(t, 'swordsdance', 'splash', battle => { battle.p1.active[0].boosts.atk = 5; });
  assert.equal(partial.find(e => e.kind === 'boost').stages, 1);
});

test('the playback follows actual Showdown speed order and exact intermediate HP, and persists unchanged on retries', t => {
  const f = fixture(t), p = f.p, first = p.missions.start('bro', {});
  assert.equal(first.battle.playback.fromRevision, -1);
  assert.deepEqual(first.battle.playback.events.filter(e => e.kind === 'switch').map(e => e.pokemon.species).sort(), ['bulbasaur','charmander']);
  const oldLog = JSON.parse(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(first.battle.id).state).log;
  const body = command(first, 'move', 1), next = p.missions.turn('bro', body), playback = next.battle.playback;
  assert.equal(playback.fromRevision, 0); assert.equal(playback.revision, 1);
  assert.deepEqual(playback.initial.player, first.battle.playback.initial.player);
  assert.deepEqual(playback.events.filter(e => e.kind === 'move').map(e => e.side), ['enemy','player'], 'Faster Charmander attacks first');
  const log = JSON.parse(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(first.battle.id).state).log;
  const actual = protocolLines(log, oldLog.length).filter(({ line }) => line.startsWith('|move|') || line.startsWith('|-damage|'));
  assert.deepEqual(playback.events.filter(e => ['move','damage'].includes(e.kind)).map(e => e.id), actual.map(line => line.id));
  const damage = playback.events.filter(e => e.kind === 'damage');
  assert.equal(damage.length, 2, 'Exact/public health pairs are shown only once');
  assert.equal(damage[0].side, 'player'); assert.equal(damage[1].side, 'enemy');
  assert.equal(damage[0].pokemon.hp, next.battle.party.find(p => p.active).hp);
  assert.equal(damage[1].pokemon.hp, next.battle.opponent.hp);
  assert.ok(damage[0].pokemon.hp < playback.initial.player.hp);
  assert.ok(damage[1].pokemon.hp < playback.initial.enemy.hp);
  assert.deepEqual(p.missions.turn('bro', body), next);
  f.reopen(); assert.deepEqual(f.p.missions.overview('bro').battle.playback, playback);
});

test('switch playback preserves duplicate-species identity and Potion healing precedes the opponent attack', t => {
  const { p } = fixture(t);
  const duplicate = p.pokemonCollection.receive('bro', 'bulbasaur', 'duplicate').pokemon;
  const first = p.missions.start('bro', {});
  const switched = p.missions.turn('bro', command(first, 'switch', first.battle.party.find(mon => mon.id === duplicate.id).index));
  const events = switched.battle.playback.events;
  assert.equal(events.find(e => e.kind === 'switch').pokemon.id, duplicate.id);
  assert.equal(events.find(e => e.kind === 'damage').pokemon.id, duplicate.id);
  assert.equal(events.find(e => e.kind === 'switch').pokemon.hp, duplicate.maxHp, 'Send-out precedes attack damage');
  assert.equal(events.find(e => e.kind === 'damage').pokemon.hp, switched.battle.party.find(mon => mon.active).hp);
  const healed = p.missions.turn('bro', command(switched, 'potion'));
  const steps = healed.battle.playback.events.filter(e => ['heal','move','damage'].includes(e.kind));
  assert.deepEqual(steps.map(e => e.kind), ['heal','move','damage']);
  assert.equal(steps[0].pokemon.hp, duplicate.maxHp);
  assert.equal(steps[0].item, 'potion', 'Item audio uses the authoritative healing event');
  assert.ok(steps.slice(1).every(event => !event.item), 'Attack damage cannot replay the Potion sound');
  assert.ok(steps[2].pokemon.hp < steps[0].pokemon.hp);
  assert.equal(p.missions.bag('bro').items[0].quantity, 4);
});

test('status moves keep their simulator category and stat changes, and configured trainer art is available', t => {
  const { p } = fixture(t);
  const image = readFileSync(new URL('../public/portal/assets/app-icon-192.png', import.meta.url));
  p.artwork.put('bro', 'back', image); p.npcs.putArtwork('rival', 'front', image);
  const first = p.missions.start('bro', {});
  assert.match(first.battle.trainers.player.artwork.back.url, /accounts\/bro\/artwork\/back/);
  assert.match(first.battle.trainers.enemy.artwork.front.url, /npcs\/rival\/artwork\/front/);
  const move = first.battle.moves.find(move => move.id === 'growl');
  const state = p.missions.turn('bro', command(first, 'move', move.index));
  const growl = state.battle.playback.events.find(e => e.kind === 'move' && e.side === 'player');
  assert.equal(growl.move.id, 'growl'); assert.equal(growl.move.category, 'Status'); assert.equal(growl.target, 'enemy');
  assert.ok(state.battle.playback.events.some(e => e.kind === 'unboost' && e.side === 'enemy'));
  assert.ok(state.battle.playback.events.every(e => e.kind !== 'move' || !e.text.includes('[object')));
  const ended = p.missions.turn('bro', command(state, 'forfeit'));
  assert.equal(ended.battle.playback.events.at(-1).kind, 'win');
  const retry = p.missions.start('bro', {});
  assert.notEqual(retry.battle.id, first.battle.id); assert.equal(retry.battle.playback.fromRevision, -1);
});
