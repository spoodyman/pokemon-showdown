import { randomInt } from 'node:crypto';
import { STARTERS } from './collection.mjs';
import { PortalError } from './errors.mjs';
import { chapterLessons } from './chapter-lessons.mjs';

const RIVAL_OWNER = 'npc:rival'; // Account IDs are alphanumeric, so this cannot be a trainer.

export class Chapters {
  constructor(db, collection, npcs, artwork) {
    Object.assign(this, { db, collection, npcs, artwork });
    this.listeners = new Set();
    // NPC partners use the same saved Pokémon stats/moves as trainers, without
    // creating a login account or issuing/consuming a printed gift code.
    db.exec(`CREATE TABLE IF NOT EXISTS npc_partners (
      npc TEXT PRIMARY KEY REFERENCES npcs(id),
      pokemon TEXT NOT NULL UNIQUE REFERENCES owned_pokemon(id)
    );
    CREATE TABLE IF NOT EXISTS chapter_completions (
      chapter INTEGER PRIMARY KEY CHECK(chapter BETWEEN 0 AND 4),
      completed_at INTEGER NOT NULL, completed_by TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chapter_unlocks (
      chapter INTEGER PRIMARY KEY, unlocked_at INTEGER NOT NULL
    )`);
    const schema = db.prepare("SELECT sql FROM sqlite_master WHERE name='chapter_completions'").get().sql;
    if (/BETWEEN\s+0\s+AND\s+2/i.test(schema)) collection.transaction(() => {
      db.exec(`ALTER TABLE chapter_completions RENAME TO chapter_completions_legacy;
        CREATE TABLE chapter_completions (chapter INTEGER PRIMARY KEY CHECK(chapter BETWEEN 0 AND 4),
          completed_at INTEGER NOT NULL, completed_by TEXT NOT NULL);
        INSERT INTO chapter_completions SELECT * FROM chapter_completions_legacy;
        DROP TABLE chapter_completions_legacy;`);
    });
  }
  requireAdmin(actor) {
    if (this.collection.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
  }
  progress() {
    const completed = new Set(this.db.prepare('SELECT chapter FROM chapter_completions').all().map(row => row.chapter));
    // Latch the group milestone once reached. New bros do not relock the story.
    if (completed.has(2) && !this.db.prepare('SELECT 1 FROM chapter_unlocks WHERE chapter=3').get()) {
      const challenge = this.rivalChallenge();
      if (challenge.total && !challenge.remaining.length) this.db.prepare('INSERT OR IGNORE INTO chapter_unlocks VALUES (3,?)').run(Date.now());
    }
    const rivalCleared = !!this.db.prepare('SELECT 1 FROM chapter_unlocks WHERE chapter=3').get();
    return [0, 1, 2, 3, 4].map(chapter => ({ chapter, completed: completed.has(chapter),
      unlocked: completed.has(chapter) || chapter === 0 || (completed.has(chapter - 1) && (chapter !== 3 || rivalCleared)) }));
  }
  rivalChallenge() {
    const bros = this.db.prepare(`SELECT a.id,a.gamertag,m.completed FROM accounts a
      LEFT JOIN mission_completions m ON m.owner=a.id AND m.mission='rival-1'
      WHERE a.active=1 ORDER BY a.created,a.id`).all();
    return { total: bros.length, won: bros.filter(bro => bro.completed !== null).length,
      remaining: bros.filter(bro => bro.completed === null).map(bro => bro.gamertag) };
  }
  services() {
    const completed = new Set(this.db.prepare('SELECT chapter FROM chapter_completions WHERE chapter IN (3,4)').all().map(row => row.chapter));
    return { center: completed.has(3), mart: completed.has(4) };
  }
  status(actor) {
    this.requireAdmin(actor);
    return { progress: this.progress(), rivalChallenge: this.rivalChallenge() };
  }
  requireUnlocked(actor, chapter) {
    this.requireAdmin(actor);
    if (!Number.isInteger(chapter) || chapter < 0 || chapter > 4) throw new PortalError(400, 'request');
    if (!this.progress()[chapter].unlocked) throw new PortalError(409, 'chapter-locked');
  }
  complete(actor, body) {
    if (!body || Object.keys(body).some(key => key !== 'chapter')) throw new PortalError(400, 'request');
    return this.collection.transaction(() => {
      this.requireUnlocked(actor, body.chapter);
      this.db.prepare('INSERT OR IGNORE INTO chapter_completions VALUES (?,?,?)').run(body.chapter, Date.now(), actor);
      return { ...this.status(actor), services: this.services() };
    });
  }
  rivalStarter() {
    const row = this.db.prepare(`SELECT p.* FROM npc_partners n
      JOIN owned_pokemon p ON p.id=n.pokemon WHERE n.npc='rival'`).get();
    return row ? this.collection.view(row) : null;
  }
  remainingStarters() {
    // Inactive bros still made their choice. A later gift isn't their starter.
    const chosen = new Set(this.db.prepare(`SELECT COALESCE(p.original_species,p.species) AS species FROM owned_pokemon p
      JOIN accounts a ON a.id=p.owner WHERE p.is_starter=1`).all().map(row => row.species));
    return STARTERS.filter(id => !chosen.has(id));
  }
  overview(actor) {
    this.requireAdmin(actor);
    const trainers = this.db.prepare(`SELECT p.*, a.gamertag FROM owned_pokemon p
      JOIN accounts a ON a.id=p.owner WHERE p.is_starter=1 AND a.active=1
      ORDER BY p.created, a.id`).all().map(row => ({
      id: row.owner, name: row.gamertag, artwork: this.artwork.metadata(row.owner),
      pokemon: this.collection.view(row),
    }));
    const awaiting = this.db.prepare(`SELECT a.gamertag FROM accounts a
      WHERE a.active=1 AND a.role='trainer'
      AND NOT EXISTS (SELECT 1 FROM owned_pokemon p WHERE p.owner=a.id AND p.is_starter=1)
      ORDER BY a.created,a.id`).all().map(row => row.gamertag);
    const music = Object.fromEntries([0, 1, 2, 3, 4].map(chapter => [chapter, this.music?.track(`chapter:${chapter}`) || (chapter ? 'none' : 'dpp-trainer')]));
    return { ...this.status(actor), trainers, awaiting, cast: this.cast(), professor: this.npcs.get('professor'), rival: this.npcs.get('rival'),
      nurse: this.npcs.get('nurse'), shopkeeper: this.npcs.get('shopkeeper'), music,
      musicUrls: Object.fromEntries(Object.entries(music).map(([chapter, track]) => [chapter, track === 'none' ? null : this.music?.url(track) || '/portal/assets/battle/dpp-trainer.mp3'])),
      lessons: chapterLessons(),
      rivalStarter: this.rivalStarter(), remainingStarters: this.remainingStarters().length };
  }
  cast() {
    // Include every active bro, including admins, whether or not they have scanned.
    return this.db.prepare('SELECT id,gamertag FROM accounts WHERE active=1 ORDER BY created,id').all().map(account => {
      const row = this.db.prepare('SELECT * FROM owned_pokemon WHERE owner=? AND is_starter=1').get(account.id);
      return { id: account.id, name: account.gamertag, artwork: this.artwork.metadata(account.id),
        pokemon: row ? this.collection.view(row) : null };
    });
  }
  notify() {
    for (const listener of this.listeners) listener();
  }
  closeFeeds() {
    for (const listener of this.listeners) listener.close();
  }
  chooseRivalStarter(actor, body) {
    if (!body || Object.keys(body).length) throw new PortalError(400, 'request');
    return this.collection.transaction(() => {
      this.requireAdmin(actor);
      const existing = this.rivalStarter();
      if (existing) return { created: false, pokemon: existing };
      const remaining = this.remainingStarters();
      if (!remaining.length) throw new PortalError(409, 'rival-no-starters');
      const pokemon = this.collection.insert(RIVAL_OWNER, remaining[randomInt(remaining.length)], 'chapter:2', true);
      this.db.prepare("INSERT INTO npc_partners (npc,pokemon) VALUES ('rival',?)").run(pokemon.id);
      return { created: true, pokemon };
    });
  }
}
