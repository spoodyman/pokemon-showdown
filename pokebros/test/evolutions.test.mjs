import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { EVOLUTIONS, EVOLUTION_ITEMS } from '../src/evolutions.mjs';
import { createApp } from '../server.mjs';

const use = item => ({ item, requestId: randomUUID(), expectedAccount: 'bro' });
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-evolution-')), filename = join(directory, 'accounts.db');
  let p = new TrainerPortal(filename);
  t.after(() => { p.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin', 'admin'], ['bro', 'trainer'], ['other', 'trainer']]) {
    p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id, id, 'fixture', role, Date.now());
  }
  const c = p.pokemonCollection, code = c.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code;
  const starter = c.claim('bro', code).pokemon;
  return { get p() { return p; }, starter, code, reopen() { p.close(); p = new TrainerPortal(filename); void p.db; } };
}
function stock(p, item, quantity = 3) {
  p.missions.bag('bro');
  p.db.prepare("UPDATE trainer_items SET quantity=? WHERE owner='bro' AND item=?").run(quantity, item);
}
const count = (p, item) => p.missions.bag('bro').items.find(i => i.id === item).quantity;

test('all forty Gen 1–4 stone and trade-with-item evolutions use the correct item and form', t => {
  const { p } = fixture(t), c = p.pokemonCollection;
  const rules = EVOLUTIONS.filter(r => r.item && ['useItem', 'trade'].includes(r.type));
  assert.equal(rules.length, 40);
  assert.ok(EVOLUTION_ITEMS.has('thunderstone') && EVOLUTION_ITEMS.has('metalcoat'));
  for (const rule of rules) {
    const pokemon = c.receive('bro', rule.from, `rule:${rule.to}`).pokemon;
    if (rule.gender) p.db.prepare('UPDATE pokemon_details SET gender=? WHERE pokemon=?').run(rule.gender, pokemon.id);
    stock(p, rule.item);
    const before = c.view(c.owned('bro', pokemon.id));
    const result = p.missions.inventory.use('bro', pokemon.id, use(rule.item));
    assert.equal(result.pokemon.species, rule.to, rule.to);
    assert.equal(result.pokemon.id, before.id);
    assert.equal(result.pokemon.location, before.location);
    assert.equal(result.pokemon.level, before.level);
    assert.deepEqual(result.pokemon.moves, before.moves);
    assert.ok(result.pokemon.ability, `${rule.to} has a legal Gen 4 ability`);
    assert.ok(Object.values(result.pokemon.ivs).every(iv => iv === 31));
    assert.equal(count(p, rule.item), 2);
    assert.equal(result.receipt.evolution.from.species, rule.from);
  }
});

test('gender restrictions, incompatible forms and Gen 4 location rules cannot spend an item', t => {
  const { p } = fixture(t), c = p.pokemonCollection, inventory = p.missions.inventory;
  for (const [species, item, gender] of [['kirlia', 'dawnstone', 'F'], ['snorunt', 'dawnstone', 'M'],
    ['eevee', 'leafstone', 'M'], ['magneton', 'thunderstone', 'N'], ['bulbasaur', 'thunderstone', 'M']]) {
    const pokemon = c.receive('bro', species, `invalid:${species}`).pokemon;
    p.db.prepare('UPDATE pokemon_details SET gender=? WHERE pokemon=?').run(gender, pokemon.id);
    stock(p, item);
    const option = inventory.care('bro', pokemon.id).evolutions.find(i => i.id === item);
    assert.equal(option.canUse, false); assert.ok(option.reason);
    assert.throws(() => inventory.use('bro', pokemon.id, use(item)), { code: 'evolution-unavailable' });
    assert.equal(count(p, item), 3); assert.equal(inventory.pokemon('bro', pokemon.id).species, species);
  }
  for (const item of ['razorclaw', 'razorfang', 'ovalstone']) assert.ok(!EVOLUTION_ITEMS.has(item), 'Held-level items retain their distinct trigger');
});

test('evolution preserves box placement, damage, status, nature, PP and ability slot; fainted partners stay fainted', t => {
  const { p } = fixture(t), c = p.pokemonCollection;
  const onix = c.receive('bro', 'onix', 'gift:onix').pokemon;
  c.move('bro', onix.id, 'box');
  p.db.prepare("UPDATE pokemon_details SET hp=7,status='psn',ability='Sturdy',nature='adamant',held_item='leftovers',moves=? WHERE pokemon=?")
    .run(JSON.stringify([{ id: 'tackle', pp: 2 }, { id: 'harden', pp: 0 }]), onix.id);
  const before = p.missions.inventory.pokemon('bro', onix.id);
  stock(p, 'metalcoat');
  const after = p.missions.inventory.use('bro', onix.id, use('metalcoat')).pokemon;
  assert.equal(after.location, 'box'); assert.equal(after.ability.name, 'Sturdy');
  assert.equal(after.maxHp - after.hp, before.maxHp - before.hp);
  for (const key of ['id', 'level', 'gender', 'nature', 'item', 'status', 'ivs', 'evs', 'moves']) assert.deepEqual(after[key], before[key], key);
  const pikachu = c.receive('bro', 'pikachu', 'gift:pikachu').pokemon;
  p.db.prepare('UPDATE pokemon_details SET hp=0 WHERE pokemon=?').run(pikachu.id); stock(p, 'thunderstone');
  assert.equal(p.missions.inventory.use('bro', pikachu.id, use('thunderstone')).pokemon.hp, 0);
});

test('a held trade item can be consumed without a bag copy, and evolution retains legal pre-evolution moves', t => {
  const { p } = fixture(t), c = p.pokemonCollection, inventory = p.missions.inventory;
  const onix = c.receive('bro', 'onix', 'held:onix').pokemon;
  stock(p, 'metalcoat', 1);
  inventory.hold('bro', onix.id, { ...use('metalcoat'), action: 'hold' });
  assert.equal(count(p, 'metalcoat'), 0);
  assert.equal(inventory.care('bro', onix.id).evolutions.find(i => i.id === 'metalcoat').fromHeld, true);
  const evolved = inventory.use('bro', onix.id, use('metalcoat'));
  assert.equal(evolved.pokemon.item, null); assert.equal(evolved.receipt.fromHeld, true); assert.equal(count(p, 'metalcoat'), 0);
  const pikachu = c.receive('bro', 'pikachu', 'held:pikachu').pokemon;
  stock(p, 'thunderstone');
  const raichu = inventory.use('bro', pikachu.id, use('thunderstone')).pokemon;
  assert.ok(c.trainingOptions('bro', pikachu.id).moves.some(m => m.id === 'growl' && m.retained));
  c.updateDetails('bro', pikachu.id, { nature: 'serious', ability: raichu.ability.name, moves: raichu.moves.map(m => m.id) });
  assert.throws(() => c.updateDetails('bro', pikachu.id, { nature: 'serious', ability: raichu.ability.name, moves: ['flamethrower'] }), { code: 'pokemon-move-level' });
});

test('evolution and item consumption roll back together and old retries cannot repeat or reverse an evolution', t => {
  const f = fixture(t), p = f.p, c = p.pokemonCollection;
  const original = c.receive('bro', 'porygon', 'gift:original').pokemon;
  stock(p, 'upgrade'); stock(p, 'dubiousdisc');
  p.db.exec("CREATE TRIGGER fail_evolution_receipt BEFORE INSERT ON item_uses BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  const request = use('upgrade');
  assert.throws(() => p.missions.inventory.use('bro', original.id, request), /fixture failure/);
  assert.equal(p.missions.inventory.pokemon('bro', original.id).species, 'porygon'); assert.equal(count(p, 'upgrade'), 3);
  p.db.exec('DROP TRIGGER fail_evolution_receipt');
  const first = p.missions.inventory.use('bro', original.id, request);
  p.missions.inventory.use('bro', original.id, use('dubiousdisc'));
  f.reopen();
  const retry = f.p.missions.inventory.use('bro', original.id, request);
  assert.deepEqual(retry.receipt, first.receipt);
  assert.equal(retry.pokemon.species, 'porygonz'); assert.equal(count(f.p, 'upgrade'), 2);
  assert.equal(f.p.pokemonCollection.receive('bro', 'porygon', 'gift:original').pokemon.species, 'porygonz');
  assert.throws(() => f.p.missions.inventory.use('bro', original.id, { ...request, item: 'dubiousdisc' }), { code: 'item-conflict' });
});

test('ownership, inventory, target validation and battle locks apply to evolution', t => {
  const { p } = fixture(t), c = p.pokemonCollection, inventory = p.missions.inventory;
  const pikachu = c.receive('bro', 'pikachu', 'checks:pikachu').pokemon;
  assert.throws(() => inventory.use('bro', pikachu.id, use('thunderstone')), { code: 'item-empty' });
  stock(p, 'thunderstone');
  assert.throws(() => inventory.use('other', pikachu.id, use('thunderstone')), { code: 'pokemon-missing' });
  assert.throws(() => inventory.use('bro', pikachu.id, { ...use('thunderstone'), target: 'mewtwo' }), { code: 'item-request' });
  const rival = c.insert('npc:rival', 'charmander', 'chapter:2', true);
  p.db.prepare("INSERT INTO npc_partners VALUES ('rival',?)").run(rival.id);
  p.missions.start('bro', {});
  assert.equal(inventory.care('bro', pikachu.id).evolutions.find(i => i.id === 'thunderstone').canUse, false);
  assert.throws(() => inventory.use('bro', pikachu.id, use('thunderstone')), { code: 'battle-active' });
  assert.equal(count(p, 'thunderstone'), 3);
});

test('the shared evolution service accepts level triggers and preserves original starter claims', t => {
  const { p, starter, code } = fixture(t), c = p.pokemonCollection;
  assert.throws(() => c.transaction(() => c.evolutions.evolve('bro', starter.id, { kind: 'level' })), { code: 'evolution-unavailable' });
  c.details.setLevel(c.owned('bro', starter.id), 16);
  const evolution = c.transaction(() => c.evolutions.evolve('bro', starter.id, { kind: 'level' }));
  assert.equal(evolution.to.species, 'ivysaur'); assert.equal(evolution.to.level, 16);
  assert.equal(c.claim('bro', code).pokemon.id, starter.id);
  assert.equal(c.claim('bro', code).pokemon.species, 'ivysaur');
  assert.ok(!p.chapters.remainingStarters().includes('bulbasaur'));
});

test('evolution music is configurable only by admins and survives adventure reset', t => {
  const { p, starter } = fixture(t);
  const initial = p.missions.inventory.care('bro', starter.id).evolutionMusic;
  assert.match(initial.transform.url, /evolution\.wav$/); assert.match(initial.complete.url, /evolution-complete\.wav$/);
  assert.throws(() => p.music.update('bro', { scene: 'evolution:transform', track: 'dpp-trainer' }), { code: 'forbidden' });
  p.music.update('admin', { scene: 'evolution:transform', track: 'dpp-trainer' });
  p.music.update('admin', { scene: 'evolution:complete', track: 'none' });
  const configured = p.music.evolution();
  assert.equal(configured.transform.id, 'dpp-trainer'); assert.equal(configured.complete, null);
  p.adventureReset.reset('admin', { confirmation: 'RESET', version: 0 });
  assert.deepEqual(p.music.evolution(), configured);
});

test('simultaneous HTTP evolution retries consume only one item and return the same saved animation', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-evolution-api-')), app = createApp({ database: join(directory, 'accounts.db') });
  t.after(async () => { app.server.closeAllConnections(); await new Promise(r => app.server.close(r)); app.accounts.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  await app.accounts.provisionAdmin('Bro', 'test-password-123');
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}/api/trainer-portal/`;
  const headers = { 'Content-Type': 'application/json', 'X-Portal-Request': '1' };
  const login = await fetch(base + 'login', { method: 'POST', headers, body: JSON.stringify({ gamertag: 'Bro', password: 'test-password-123' }) });
  headers.cookie = login.headers.get('set-cookie').split(';')[0];
  const p = app.accounts, c = p.pokemonCollection;
  c.claim('bro', c.createCodes('bro', { species: 'bulbasaur', mode: 'single' })[0].code);
  const pikachu = c.receive('bro', 'pikachu', 'api:pikachu').pokemon; stock(p, 'thunderstone');
  const route = base + `collection/${pikachu.id}/items`, body = JSON.stringify(use('thunderstone'));
  const responses = await Promise.all([1, 2].map(() => fetch(route, { method: 'POST', headers, body })));
  assert.ok(responses.every(r => r.status === 200));
  const results = await Promise.all(responses.map(r => r.json()));
  assert.deepEqual(results[0].receipt, results[1].receipt); assert.equal(count(p, 'thunderstone'), 2);
  assert.equal(results[0].pokemon.species, 'raichu'); assert.equal(results[0].receipt.evolution.from.species, 'pikachu');
  assert.equal((await fetch(route, { method: 'POST', headers: { ...headers, Origin: 'https://invalid.example' }, body })).status, 403);
});
