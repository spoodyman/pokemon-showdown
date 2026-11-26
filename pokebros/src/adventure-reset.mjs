import { PortalError } from './errors.mjs';

export class AdventureReset {
  constructor(db, collection) {
    Object.assign(this, { db, collection });
    db.exec(`CREATE TABLE IF NOT EXISTS adventure_state (
      id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL DEFAULT 0,
      reset_at INTEGER, reset_by TEXT
    ); INSERT OR IGNORE INTO adventure_state (id) VALUES (1)`);
  }
  version() { return this.db.prepare('SELECT version FROM adventure_state WHERE id=1').get().version; }
  requireAdmin(actor) {
    if (this.collection.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
  }
  overview(actor) {
    this.requireAdmin(actor);
    const count = sql => this.db.prepare(sql).get().count;
    return { version: this.version(),
      trainers: count('SELECT COUNT(*) AS count FROM accounts'),
      pokemon: count("SELECT COUNT(*) AS count FROM owned_pokemon WHERE owner NOT LIKE 'npc:%'"),
      battles: count("SELECT COUNT(*) AS count FROM mission_battles WHERE status='active'") + count("SELECT COUNT(*) AS count FROM casual_battles WHERE status='active'"),
      completedMissions: count('SELECT COUNT(*) AS count FROM mission_completions'),
      rivalChosen: !!this.db.prepare("SELECT 1 FROM npc_partners WHERE npc='rival'").get(),
    };
  }
  reset(actor, body) {
    this.requireAdmin(actor);
    if (!body || Object.keys(body).some(key => !['confirmation', 'version', 'expectedAccount'].includes(key)) ||
      body.confirmation !== 'RESET' || !Number.isSafeInteger(body.version) || body.version < 0) throw new PortalError(400, 'reset-confirmation');
    return this.collection.transaction(() => {
      this.requireAdmin(actor);
      // A duplicate request or an old confirmation can never wipe a new adventure.
      if (body.version !== this.version()) throw new PortalError(409, 'adventure-reset');
      const guard = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='keep_last_party_member_on_delete'").get();
      if (!guard?.sql) throw new Error('Party deletion guard is missing.');
      this.db.exec(`
        DELETE FROM mission_completions;
        DELETE FROM mission_battles;
        DELETE FROM casual_battles;
        DELETE FROM battle_challenges;
        DELETE FROM npc_partners;
        DELETE FROM chapter_completions;
        DELETE FROM chapter_unlocks;
        DELETE FROM center_visits;
        DELETE FROM trainer_gifts;
        DELETE FROM item_uses;
        DELETE FROM shop_transactions;
        DELETE FROM starter_claims;
        DELETE FROM pokemon_details;
        DROP TRIGGER keep_last_party_member_on_delete;
        DELETE FROM owned_pokemon;
      `);
      // The guard is suspended only inside this transaction and restored verbatim.
      // SQLite rolls the schema back too if any step fails.
      this.db.exec(guard.sql);
      this.db.exec(`
        DELETE FROM trainer_progress;
        DELETE FROM trainer_items;
        DELETE FROM trainer_wallets;
        UPDATE starter_codes SET claimed_by=NULL, claimed_at=NULL;
        UPDATE pokemon_qr_codes SET claimed_by=NULL, claimed_at=NULL;
      `);
      this.db.prepare('UPDATE adventure_state SET version=version+1, reset_at=?, reset_by=? WHERE id=1').run(Date.now(), actor);
      return { ok: true, version: this.version() };
    });
  }
}
