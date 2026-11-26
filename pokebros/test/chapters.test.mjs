import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { STARTERS } from '../src/collection.mjs';
import { createApp } from '../server.mjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-chapters-'));
  const portal = new TrainerPortal(join(directory, 'accounts.db'));
  t.after(() => {
    portal.close();
    assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true });
  });
  const account = (id, role = 'trainer', active = 1) => portal.db.prepare('INSERT INTO accounts (id,gamertag,password,role,active,created) VALUES (?,?,?,?,?,?)').run(id, id, 'test-only', role, active, Date.now());
  account('admin', 'admin');
  const claim = (owner, species) => portal.pokemonCollection.claim(owner, portal.pokemonCollection.createCodes('admin', { species, mode: 'single' })[0].code).pokemon;
  return { portal, account, claim };
}

test('chapters showcase active first partners and save exactly one unchosen rival partner with full battle data', t => {
  const { portal, account, claim } = fixture(t);
  account('bro'); account('retired'); account('waiting');
  claim('admin', 'bulbasaur'); const bro = claim('bro', 'charmander'); claim('retired', 'squirtle');
  portal.db.prepare('UPDATE accounts SET active=0 WHERE id=?').run('retired');
  portal.pokemonCollection.receive('bro', 'turtwig', 'fixture:gift');
  portal.pokemonCollection.move('bro', bro.id, 'box');
  portal.npcs.rename('rival', { name: 'Blue' });
  const state = portal.chapters.overview('admin');
  assert.equal(state.music[0], 'dpp-trainer');
  assert.equal(state.lessons.pokemon.level, 5);
  assert.ok(Object.values(state.lessons.pokemon.ivs).every(iv => iv === 31));
  assert.ok(state.lessons.pokemon.moves.every(move => move.level <= 5));
  assert.ok(state.lessons.nextMove.level > 5);
  assert.equal(portal.pokemonCollection.get('waiting').party.length, 0, 'Read-only teaching examples never grant a Pokémon');
  assert.deepEqual(state.trainers.map(trainer => trainer.id).sort(), ['admin', 'bro']);
  assert.equal(state.trainers.find(trainer => trainer.id === 'bro').pokemon.id, bro.id);
  assert.deepEqual(state.awaiting, ['waiting']);
  assert.deepEqual(state.cast.map(trainer => trainer.id).sort(), ['admin', 'bro', 'waiting']);
  assert.equal(state.cast.find(trainer => trainer.id === 'waiting').pokemon, null);
  assert.equal(state.cast.find(trainer => trainer.id === 'bro').pokemon.id, bro.id);
  assert.equal(state.professor.id, 'professor');
  assert.equal(state.rival.name, 'Blue');
  assert.equal(state.rivalStarter, null);
  assert.equal(state.remainingStarters, 9);
  assert.ok(portal.chapters.remainingStarters().includes('turtwig'), 'Later gifts do not count as a starter choice');
  assert.equal(portal.db.prepare('SELECT COUNT(*) AS n FROM npc_partners').get().n, 0, 'Reading chapters never chooses a partner');
  for (const actor of ['bro', 'retired', 'missing']) {
    assert.throws(() => portal.chapters.overview(actor), error => error.code === 'forbidden');
    assert.throws(() => portal.chapters.chooseRivalStarter(actor, {}), error => error.code === 'forbidden');
  }
  assert.throws(() => portal.chapters.chooseRivalStarter('admin', { species: 'bulbasaur' }), error => error.code === 'request');
  const chosen = portal.chapters.chooseRivalStarter('admin', {});
  assert.equal(chosen.created, true);
  assert.ok(STARTERS.includes(chosen.pokemon.species));
  assert.ok(!['bulbasaur','charmander','squirtle'].includes(chosen.pokemon.species));
  assert.equal(chosen.pokemon.level, 5); assert.equal(chosen.pokemon.hp, chosen.pokemon.maxHp);
  assert.ok(Object.values(chosen.pokemon.ivs).every(iv => iv === 31));
  assert.ok(chosen.pokemon.nature && chosen.pokemon.ability && chosen.pokemon.moves.length);
  assert.deepEqual(portal.chapters.chooseRivalStarter('admin', {}), { created: false, pokemon: chosen.pokemon });
  assert.deepEqual(portal.chapters.overview('admin').rivalStarter, chosen.pokemon);
  assert.equal(portal.db.prepare("SELECT COUNT(*) AS n FROM owned_pokemon WHERE owner='npc:rival'").get().n, 1);
  assert.equal(portal.db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE id='npc:rival'").get().n, 0);
  assert.throws(() => portal.pokemonCollection.move('bro', chosen.pokemon.id, 'party'), error => error.code === 'pokemon-missing');
  assert.equal(portal.pokemonCollection.get('admin').party.length, 1);
});

test('exhausted starter choices leave the rival unassigned without falling back to a chosen species', t => {
  const { portal, account, claim } = fixture(t);
  for (const [index, species] of STARTERS.entries()) { account(`bro${index}`); claim(`bro${index}`, species); }
  assert.equal(portal.chapters.overview('admin').remainingStarters, 0);
  assert.throws(() => portal.chapters.chooseRivalStarter('admin', {}), error => error.code === 'rival-no-starters');
  assert.equal(portal.chapters.rivalStarter(), null);
  assert.equal(portal.db.prepare("SELECT COUNT(*) AS n FROM owned_pokemon WHERE owner='npc:rival'").get().n, 0);
});

test('chapter completion unlocks in order, is shared and durable, and resets with the adventure', t => {
  const { portal, account } = fixture(t);
  account('coadmin', 'admin'); account('bro');
  const initial = [0, 1, 2, 3, 4].map(chapter => ({ chapter, unlocked: chapter === 0, completed: false }));
  assert.deepEqual(portal.chapters.overview('admin').progress, initial);
  for (const chapter of [1, 2, 3, 4]) assert.throws(() => portal.chapters.complete('admin', { chapter }), { code: 'chapter-locked' });
  assert.throws(() => portal.chapters.complete('bro', { chapter: 0 }), { code: 'forbidden' });
  for (const body of [{}, { chapter: 5 }, { chapter: '0' }, { chapter: 0, skip: true }]) assert.throws(() => portal.chapters.complete('admin', body), { code: 'request' });
  portal.chapters.complete('admin', { chapter: 0 });
  assert.equal(portal.chapters.overview('coadmin').progress[1].unlocked, true);
  assert.equal(portal.chapters.progress()[2].unlocked, false);
  portal.chapters.complete('coadmin', { chapter: 1 });
  portal.chapters.complete('admin', { chapter: 2 });
  const saved = portal.db.prepare('SELECT * FROM chapter_completions ORDER BY chapter').all();
  portal.chapters.complete('admin', { chapter: 1 });
  assert.deepEqual(portal.db.prepare('SELECT * FROM chapter_completions ORDER BY chapter').all(), saved, 'Replays do not overwrite completion');
  portal.close(); void portal.db;
  assert.ok(portal.chapters.overview('admin').progress.slice(0, 3).every(chapter => chapter.completed && chapter.unlocked));
  portal.adventureReset.reset('admin', { confirmation: 'RESET', version: 0 });
  assert.deepEqual(portal.chapters.overview('admin').progress, initial);
});

test('chapter API restricts access, rejects forged writes, handles concurrent replays and preserves the rival on restart', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-chapter-api-'));
  let app = createApp({ database: join(directory, 'accounts.db') }), base;
  t.after(async () => {
    if (app.server.listening) await new Promise(resolve => app.server.close(resolve));
    assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true });
  });
  const start = async () => { await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${app.server.address().port}`; };
  const request = async (route, cookie = '', body, headers = {}) => {
    const response = await fetch(base + '/api/trainer-portal/' + route, { method: body === undefined ? 'GET' : 'POST', headers: { cookie, 'X-Portal-Request': '1', 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  await app.accounts.provisionAdmin('StoryAdmin', 'test-only-password-123'); await start();
  const admin = (await request('login', '', { gamertag: 'StoryAdmin', password: 'test-only-password-123', admin: true })).cookie;
  const bro = await request('accounts', admin, { gamertag: 'StoryBro' });
  const trainer = (await request('login', '', { gamertag: 'StoryBro', password: bro.body.accessCode })).cookie;
  for (const cookie of ['', trainer]) {
    assert.equal((await request('chapters', cookie)).status, 403);
    assert.equal((await request('chapters/cast', cookie)).status, 403);
    assert.equal((await request('chapters/events', cookie)).status, 403);
    assert.equal((await request('chapters/rival-starter', cookie, {})).status, 403);
    assert.equal((await request('chapters/complete', cookie, { chapter: 0, version: 0 })).status, 403);
  }
  assert.equal((await request('chapters/rival-starter', admin, {})).body.error, 'chapter-locked');
  assert.equal((await request('chapters/complete', admin, { chapter: 1, version: 0 })).body.error, 'chapter-locked');
  for (const headers of [{ 'X-Portal-Request': '' }, { Origin: 'https://example.invalid' }]) assert.equal((await request('chapters/complete', admin, { chapter: 0, version: 0 }, headers)).status, 403);
  assert.equal((await request('chapters/complete', admin, { chapter: 0, version: 1 })).body.error, 'adventure-reset');
  for (const chapter of [0, 1]) assert.equal((await request('chapters/complete', admin, { chapter, version: 0 })).status, 200);
  for (const headers of [{ 'X-Portal-Request': '' }, { Origin: 'https://example.invalid' }]) assert.equal((await request('chapters/rival-starter', admin, {}, headers)).status, 403);
  assert.equal((await request('chapters/rival-starter', admin, { species: 'mew' })).status, 400);
  assert.equal((await request('chapters', admin)).body.rivalStarter, null);
  // The chapter feed is authenticated and publishes only committed choices,
  // without waiting for a refresh or the heartbeat.
  const abort = new AbortController();
  const stream = await fetch(base + '/api/trainer-portal/chapters/events', { headers: { cookie: admin }, signal: abort.signal });
  assert.match(stream.headers.get('content-type'), /^text\/event-stream/);
  const reader = stream.body.getReader(), decoder = new TextDecoder();
  let buffer = '';
  const next = async () => {
    while (true) {
      const boundary = buffer.indexOf('\n\n');
      if (boundary >= 0) {
        const message = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 2);
        if (message.startsWith('event:')) return { event: message.match(/^event: (.+)/)[1], data: JSON.parse(message.match(/\ndata: (.+)/)[1]) };
      } else {
        const { value, done } = await reader.read();
        assert.equal(done, false, 'Expected a live chapter event'); buffer += decoder.decode(value, { stream: true });
      }
    }
  };
  try {
    const initial = await next();
    assert.equal(initial.event, 'cast'); assert.equal(initial.data.version, 0);
    assert.deepEqual(initial.data.cast.map(bro => [bro.id, bro.pokemon]), [['storyadmin', null], ['storybro', null]]);
    const code = app.accounts.pokemonCollection.createGiftCodes('storyadmin', { species: 'bulbasaur', mode: 'single' })[0].code;
    const claimed = await request('gift', trainer, { code, expectedAccount: 'storybro' });
    assert.equal(claimed.status, 200);
    const update = await next();
    assert.equal(update.data.cast.find(bro => bro.id === 'storybro').pokemon.id, claimed.body.pokemon.id);
    assert.equal(update.data.remainingStarters, 11);
    const polled = await request('chapters/cast', admin);
    assert.equal(polled.status, 200);
    assert.deepEqual(polled.body, update.data, 'Polling sees the same committed choice as the live stream');
    assert.equal(polled.body.lessons, undefined, 'Frequent checks omit the lesson catalog');
    assert.equal(app.accounts.pokemonCollection.get('storybro').party.length, 1, 'Polling cannot claim another partner');
    app.accounts.db.prepare("UPDATE accounts SET role='trainer' WHERE id='storyadmin'").run();
    app.accounts.chapters.notify();
    assert.equal((await next()).event, 'denied');
    app.accounts.db.prepare("UPDATE accounts SET role='admin' WHERE id='storyadmin'").run();
  } finally { abort.abort(); await reader.cancel().catch(() => {}); }
  const results = await Promise.all([request('chapters/rival-starter', admin, {}), request('chapters/rival-starter', admin, {})]);
  assert.ok(results.every(r => r.status === 200));
  assert.deepEqual(results.map(r => r.body.created).sort(), [false, true]);
  const pokemon = results[0].body.pokemon;
  assert.deepEqual(results[1].body.pokemon, pokemon);
  await new Promise(resolve => app.server.close(resolve));
  app = createApp({ database: join(directory, 'accounts.db') }); await start();
  assert.equal((await request('chapters', admin)).body.progress[2].unlocked, true);
  assert.deepEqual((await request('chapters', admin)).body.rivalStarter, pokemon);
  assert.deepEqual((await request('chapters/rival-starter', admin, {})).body, { created: false, pokemon });
});
