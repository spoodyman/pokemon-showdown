import { randomInt } from 'node:crypto';
import { PortalError } from './errors.mjs';
import { MUSIC_TRACKS, musicCatalog, musicRoot } from './music-catalog.mjs';

export { MUSIC_TRACKS };
const scenes = [
  { id: 'mission:rival-1', name: 'Mission 1 · Your first rival', default: 'dpp-rival' },
  { id: 'chapter:0', name: 'Prologue · The adventure awaits', default: 'dpp-trainer' },
  { id: 'chapter:1', name: 'Chapter 1 · Our first partners', default: 'none' },
  { id: 'chapter:2', name: 'Chapter 2 · A new challenger', default: 'none' },
  { id: 'chapter:3', name: 'Chapter 3 · The Pokémon Center', default: 'none' },
  { id: 'chapter:4', name: 'Chapter 4 · The Poké Mart', default: 'none' },
  { id: 'evolution:transform', name: 'Evolution · Transformation', default: 'file:fx/evolution.wav' },
  { id: 'evolution:complete', name: 'Evolution · Congratulations', default: 'file:fx/evolution-complete.wav' },
];
const allowsSilence = scene => scene.startsWith('chapter:') || scene.startsWith('evolution:');
export class MusicSettings {
  constructor(db, collection, directory = musicRoot) {
    Object.assign(this, { db, collection, directory });
    db.exec('CREATE TABLE IF NOT EXISTS scene_music (scene TEXT PRIMARY KEY, track TEXT NOT NULL)');
  }
  saved(scene) { return this.db.prepare('SELECT track FROM scene_music WHERE scene=?').get(scene)?.track; }
  track(scene, tracks = musicCatalog(this.directory)) {
    const saved = this.saved(scene);
    const available = saved === 'none' && allowsSilence(scene) || tracks.some(t => t.id === saved);
    return available ? saved : scenes.find(s => s.id === scene)?.default ?? 'dpp-rival';
  }
  url(track) { return musicCatalog(this.directory).find(t => t.id === track)?.url || '/portal/assets/battle/dpp-rival.mp3'; }
  random() { return MUSIC_TRACKS[randomInt(MUSIC_TRACKS.length)].id; }
  evolution() {
    const tracks = musicCatalog(this.directory);
    return Object.fromEntries(['transform', 'complete'].map(phase => {
      const id = this.track(`evolution:${phase}`, tracks), song = tracks.find(t => t.id === id);
      return [phase, song ? { id, url: song.url } : null];
    }));
  }
  overview(actor) {
    if (this.collection.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
    const tracks = musicCatalog(this.directory);
    return { tracks, scenes: scenes.map(scene => {
      const saved = this.saved(scene.id), track = this.track(scene.id, tracks);
      return { id: scene.id, name: scene.name, track, missingTrack: saved && saved !== track ? saved.replace(/^file:/, '') : null };
    }) };
  }
  update(actor, body) {
    const catalog = this.overview(actor);
    if (!body || Object.keys(body).some(key => !['scene','track','expectedAccount'].includes(key)) || !scenes.some(s => s.id === body.scene) ||
      !catalog.tracks.some(t => t.id === body.track) && !(body.track === 'none' && allowsSilence(body.scene))) throw new PortalError(400, 'music-request');
    this.db.prepare('INSERT INTO scene_music VALUES (?,?) ON CONFLICT(scene) DO UPDATE SET track=excluded.track').run(body.scene, body.track);
    return this.overview(actor);
  }
}
