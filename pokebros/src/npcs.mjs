import { createHash } from 'node:crypto';
import { PortalError } from './errors.mjs';
import { normalizeArtwork } from './trainer-artwork.mjs';

export const NPC_ROLES = [
  { id: 'nurse', role: 'nurse', label: 'Nurse' },
  { id: 'rocket-grunt', role: 'rocket-grunt', label: 'Team Rocket Grunt' },
  { id: 'rival', role: 'rival', label: 'Rival' },
  ...Array.from({ length: 8 }, (_, index) => ({ id: `gym-leader-${index + 1}`, role: 'gym-leader', label: `Gym leader ${index + 1}`, gym: index + 1 })),
  { id: 'shopkeeper', role: 'shopkeeper', label: 'Shopkeeper' },
  { id: 'professor', role: 'professor', label: 'Professor' },
];

export class Npcs {
  constructor(db) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS npcs (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS npc_artwork (
      npc TEXT NOT NULL REFERENCES npcs(id), slot TEXT NOT NULL CHECK(slot IN ('front','back','avatar')),
      image BLOB NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
      revision TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(npc,slot)
    )`);
    // Seed new roles without resetting names or artwork configured by the admin.
    const insert = db.prepare('INSERT OR IGNORE INTO npcs VALUES (?,?,?)');
    for (const npc of NPC_ROLES) insert.run(npc.id, npc.label, Date.now());
  }
  metadata(id) {
    return Object.fromEntries(this.db.prepare('SELECT slot,width,height,revision,updated FROM npc_artwork WHERE npc=?').all(id).map(row => [row.slot, {
      url: `/api/trainer-portal/npcs/${id}/artwork/${row.slot}?v=${row.revision}`,
      width: row.width, height: row.height, updated: row.updated,
    }]));
  }
  get(id) {
    const role = NPC_ROLES.find(npc => npc.id === id);
    const row = role && this.db.prepare('SELECT name,updated FROM npcs WHERE id=?').get(id);
    if (!row) throw new PortalError(404, 'npc-missing');
    return { ...role, ...row, artwork: this.metadata(id) };
  }
  list() { return NPC_ROLES.map(npc => this.get(npc.id)); }
  rename(id, body) {
    this.get(id);
    if (Object.keys(body).some(key => key !== 'name')) throw new PortalError(400, 'request');
    const name = typeof body.name === 'string' ? body.name.normalize('NFC').trim() : '';
    if (!name || name.length > 40 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) throw new PortalError(400, 'npc-name');
    this.db.prepare('UPDATE npcs SET name=?,updated=? WHERE id=?').run(name, Date.now(), id);
    return this.get(id);
  }
  putArtwork(id, slot, input) {
    this.get(id);
    const { bytes, width, height } = normalizeArtwork(input, slot);
    const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
    this.db.prepare(`INSERT INTO npc_artwork VALUES (?,?,?,?,?,?,?) ON CONFLICT(npc,slot)
      DO UPDATE SET image=excluded.image,width=excluded.width,height=excluded.height,revision=excluded.revision,updated=excluded.updated`)
      .run(id, slot, bytes, width, height, revision, Date.now());
    return this.metadata(id);
  }
  removeArtwork(id, slot) {
    this.get(id);
    this.db.prepare('DELETE FROM npc_artwork WHERE npc=? AND slot=?').run(id, slot);
    return this.metadata(id);
  }
  artwork(id, slot) {
    this.get(id);
    return this.db.prepare('SELECT image FROM npc_artwork WHERE npc=? AND slot=?').get(id, slot);
  }
}
