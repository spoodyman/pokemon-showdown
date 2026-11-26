import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PokemonCollection, STARTERS } from '../src/collection.mjs';

describe('Starter claims and Pokémon storage', () => {
  let db, collection;
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY, role TEXT, active INTEGER); INSERT INTO accounts VALUES ('admin','admin',1), ('ash','trainer',1), ('misty','trainer',1), ('brock','trainer',1), ('disabled','trainer',0)");
    collection = new PokemonCollection(db);
  });
  afterEach(() => db.close());
  const rejects = (fn, code) => assert.throws(fn, error => error.code === code && error.status >= 400 && error.status < 500);
  const issue = (mode = 'single', species = 'bulbasaur') => collection.createCodes('admin', { species, mode })[0].code;
  it('issues only the twelve Gen 1–4 starters, in either mode, to active admins', () => {
    assert.deepEqual(STARTERS, ['bulbasaur','charmander','squirtle','chikorita','cyndaquil','totodile','treecko','torchic','mudkip','turtwig','chimchar','piplup']);
    const seen = new Set();
    for (const mode of ['single', 'reusable']) {
      const cards = collection.createCodes('admin', { species: 'all', mode });
      assert.equal(cards.length, 12);
      for (const card of cards) {
        assert.match(card.code, /^PBSTART1:[A-Za-z0-9_-]{24}$/);
        assert.equal(card.mode, mode);
        assert.ok(!seen.has(card.code)); seen.add(card.code);
        assert.ok(!card.code.toLowerCase().includes(card.species));
      }
    }
    for (const species of ['pikachu', 'snivy', 'charizard', '', null]) rejects(() => issue('single', species), 'starter-code-request');
    rejects(() => issue('unlimited'), 'starter-code-request');
    for (const actor of ['ash', 'disabled', 'unknown']) rejects(() => collection.createCodes(actor, {species:'piplup', mode:'single'}), 'forbidden');
  });
  it('consumes a single-use code once and makes same-bro retries idempotent', () => {
    const code = issue();
    const first = collection.claim('ash', code);
    assert.equal(first.created, true);
    assert.equal(first.collection.party.length, 1);
    assert.equal(first.pokemon.isStarter, true);
    assert.equal(first.pokemon.location, 'party');
    assert.equal(first.collection.starterChosen, true);
    assert.deepEqual(collection.claim('ash', code), {...first, created:false});
    rejects(() => collection.claim('misty', code), 'starter-code-used');
    assert.deepEqual(collection.get('misty'), {level:5, starterChosen:false, party:[], box:[]});
    rejects(() => collection.claim('ash', issue()), 'starter-already-chosen');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM owned_pokemon').get().n, 1);
  });
  it('allows multiple bros to share a reusable code, but each bro receives only one starter', () => {
    const code = issue('reusable', 'piplup');
    const a = collection.claim('ash', code), b = collection.claim('misty', code);
    assert.notEqual(a.pokemon.id, b.pokemon.id);
    assert.equal(b.pokemon.species, 'piplup');
    assert.equal(collection.claim('ash', code).created, false);
    rejects(() => collection.claim('ash', issue('reusable', 'chimchar')), 'starter-already-chosen');
    assert.equal(db.prepare('SELECT claimed_by FROM starter_codes WHERE token=?').get(code.slice(9)).claimed_by, null);
  });
  it('rejects malformed, invented and disabled-account claims without consuming cards', () => {
    for (const code of [null, 123, 'bulbasaur', 'PBSTART1:bulbasaur', '<script>', 'https://example.com/']) rejects(() => collection.claim('ash', code), 'invalid-starter-code');
    rejects(() => collection.claim('ash', 'PBSTART1:' + 'x'.repeat(24)), 'invalid-starter-code');
    const code = issue();
    rejects(() => collection.claim('disabled', code), 'forbidden');
    rejects(() => collection.claim('unknown', code), 'forbidden');
    assert.equal(collection.claim('ash', code).created, true);
    assert.equal(collection.get('ash').party[0].source_key, undefined);
    assert.ok(!JSON.stringify(collection.get('ash')).includes(code));
  });
  it('requires a starter first and routes the seventh and later rewards into the box', () => {
    rejects(() => collection.receive('ash', 'pikachu', 'reward:0'), 'starter-required');
    const starter = collection.claim('ash', issue()).pokemon;
    rejects(() => collection.move('ash', starter.id, 'box'), 'last-party-member');
    for (let i = 0; i < 7; i++) collection.receive('ash', 'pikachu', `reward:${i}`);
    const data = collection.get('ash');
    assert.equal(data.party.length, 6); assert.equal(data.box.length, 2);
    rejects(() => collection.move('ash', data.box[0].id, 'party'), 'party-full');
    collection.move('ash', starter.id, 'box');
    collection.move('ash', data.box[0].id, 'party');
    assert.equal(collection.get('ash').party.length, 6);
    assert.equal(collection.get('ash').box.length, 2);
    assert.equal(collection.claim('ash', db.prepare('SELECT token FROM starter_claims WHERE account=?').get('ash').token.replace(/^/, 'PBSTART1:')).pokemon.location, 'box');
  });
  it('enforces ownership, idempotent rewards and moves, and at least one party member', () => {
    const starter = collection.claim('ash', issue()).pokemon;
    const reward = collection.receive('ash', 'eevee', 'event:1');
    assert.deepEqual(collection.receive('ash', 'eevee', 'event:1'), reward);
    rejects(() => collection.receive('ash', 'pikachu', 'event:1'), 'reward-conflict');
    rejects(() => collection.receive('ash', 'snivy', 'event:2'), 'request');
    rejects(() => collection.receive('ash', 'eevee', 'starter'), 'request');
    rejects(() => collection.move('misty', starter.id, 'box'), 'pokemon-missing');
    rejects(() => collection.move('ash', starter.id, 'release'), 'request');
    const boxed = collection.move('ash', starter.id, 'box');
    assert.deepEqual(collection.move('ash', starter.id, 'box'), boxed);
    rejects(() => collection.move('ash', reward.pokemon.id, 'box'), 'last-party-member');
    assert.equal(collection.get('ash').party.length, 1);
    assert.equal(collection.get('misty').party.length, 0);
  });
  it('retains claims and storage when the service is recreated and protects DB party limits', () => {
    const code = issue();
    const first = collection.claim('ash', code);
    collection = new PokemonCollection(db);
    assert.deepEqual(collection.get('ash'), first.collection);
    assert.equal(collection.claim('ash', code).pokemon.id, first.pokemon.id);
    rejects(() => collection.claim('misty', code), 'starter-code-used');
    assert.throws(() => db.prepare('DELETE FROM owned_pokemon WHERE owner=?').run('ash'), /last-party-member/);
    for (let i=0;i<5;i++) collection.receive('ash', 'eevee', `event:${i}`);
    assert.throws(() => db.prepare("INSERT INTO owned_pokemon (id,owner,species,location,is_starter,source_key,created) VALUES ('extra','ash','eevee','party',0,'extra',1)").run(), /party-full/);
  });
});
