'use strict';

const assert = require('node:assert/strict');
const { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } = require('node:fs');
const { createHash, randomBytes } = require('node:crypto');
const { tmpdir } = require('node:os');
const { dirname, join, resolve } = require('node:path');
const { createServer } = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { TrainerPortal } = require('../src/accounts.mjs');
const { describe, it, beforeEach, afterEach } = require('node:test');

describe('Pokébros accounts', { timeout: 15000 }, function () {
	let portal, server, directory, url, adminCookie;
	const password = 'test-only-password-123';
	async function request(route, { method = 'GET', body, cookie = '', headers = {} } = {}) {
		const response = await fetch(`${url}/api/trainer-portal/${route}`, {
			method, headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1', Cookie: cookie, ...headers },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		});
		return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0], headers: response.headers };
	}
	const login = (gamertag, pass = password, admin = false) => request('login', { method: 'POST', body: { gamertag, password: pass, admin } });
	const create = gamertag => request('accounts', { method: 'POST', cookie: adminCookie, body: { gamertag } });
	beforeEach(async () => {
		directory = mkdtempSync(join(tmpdir(), 'pokebros-accounts-test-'));
		portal = new TrainerPortal(join(directory, 'accounts.db'));
		await portal.provisionAdmin('TestAdmin', password);
		server = createServer((req, res) => {
			if (!portal.handle(req, res)) { res.writeHead(404); res.end(); }
		});
		await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
		url = `http://127.0.0.1:${server.address().port}`;
		adminCookie = (await login('TestAdmin', password, true)).cookie;
	});
	afterEach(async () => {
		await new Promise(resolve => { server.close(resolve); });
		portal.close();
		assert.equal(dirname(directory), resolve(tmpdir()));
		rmSync(directory, { recursive: true, force: true });
	});
	it('only lets authenticated administrators create and list trainers', async () => {
		assert.equal((await request('accounts')).status, 403);
		assert.equal((await request('accounts', { method: 'POST', body: { gamertag: 'Trainer', password } })).status, 403);
		const created = await create('Trainer One');
		assert.equal(created.status, 201);
		assert.match(created.body.accessCode, /^[A-HJ-NP-Z2-9]{6}$/);
		const trainer = await login('trainer-one', created.body.accessCode.toLowerCase());
		assert.equal(trainer.status, 200);
		assert.equal(trainer.body.account.gamertag, 'Trainer One');
		assert.equal((await request('accounts', { cookie: trainer.cookie })).status, 403);
		assert.equal((await login('Trainer One', created.body.accessCode, true)).status, 401);
		const accounts = (await request('accounts', { cookie: adminCookie })).body.accounts;
		assert.equal(accounts.length, 2);
		assert.ok(accounts.every(account => !('password' in account)));
		assert.equal(accounts.find(account => account.id === 'trainerone').accessCode, created.body.accessCode);
		assert.equal(accounts.find(account => account.id === 'testadmin').accessCode, null);
		assert.ok(!('accessCode' in trainer.body.account));
		assert.ok(!('access_code' in trainer.body.account));
		assert.ok(!('accessCode' in (await request('session', { cookie: trainer.cookie })).body.account));
		assert.match(trainer.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
		assert.equal(trainer.headers.get('cache-control'), 'no-store');
	});
	it('validates credentials and prevents normalized gamertag collisions', async () => {
		assert.equal((await create('Trainer One')).status, 201);
		assert.equal((await create('trainer_one')).status, 409);
		assert.equal((await create('<script>')).status, 400);
		const generated = await request('accounts', { method: 'POST', cookie: adminCookie, body: { gamertag: 'Trainer', password: 'chosen-password' } });
		assert.equal(generated.status, 201);
		assert.match(generated.body.accessCode, /^[A-HJ-NP-Z2-9]{6}$/);
		assert.equal((await login('Trainer', 'chosen-password')).status, 401);
		assert.equal((await request('accounts/trainer', { method: 'PATCH', cookie: adminCookie, body: { password } })).status, 400);
		assert.equal((await login('Trainer One', 'incorrect')).status, 401);
		assert.equal((await login('Unknown', password)).status, 401);
	});
	it('revokes old codes and all trainer sessions on regeneration, disable, and logout', async () => {
		const original = (await create('Trainer One')).body.accessCode;
		const first = await login('Trainer One', original);
		const second = await login('Trainer One', original);
		const reset = await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { regenerateCode: true } });
		assert.equal(reset.status, 200);
		const replacement = reset.body.accessCode;
		assert.match(replacement, /^[A-HJ-NP-Z2-9]{6}$/);
		assert.notEqual(replacement, original);
		for (const cookie of [first.cookie, second.cookie]) assert.equal((await request('session', { cookie })).body.account, null);
		assert.equal((await login('Trainer One', original)).status, 401);
		const updated = await login('Trainer One', replacement);
		assert.equal(updated.status, 200);
		await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { active: false } });
		assert.equal((await request('session', { cookie: updated.cookie })).body.account, null);
		assert.equal((await login('Trainer One', replacement)).status, 401);
		await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { active: true } });
		const enabled = await login('Trainer One', replacement);
		assert.equal(enabled.status, 200);
		await request('logout', { method: 'POST', cookie: enabled.cookie, body: {} });
		assert.equal((await request('session', { cookie: enabled.cookie })).body.account, null);
	});
	it('rejects cross-origin writes and protects administrator accounts', async () => {
		assert.equal((await request('accounts', { method: 'POST', cookie: adminCookie, body: { gamertag: 'Trainer', password }, headers: { Origin: 'https://example.invalid' } })).status, 403);
		assert.equal((await request('accounts', { method: 'POST', cookie: adminCookie, body: { gamertag: 'Trainer', password }, headers: { 'X-Portal-Request': '' } })).status, 403);
		assert.equal((await request('accounts/testadmin', { method: 'PATCH', cookie: adminCookie, body: { active: false } })).status, 404);
		assert.equal((await request('register', { method: 'POST', body: { gamertag: 'Intruder', password } })).status, 403);
		const created = await request('accounts', { method: 'POST', cookie: adminCookie, body: { gamertag: 'Trainer', role: 'admin' } });
		assert.equal(created.status, 201);
		assert.equal((await login('Trainer', created.body.accessCode)).body.account.role, 'trainer');
	});
	it('promotes trainers, preserves their code, and requires a fresh admin sign-in', async () => {
		const code = (await create('Trainer One')).body.accessCode;
		const first = await login('Trainer One', code);
		const second = await login('Trainer One', code);
		const promoted = await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } });
		assert.equal(promoted.status, 200);
		for (const cookie of [first.cookie, second.cookie]) {
			assert.equal((await request('session', { cookie })).body.account, null);
			assert.equal((await request('accounts', { cookie })).status, 403);
		}
		portal.close();
		const accounts = (await request('accounts', { cookie: adminCookie })).body.accounts;
		const account = accounts.find(account => account.id === 'trainerone');
		assert.equal(account.role, 'admin');
		assert.equal(account.accessCode, code);
		const signedIn = await login('Trainer One', code.toLowerCase(), true);
		assert.equal(signedIn.status, 200);
		assert.equal(signedIn.body.account.role, 'admin');
		assert.ok(!('accessCode' in signedIn.body.account));
		assert.equal((await request('accounts', { cookie: signedIn.cookie })).status, 200);
		assert.equal((await request('accounts', { method: 'POST', cookie: signedIn.cookie, body: { gamertag: 'Trainer Two' } })).status, 201);
		assert.equal((await request('accounts/trainertwo', { method: 'PATCH', cookie: signedIn.cookie, body: { role: 'admin' } })).status, 200);
		assert.equal((await login('Trainer One', code)).body.account.role, 'admin');
		assert.equal((await login('TestAdmin', password, true)).status, 200);
	});
	it('restricts promotion to admins and active trainers without allowing other role changes', async () => {
		const code = (await create('Trainer One')).body.accessCode;
		const trainer = await login('Trainer One', code);
		const promote = (cookie, body = { role: 'admin' }, headers = {}) => request('accounts/trainerone', { method: 'PATCH', cookie, body, headers });
		assert.equal((await promote('')).status, 403);
		assert.equal((await promote(trainer.cookie)).status, 403);
		assert.equal((await promote(adminCookie, { role: 'admin' }, { Origin: 'https://example.invalid' })).status, 403);
		for (const body of [{ role: 'owner' }, { role: 'trainer' }, { role: 'admin', active: true }, { role: 'admin', regenerateCode: true }, { role: 'admin', password }]) {
			assert.equal((await promote(adminCookie, body)).status, 400);
		}
		assert.equal((await request('session', { cookie: trainer.cookie })).body.account.role, 'trainer');
		await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { active: false } });
		const disabled = await promote(adminCookie);
		assert.equal(disabled.status, 409);
		assert.equal(disabled.body.error, 'inactive');
		await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { active: true } });
		assert.equal((await promote(adminCookie)).status, 200);
		assert.equal((await promote(adminCookie)).status, 404);
		assert.equal((await promote(adminCookie, { role: 'trainer' })).status, 400);
		assert.equal((await promote(adminCookie, { active: false })).status, 404);
		assert.equal((await promote(adminCookie, { regenerateCode: true })).status, 404);
		assert.equal((await login('Trainer One', code, true)).status, 200);
	});
	it('lets the local operator recover a promoted administrator with a password', async () => {
		const code = (await create('Trainer One')).body.accessCode;
		await request('accounts/trainerone', { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } });
		const signedIn = await login('Trainer One', code, true);
		await portal.provisionAdmin('Trainer One', 'Recovered-password-123');
		assert.equal((await request('session', { cookie: signedIn.cookie })).body.account, null);
		assert.equal((await login('Trainer One', code, true)).status, 401);
		assert.equal((await login('Trainer One', 'recovered-password-123', true)).status, 401);
		assert.equal((await login('Trainer One', 'Recovered-password-123', true)).status, 200);
		assert.equal((await request('accounts', { cookie: adminCookie })).body.accounts.find(account => account.id === 'trainerone').accessCode, null);
	});
	it('persists encrypted codes and salted hashes across instances and expires sessions', async () => {
		const code = (await create('Trainer One')).body.accessCode;
		portal.close();
		const reader = new DatabaseSync(join(directory, 'accounts.db'));
		const saved = reader.prepare('SELECT password, access_code FROM accounts WHERE id=?').get('trainerone');
		assert.notEqual(saved.password, code);
		assert.notEqual(saved.access_code, code);
		assert.equal(Buffer.from(saved.access_code, 'base64').length, 34);
		assert.equal(readFileSync(join(directory, 'accounts.db.key')).length, 32);
		assert.match(saved.password, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
		reader.prepare('UPDATE sessions SET expires=0').run();
		reader.close();
		assert.equal((await request('session', { cookie: adminCookie })).body.account, null);
		assert.equal((await login('Trainer One', code)).status, 200);
		const renewedAdminCookie = (await login('TestAdmin', password, true)).cookie;
		assert.equal((await request('accounts', { cookie: renewedAdminCookie })).body.accounts.find(account => account.id === 'trainerone').accessCode, code);
	});
	it('rate limits repeated login attempts', async () => {
		await create('Trainer One');
		for (let i = 0; i < 15; i++) assert.equal((await login('Trainer One', '000000')).status, 401);
		const limited = await login('Trainer One', '000000');
		assert.equal(limited.status, 429);
		assert.equal(limited.headers.get('retry-after'), '900');
	});
	it('migrates legacy trainer passwords once and preserves administrators and disabled access', async () => {
		portal.close();
		const reader = new DatabaseSync(join(directory, 'accounts.db'));
		const hash = reader.prepare('SELECT password FROM accounts WHERE id=?').get('testadmin').password;
		reader.prepare("INSERT INTO accounts (id, gamertag, password, role, active, created) VALUES (?, ?, ?, 'trainer', ?, ?)").run('legacy', 'Legacy', hash, 1, Date.now());
		reader.prepare("INSERT INTO accounts (id, gamertag, password, role, active, created) VALUES (?, ?, ?, 'trainer', ?, ?)").run('disabled', 'Disabled', hash, 0, Date.now());
		const oldToken = randomBytes(32).toString('hex');
		reader.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(createHash('sha256').update(oldToken).digest('hex'), 'legacy', Date.now() + 10000);
		// Reproduce the previous schema, before code support was installed.
		reader.exec('ALTER TABLE accounts DROP COLUMN access_code');
		reader.close();
		assert.equal((await request('session', { cookie: `trainer_session=${oldToken}` })).body.account, null);
		const accounts = (await request('accounts', { cookie: adminCookie })).body.accounts;
		const legacy = accounts.find(account => account.id === 'legacy');
		const disabled = accounts.find(account => account.id === 'disabled');
		assert.match(legacy.accessCode, /^[A-HJ-NP-Z2-9]{6}$/);
		assert.match(disabled.accessCode, /^[A-HJ-NP-Z2-9]{6}$/);
		assert.equal(disabled.active, false);
		assert.equal((await login('Legacy', password)).status, 401);
		assert.equal((await login('Legacy', legacy.accessCode)).status, 200);
		assert.equal((await login('Disabled', disabled.accessCode)).status, 401);
		assert.equal((await login('TestAdmin', password, true)).status, 200);
		portal.close();
		assert.equal((await request('accounts', { cookie: adminCookie })).body.accounts.find(account => account.id === 'legacy').accessCode, legacy.accessCode);
	});
	it('does not silently replace a missing encryption key for existing trainer codes', async () => {
		const code = (await create('Trainer One')).body.accessCode;
		portal.close();
		const keyPath = join(directory, 'accounts.db.key');
		const key = readFileSync(keyPath);
		unlinkSync(keyPath);
		assert.equal((await request('accounts', { cookie: adminCookie })).status, 500);
		assert.equal(existsSync(keyPath), false);
		writeFileSync(keyPath, key);
		assert.equal((await request('accounts', { cookie: adminCookie })).body.accounts.find(account => account.id === 'trainerone').accessCode, code);
	});
	it('serves the local Pokédex to signed-in trainers without exposing gift codes', async () => {
		assert.equal((await request('pokemon')).status, 403);
		const code = (await create('Dex Explorer')).body.accessCode;
		const trainer = await login('Dex Explorer', code);
		const trainerResponse = await request('pokemon', { cookie: trainer.cookie });
		assert.equal(trainerResponse.status, 200);
		assert.deepEqual(Object.keys(trainerResponse.body).sort(), ['moves', 'pokemon', 'starters']);
		assert.equal(trainerResponse.body.pokemon[0].learnset.find(move => move.id === 'leechseed').level, 7);
		assert.equal(trainerResponse.body.moves.leechseed.category, 'Status');
		assert.doesNotMatch(JSON.stringify(trainerResponse.body), /PBGIFT1:|PBSTART1:|accessCode|password/);
		const response = await request('pokemon', { cookie: adminCookie });
		assert.equal(response.status, 200);
		assert.deepEqual(trainerResponse.body, response.body);
		assert.equal(response.headers.get('cache-control'), 'no-store');
		const pokemon = response.body.pokemon;
		assert.equal(pokemon.length, 530);
		assert.equal(pokemon.filter(entry => !entry.forme).length, 493);
		assert.equal(new Set(pokemon.map(entry => entry.id)).size, pokemon.length);
		assert.ok(pokemon.every(entry => entry.num > 0 && !('password' in entry) && !('accessCode' in entry)));
		assert.equal(pokemon[0].name, 'Bulbasaur');
		assert.deepEqual(pokemon[0].types, ['Grass', 'Poison']);
		assert.equal(pokemon[0].bst, 318);
		assert.deepEqual(pokemon[0].evos, ['Ivysaur']);
		assert.ok(pokemon[0].abilities.some(ability => ability.name === 'Overgrow' && ability.description));
		assert.ok(pokemon.every(entry => entry.gen <= 4 && entry.num <= 493 && entry.abilities.every(ability => !ability.hidden)));
		assert.equal(pokemon.find(entry => entry.id === 'charizardmegax'), undefined);
		assert.equal(pokemon.find(entry => entry.id === 'turtwig').gen, 4);
		assert.equal(pokemon.find(entry => entry.id === 'snivy'), undefined);
		assert.equal(pokemon.find(entry => entry.id === 'deoxysattack').gen, 3);
		await request('accounts/dexexplorer', { method: 'PATCH', cookie: adminCookie, body: { role: 'admin' } });
		assert.equal((await request('pokemon', { cookie: trainer.cookie })).status, 403);
		const promoted = await login('Dex Explorer', code, true);
		assert.equal((await request('pokemon', { cookie: promoted.cookie })).status, 200);
	});
	it('no longer exposes the portal translation endpoint', async () => {
		assert.equal((await request('translations?lang=nl')).status, 405);
	});
});
