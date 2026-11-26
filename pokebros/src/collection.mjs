import { randomBytes, randomUUID } from 'node:crypto';
import { PortalError } from './errors.mjs';
import { getTrainerPokedex } from './pokedex.mjs';
import { PokemonDetails } from './pokemon-details.mjs';
import { Evolutions } from './evolutions.mjs';

export const STARTERS = Object.freeze([
  'bulbasaur', 'charmander', 'squirtle', 'chikorita', 'cyndaquil', 'totodile',
  'treecko', 'torchic', 'mudkip', 'turtwig', 'chimchar', 'piplup',
]);
const catalog = new Map(getTrainerPokedex().map(pokemon => [pokemon.id, pokemon]));
const CODE_PREFIX = 'PBSTART1:';
const GIFT_PREFIX = 'PBGIFT1:';

export class PokemonCollection {
  constructor(database) {
    this.db = database;
    database.exec(`
      CREATE TABLE IF NOT EXISTS starter_codes (
        token TEXT PRIMARY KEY, species TEXT NOT NULL,
        mode TEXT NOT NULL CHECK(mode IN ('single','reusable')),
        created INTEGER NOT NULL, claimed_by TEXT, claimed_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS owned_pokemon (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, species TEXT NOT NULL,
        location TEXT NOT NULL CHECK(location IN ('party','box')),
        is_starter INTEGER NOT NULL DEFAULT 0 CHECK(is_starter IN (0,1)),
        source_key TEXT NOT NULL, created INTEGER NOT NULL,
        UNIQUE(owner, source_key)
      );
      CREATE INDEX IF NOT EXISTS pokemon_owner ON owned_pokemon(owner, location);
      CREATE UNIQUE INDEX IF NOT EXISTS one_starter_per_bro ON owned_pokemon(owner) WHERE is_starter=1;
      CREATE TABLE IF NOT EXISTS starter_claims (
        account TEXT PRIMARY KEY, token TEXT NOT NULL, pokemon_id TEXT NOT NULL UNIQUE, created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS pokemon_qr_codes (
        token TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('gift','battle')),
        species TEXT NOT NULL, mode TEXT NOT NULL CHECK(mode IN ('single','reusable')),
        created INTEGER NOT NULL, claimed_by TEXT, claimed_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS gift_qr_species ON pokemon_qr_codes(species, kind, mode, created);
      CREATE TRIGGER IF NOT EXISTS party_capacity_insert BEFORE INSERT ON owned_pokemon
      WHEN NEW.location='party' AND (SELECT COUNT(*) FROM owned_pokemon WHERE owner=NEW.owner AND location='party') >= 6
      BEGIN SELECT RAISE(ABORT, 'party-full'); END;
      CREATE TRIGGER IF NOT EXISTS party_capacity_update BEFORE UPDATE OF location ON owned_pokemon
      WHEN NEW.location='party' AND OLD.location!='party'
        AND (SELECT COUNT(*) FROM owned_pokemon WHERE owner=NEW.owner AND location='party') >= 6
      BEGIN SELECT RAISE(ABORT, 'party-full'); END;
      CREATE TRIGGER IF NOT EXISTS keep_last_party_member BEFORE UPDATE OF location ON owned_pokemon
      WHEN OLD.location='party' AND NEW.location!='party'
        AND (SELECT COUNT(*) FROM owned_pokemon WHERE owner=OLD.owner AND location='party') <= 1
      BEGIN SELECT RAISE(ABORT, 'last-party-member'); END;
      CREATE TRIGGER IF NOT EXISTS keep_last_party_member_on_delete BEFORE DELETE ON owned_pokemon
      WHEN OLD.location='party' AND (SELECT COUNT(*) FROM owned_pokemon WHERE owner=OLD.owner AND location='party') <= 1
      BEGIN SELECT RAISE(ABORT, 'last-party-member'); END;
    `);
    if (!database.prepare('PRAGMA table_info(owned_pokemon)').all().some(column => column.name === 'original_species')) {
      database.exec('ALTER TABLE owned_pokemon ADD COLUMN original_species TEXT');
    }
    database.exec('UPDATE owned_pokemon SET original_species=species WHERE original_species IS NULL');
    this.details = new PokemonDetails(database);
    this.evolutions = new Evolutions(this);
    database.exec(`CREATE TABLE IF NOT EXISTS trainer_progress (
      owner TEXT PRIMARY KEY REFERENCES accounts(id), level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 100)
    )`);
    this.transaction(() => {
      for (const account of database.prepare('SELECT id FROM accounts').all()) {
        this.level(account.id);
        database.prepare(`UPDATE trainer_progress SET level=MAX(level, COALESCE((SELECT MAX(d.level)
          FROM pokemon_details d JOIN owned_pokemon p ON p.id=d.pokemon WHERE p.owner=?),5)) WHERE owner=?`).run(account.id, account.id);
        const level = this.level(account.id);
        for (const pokemon of database.prepare('SELECT * FROM owned_pokemon WHERE owner=?').all(account.id)) this.details.setLevel(pokemon, level);
      }
    });
  }
  level(owner) {
    // Migrate an existing trainer to their highest saved level, never demote.
    this.db.prepare(`INSERT OR IGNORE INTO trainer_progress (owner,level)
      SELECT ?, COALESCE(MAX(d.level),5) FROM pokemon_details d JOIN owned_pokemon p ON p.id=d.pokemon WHERE p.owner=?`).run(owner, owner);
    return this.db.prepare('SELECT level FROM trainer_progress WHERE owner=?').get(owner).level;
  }
  levelUp(owner) {
    const level = Math.min(100, this.level(owner) + 1);
    this.db.prepare('UPDATE trainer_progress SET level=? WHERE owner=?').run(level, owner);
    for (const pokemon of this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=?').all(owner)) this.details.setLevel(pokemon, level);
    return level;
  }
  transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  requireOwner(owner) {
    const account = this.db.prepare('SELECT id, role FROM accounts WHERE id=? AND active=1').get(owner);
    if (!account) throw new PortalError(403, 'forbidden');
    return account;
  }
  view(row) {
    const species = catalog.get(row.species);
    return {
      id: row.id, species: row.species, name: species.name, num: species.num, gen: species.gen,
      types: species.types, location: row.location, isStarter: !!row.is_starter, created: row.created,
      ...this.details.view(row),
    };
  }
  get(owner) {
    this.requireOwner(owner);
    this.level(owner);
    return this.snapshot(owner);
  }
  // Internal read-only projection. Callers must authorize access first.
  snapshot(owner) {
    const pokemon = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? ORDER BY created, id').all(owner).map(row => this.view(row));
    return {
      ...(this.services ? { services: this.services() } : {}),
      level: this.db.prepare('SELECT level FROM trainer_progress WHERE owner=?').get(owner)?.level ?? 5,
      starterChosen: !!this.db.prepare('SELECT 1 FROM starter_claims WHERE account=?').get(owner),
      party: pokemon.filter(pokemon => pokemon.location === 'party'),
      box: pokemon.filter(pokemon => pokemon.location === 'box'),
    };
  }
  createCodes(actor, { species, mode } = {}) {
    if (!['single', 'reusable'].includes(mode) || (species !== 'all' && !STARTERS.includes(species))) {
      throw new PortalError(400, 'starter-code-request');
    }
    return this.transaction(() => {
      if (this.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
      return (species === 'all' ? STARTERS : [species]).map(id => {
        const token = randomBytes(18).toString('base64url');
        this.db.prepare('INSERT INTO starter_codes (token,species,mode,created) VALUES (?,?,?,?)').run(token, id, mode, Date.now());
        return { species: id, name: catalog.get(id).name, mode, code: CODE_PREFIX + token };
      });
    });
  }
  insert(owner, species, sourceKey, starter = false) {
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM owned_pokemon WHERE owner=? AND location='party'").get(owner).count;
    const id = randomUUID();
    this.db.prepare('INSERT INTO owned_pokemon (id,owner,species,location,is_starter,source_key,created,original_species) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, owner, species, count < 6 ? 'party' : 'box', starter ? 1 : 0, sourceKey, Date.now(), species);
    const row = this.db.prepare('SELECT * FROM owned_pokemon WHERE id=?').get(id);
    this.details.create(row, owner.startsWith('npc:') ? 5 : this.level(owner));
    return this.view(row);
  }
  createGiftCodes(actor, { species, mode, kind = 'gift' } = {}) {
    if (kind !== 'gift' || !catalog.has(species) || !['single', 'reusable'].includes(mode)) {
      throw new PortalError(400, 'gift-code-request');
    }
    return this.transaction(() => {
      if (this.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
      return [this.issueGiftCode(species, mode)];
    });
  }
  giftCodeView({ species, mode, token }) {
    return { kind: 'gift', species, name: catalog.get(species).name, mode, code: GIFT_PREFIX + token };
  }
  issueGiftCode(species, mode) {
    const token = randomBytes(18).toString('base64url');
    this.db.prepare("INSERT INTO pokemon_qr_codes (token,kind,species,mode,created) VALUES (?,'gift',?,?,?)")
      .run(token, species, mode, Date.now());
    return this.giftCodeView({ species, mode, token });
  }
  prepareGiftCodes(actor, { species, mode } = {}) {
    if (!Array.isArray(species) || !species.length || species.length > 24 ||
      new Set(species).size !== species.length || species.some(id => !catalog.has(id)) ||
      !['single', 'reusable'].includes(mode)) throw new PortalError(400, 'gift-code-request');
    return this.transaction(() => {
      if (this.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
      // Reuse saved, available codes so filtering and reloading never replace printed cards.
      const available = this.db.prepare(`SELECT * FROM pokemon_qr_codes
        WHERE species=? AND kind='gift' AND mode=? AND (mode='reusable' OR claimed_by IS NULL)
        ORDER BY created DESC, rowid DESC LIMIT 1`);
      return species.map(id => {
        const card = available.get(id, mode);
        return card ? this.giftCodeView(card) : this.issueGiftCode(id, mode);
      });
    });
  }
  claimGift(owner, code) {
    if (typeof code !== 'string' || !/^PBGIFT1:[A-Za-z0-9_-]{24}$/.test(code)) throw new PortalError(400, 'invalid-gift-code');
    const token = code.slice(GIFT_PREFIX.length);
    return this.transaction(() => {
      this.requireOwner(owner);
      const card = this.db.prepare('SELECT * FROM pokemon_qr_codes WHERE token=?').get(token);
      // A future battle code must never award a Pokémon through the gift endpoint.
      if (!card || card.kind !== 'gift' || !catalog.has(card.species)) throw new PortalError(404, 'invalid-gift-code');
      const sourceKey = `gift:${token}`;
      const existing = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? AND source_key=?').get(owner, sourceKey);
      if (existing) return { created: false, pokemon: this.view(existing), collection: this.get(owner) };
      if (card.mode === 'single' && card.claimed_by) throw new PortalError(409, 'gift-code-used');
      const firstPartner = !this.db.prepare('SELECT 1 FROM starter_claims WHERE account=?').get(owner);
      if (firstPartner && !STARTERS.includes(card.species)) throw new PortalError(409, 'starter-required');
      const pokemon = this.insert(owner, card.species, sourceKey, firstPartner);
      if (firstPartner) this.db.prepare('INSERT INTO starter_claims VALUES (?,?,?,?)').run(owner, code, pokemon.id, Date.now());
      if (card.mode === 'single') this.db.prepare('UPDATE pokemon_qr_codes SET claimed_by=?, claimed_at=? WHERE token=?').run(owner, Date.now(), token);
      return { created: true, pokemon, collection: this.get(owner) };
    });
  }
  claim(owner, code) {
    if (typeof code !== 'string' || !/^PBSTART1:[A-Za-z0-9_-]{24}$/.test(code)) throw new PortalError(400, 'invalid-starter-code');
    const token = code.slice(CODE_PREFIX.length);
    return this.transaction(() => {
      this.requireOwner(owner);
      const existing = this.db.prepare('SELECT * FROM starter_claims WHERE account=?').get(owner);
      if (existing) {
        if (existing.token !== token) throw new PortalError(409, 'starter-already-chosen');
        // A retry after a lost response returns the original Pokémon, never a second one.
        return { created: false, pokemon: this.view(this.db.prepare('SELECT * FROM owned_pokemon WHERE id=?').get(existing.pokemon_id)), collection: this.get(owner) };
      }
      const card = this.db.prepare('SELECT * FROM starter_codes WHERE token=?').get(token);
      if (!card || !STARTERS.includes(card.species)) throw new PortalError(404, 'invalid-starter-code');
      if (card.mode === 'single' && card.claimed_by) throw new PortalError(409, 'starter-code-used');
      const pokemon = this.insert(owner, card.species, 'starter', true);
      this.db.prepare('INSERT INTO starter_claims VALUES (?,?,?,?)').run(owner, token, pokemon.id, Date.now());
      if (card.mode === 'single') this.db.prepare('UPDATE starter_codes SET claimed_by=?, claimed_at=? WHERE token=?').run(owner, Date.now(), token);
      return { created: true, pokemon, collection: this.get(owner) };
    });
  }
  owned(owner, id) {
    this.requireOwner(owner);
    const pokemon = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? AND id=?').get(owner, id);
    if (!pokemon) throw new PortalError(404, 'pokemon-missing');
    return pokemon;
  }
  trainingOptions(owner, id) {
    return this.details.trainingOptions(this.owned(owner, id));
  }
  updateDetails(owner, id, changes) {
    return this.transaction(() => {
      this.assertNotBattling?.(owner);
      this.details.update(this.owned(owner, id), changes);
      return this.get(owner);
    });
  }
  move(owner, id, location) {
    if (!['party', 'box'].includes(location)) throw new PortalError(400, 'request');
    return this.transaction(() => {
      this.requireOwner(owner);
      this.assertNotBattling?.(owner);
      const pokemon = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? AND id=?').get(owner, id);
      if (!pokemon) throw new PortalError(404, 'pokemon-missing');
      if (pokemon.location !== location) {
        const count = this.db.prepare("SELECT COUNT(*) AS count FROM owned_pokemon WHERE owner=? AND location='party'").get(owner).count;
        if (location === 'box' && count <= 1) throw new PortalError(409, 'last-party-member');
        if (location === 'party' && count >= 6) throw new PortalError(409, 'party-full');
        this.db.prepare('UPDATE owned_pokemon SET location=? WHERE owner=? AND id=?').run(location, owner, id);
      }
      return this.get(owner);
    });
  }
  /** Shared acquisition path for future game rewards. Never exposed as a trainer-selected species API. */
  receive(owner, species, sourceKey) {
    if (!catalog.has(species) || typeof sourceKey !== 'string' || !sourceKey || sourceKey.length > 120 || sourceKey === 'starter') {
      throw new PortalError(400, 'request');
    }
    return this.transaction(() => {
      this.requireOwner(owner);
      if (!this.db.prepare('SELECT 1 FROM starter_claims WHERE account=?').get(owner)) throw new PortalError(409, 'starter-required');
      const existing = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? AND source_key=?').get(owner, sourceKey);
      if (existing && (existing.original_species || existing.species) !== species) throw new PortalError(409, 'reward-conflict');
      return { pokemon: existing ? this.view(existing) : this.insert(owner, species, sourceKey), collection: this.get(owner) };
    });
  }
}
