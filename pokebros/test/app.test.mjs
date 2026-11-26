import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server.mjs';
import { TrainerPortal } from '../src/accounts.mjs';
import { appRoot } from '../src/paths.mjs';
import { importAccounts } from '../tools/import-accounts.mjs';

function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-app-test-'));
  t.after(() => {
    assert.equal(dirname(directory), resolve(tmpdir()));
    rmSync(directory, { recursive: true, force: true });
  });
  return directory;
}

test('app serves its own routes and assets without redirects or exposing private files', async t => {
  const directory = temporary(t);
  const { server } = createApp({ database: join(directory, 'test.db') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const route of ['/', '/party', '/box', '/bag', '/shop', '/shop/', '/missions', '/pokedex', '/pokedex/?q=eevee', '/starter', '/admin', '/admin/', '/admin/bros', '/admin/bros/', '/admin/pokemon?q=eevee', '/admin/npcs', '/admin/npcs/', '/admin/chapters', '/admin/chapters/']) {
      const response = await fetch(base + route, { redirect: 'manual' });
      assert.equal(response.status, 200, route);
      assert.equal(response.headers.get('location'), null);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
      const html = await response.text();
      assert.match(html, /Pokébros/);
      assert.doesNotMatch(html, /psim\.us|SHOWDOWN/);
    }
    for (const route of ['/var/accounts.db', '/var/accounts.db.key', '/config/trainer-portal.db', '/src/accounts.mjs', '/vendor/battle-engine.cjs', '/data/pokemon-gen4.json', '/sim/dex.js', '/socket.io', '/admin/unknown', '/%2e%2e%2fpackage.json']) {
      assert.equal((await fetch(base + route)).status, 404, route);
    }
    const head = await fetch(base + '/portal/portal.js', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const source = await (await fetch(base + '/portal/portal.js')).text();
    assert.doesNotMatch(source, /psim\.us|Showdown|Open battle client/);
    assert.equal((await fetch(base + '/admin', { method: 'POST' })).status, 405);
    assert.deepEqual(await (await fetch(base + '/api/trainer-portal/session')).json(), { account: null });
    assert.equal((await fetch(base + '/api/trainer-portal/pokemon')).status, 403);
    for (const route of ['/sw.js', '/manifest.webmanifest', '/starter-print.html', '/portal/print.css']) {
      assert.equal((await fetch(base + route)).status, 200, route);
    }
    for (const track of ['dpp-rival', 'dpp-victory-trainer']) {
      const music = base + `/portal/assets/battle/${track}.mp3`;
      const audio = await fetch(music);
      assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
      const bytes = new Uint8Array(await audio.arrayBuffer());
      for (const [range, start, end] of [['bytes=0-1', 0, 1], ['bytes=-16', bytes.length - 16, bytes.length - 1], [`bytes=${bytes.length - 4}-`, bytes.length - 4, bytes.length - 1]]) {
        const part = await fetch(music, { headers: { Range: range } });
        assert.equal(part.status, 206);
        assert.equal(part.headers.get('content-range'), `bytes ${start}-${end}/${bytes.length}`);
        assert.deepEqual(new Uint8Array(await part.arrayBuffer()), bytes.slice(start, end + 1));
      }
      for (const range of ['bytes=-', 'bytes=-0', 'bytes=9-1', `bytes=${bytes.length}-`, 'bytes=0-1,4-5']) {
        assert.equal((await fetch(music, { headers: { Range: range } })).status, 416);
      }
      const audioHead = await fetch(music, { method: 'HEAD' });
      assert.equal(audioHead.headers.get('accept-ranges'), 'bytes');
      assert.equal(await audioHead.text(), '');
    }
    assert.equal((await fetch(base + '/portal/assets/battle/bg-gen4.png')).headers.get('content-type'), 'image/png');
    assert.equal((await fetch(base + '/portal/assets/pokemon-back/bulbasaur.gif')).headers.get('content-type'), 'image/gif');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('HTTPS proxy mode uses secure cookies and validates the original HTTPS origin', async t => {
  const directory = temporary(t);
  const { server, accounts } = createApp({ database: join(directory, 'test.db'), secureCookies: true });
  await accounts.provisionAdmin('HttpsAdmin', 'test-only-password-123');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/trainer-portal/`;
    const request = (route, { body, ...options } = {}) => new Promise((resolveResponse, reject) => {
      const req = httpRequest(base + route, options, res => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('end', () => resolveResponse({ status: res.statusCode, headers: res.headers, body: JSON.parse(text) }));
      });
      req.on('error', reject); req.end(body);
    });
    const headers = { Host: 'pokebros.example', Origin: 'https://pokebros.example', 'Content-Type': 'application/json', 'X-Portal-Request': '1' };
    const login = await request('login', { method: 'POST', headers, body: JSON.stringify({ gamertag: 'HttpsAdmin', password: 'test-only-password-123', admin: true }) });
    assert.equal(login.status, 200);
    assert.match(login.headers['set-cookie'][0], /; Secure/);
    assert.match(login.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const roster = await request('accounts', { headers: { Host: 'pokebros.example', cookie } });
    assert.equal(roster.status, 200);
    for (const origin of ['http://pokebros.example', 'https://attacker.example']) {
      const blocked = await request('accounts', { method: 'POST', headers: { ...headers, Origin: origin, cookie, 'X-Forwarded-Host': 'attacker.example' }, body: JSON.stringify({ gamertag: 'BlockedBro' }) });
      assert.equal(blocked.status, 403);
    }
    const logout = await request('logout', { method: 'POST', headers: { ...headers, cookie }, body: '{}' });
    assert.equal(logout.status, 200);
    assert.match(logout.headers['set-cookie'][0], /; Secure/);
    assert.deepEqual((await request('session', { headers: { cookie } })).body, { account: null });
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('copied app starts outside the reference repository with no packages installed', t => {
  const directory = temporary(t);
  for (const name of ['package.json', 'server.mjs', 'src', 'data', 'vendor', 'public']) {
    cpSync(join(appRoot, name), join(directory, name), { recursive: true });
  }
  assert.equal(existsSync(join(directory, 'node_modules')), false);
  assert.equal(existsSync(join(directory, 'dist')), false);
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { createApp } from './server.mjs';
    import { getTrainerPokedex } from './src/pokedex.mjs';
    const { server, accounts } = createApp();
    await accounts.provisionAdmin('Isolated Admin', 'test-only-password-123');
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const base = 'http://127.0.0.1:' + server.address().port;
      assert.match(await (await fetch(base)).text(), /Pokébros/);
      const login = await fetch(base + '/api/trainer-portal/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1' },
        body: JSON.stringify({ gamertag: 'Isolated Admin', password: 'test-only-password-123', admin: true }),
      });
      assert.equal(login.status, 200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      const response = await fetch(base + '/api/trainer-portal/pokemon', { headers: { cookie } });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).pokemon.length, 530);
      const collection = accounts.pokemonCollection;
      collection.claim('isolatedadmin', collection.createCodes('isolatedadmin', { species: 'bulbasaur', mode: 'single' })[0].code);
      accounts.chapters.chooseRivalStarter('isolatedadmin', {});
      const battle = accounts.missions.start('isolatedadmin', {}).battle;
      const turn = accounts.missions.turn('isolatedadmin', { battleId: battle.id, revision: battle.revision, type: 'move', index: 1 });
      assert.equal(turn.battle.revision, 1);
      assert.equal(turn.battle.moves.find(move => move.id === 'tackle').power, 35);
      console.log('Independent app passed');
    } finally { await new Promise(resolve => server.close(resolve)); }
  `], { cwd: directory, encoding: 'utf8', timeout: 15000, env: { ...process.env, POKEBROS_DB: join(directory, 'var/accounts.db') } });
  assert.match(result, /Independent app passed/);
});

test('account import preserves accounts, encrypted codes, sessions and the original database', async t => {
  const directory = temporary(t);
  const source = join(directory, 'source.db');
  const destination = join(directory, 'new-app/accounts.db');
  const accounts = new TrainerPortal(source);
  await accounts.provisionAdmin('Migrated Admin', 'test-only-password-123');
  accounts.close();
  const db = new DatabaseSync(source);
  // A real encrypted code and key, created through the public admin API in the account tests,
  // are represented here as opaque bytes: import must preserve them without regenerating anything.
  db.prepare('UPDATE accounts SET access_code=? WHERE id=?').run('unchanged-encrypted-value', 'migratedadmin');
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run('existing-hashed-token', 'migratedadmin', Date.now() + 50000);
  db.close();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`${source}.key`, Buffer.alloc(32, 7));
  const original = readFileSync(source);
  const result = await importAccounts(source, destination);
  assert.equal(result.accounts, 1);
  assert.deepEqual(readFileSync(source), original);
  assert.deepEqual(readFileSync(`${source}.key`), readFileSync(`${destination}.key`));
  const first = new DatabaseSync(source, { readOnly: true });
  const second = new DatabaseSync(destination, { readOnly: true });
  try {
    for (const table of ['accounts', 'sessions', 'attempts']) {
      assert.deepEqual(second.prepare(`SELECT * FROM ${table}`).all(), first.prepare(`SELECT * FROM ${table}`).all());
    }
  } finally { first.close(); second.close(); }
  await assert.rejects(importAccounts(source, destination), /already exists/);
  unlinkSync(`${source}.key`);
  const missingKeyTarget = join(directory, 'missing-key/accounts.db');
  await assert.rejects(importAccounts(source, missingKeyTarget), /encryption key is required/);
  assert.equal(existsSync(missingKeyTarget), false);
});
