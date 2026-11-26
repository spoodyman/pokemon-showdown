import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { musicCatalog, musicFile, musicRoot, MUSIC_TRACKS } from '../src/music-catalog.mjs';
import { MusicSettings } from '../src/music.mjs';
import { appRoot } from '../src/paths.mjs';

test('music discovers only audio files in both folders, with stable IDs and encoded URLs', t => {
  const root = mkdtempSync(join(tmpdir(), 'pokebros-music-'));
  t.after(() => { assert.equal(dirname(root), resolve(tmpdir())); rmSync(root, { recursive: true, force: true }); });
  mkdirSync(join(root, 'fx')); mkdirSync(join(root, 'nested')); mkdirSync(join(root, 'fx', 'nested'));
  for (const file of ['dpp-rival.mp3', 'Chapter 1.mp3', "fx/Night #2 & 'friends' 100%.MP3", 'fx/Chapter 1.mp3',
    'fx/theme.ogg', 'theme.wav', 'theme.m4a', 'theme.aac', 'theme.flac', 'fx/ball.png', '.hidden.mp3', 'nested/ignored.mp3', 'fx/nested/ignored.mp3']) writeFileSync(join(root, file), 'test audio');
  const tracks = musicCatalog(root);
  assert.equal(tracks.length, 9);
  assert.equal(tracks.find(t => t.id === 'dpp-rival').name, MUSIC_TRACKS[0].name);
  assert.equal(new Set(tracks.map(t => t.id)).size, 9);
  const special = tracks.find(t => t.id.includes('Night'));
  assert.equal(special.url, "/portal/assets/battle/fx/Night%20%232%20%26%20'friends'%20100%25.MP3");
  assert.equal(musicFile(decodeURIComponent(special.url), root).type, 'audio/mpeg');
  assert.equal(musicFile('/portal/assets/battle/theme.m4a', root).type, 'audio/mp4');
  for (const path of ['/portal/assets/battle/../private.mp3', '/portal/assets/battle/fx/../../private.mp3', '/portal/assets/battle/fx\\private.mp3', '/portal/assets/battle/fx/ball.png', '/portal/assets/battle/.hidden.mp3']) assert.equal(musicFile(path, root), null);
  writeFileSync(join(root, 'fx', 'New song.mp3'), 'new');
  assert.equal(musicCatalog(root).length, 10, 'New files appear without restarting');
  rmSync(join(root, 'Chapter 1.mp3'));
  assert.ok(!musicCatalog(root).some(t => t.id === 'file:Chapter 1.mp3'));
});

test('custom music saves, persists, validates the current catalog and falls back if a file disappears', t => {
  const root = mkdtempSync(join(tmpdir(), 'pokebros-music-settings-')), filename = join(root, 'settings.db');
  mkdirSync(join(root, 'fx'));
  for (const track of MUSIC_TRACKS) writeFileSync(join(root, `${track.id}.mp3`), 'audio');
  writeFileSync(join(root, 'fx', 'Professor theme.mp3'), 'audio');
  let db = new DatabaseSync(filename);
  t.after(() => { db.close(); assert.equal(dirname(root), resolve(tmpdir())); rmSync(root, { recursive: true, force: true }); });
  const collection = { requireOwner: actor => ({ role: actor === 'admin' ? 'admin' : 'trainer' }) };
  let music = new MusicSettings(db, collection, root);
  const track = 'file:fx/Professor theme.mp3';
  assert.equal(music.track('chapter:0'), 'dpp-trainer');
  for (const scene of ['chapter:0', 'chapter:1', 'chapter:2', 'chapter:3', 'chapter:4', 'mission:rival-1']) music.update('admin', { scene, track });
  assert.equal(music.url(track), '/portal/assets/battle/fx/Professor%20theme.mp3');
  assert.throws(() => music.update('bro', { scene: 'chapter:1', track }), { code: 'forbidden' });
  for (const invalid of ['file:fx/missing.mp3', 'file:fx/../Professor theme.mp3', 'https://example.com/song.mp3']) assert.throws(() => music.update('admin', { scene: 'chapter:1', track: invalid }), { code: 'music-request' });
  db.close(); db = new DatabaseSync(filename); music = new MusicSettings(db, collection, root);
  assert.equal(music.track('chapter:1'), track);
  assert.equal(music.track('chapter:0'), track);
  rmSync(join(root, 'fx', 'Professor theme.mp3'));
  assert.equal(music.track('chapter:1'), 'none'); assert.equal(music.track('mission:rival-1'), 'dpp-rival');
  assert.equal(music.overview('admin').scenes.find(scene => scene.id === 'chapter:1').missingTrack, 'fx/Professor theme.mp3');
  writeFileSync(join(root, 'fx', 'Professor theme.mp3'), 'restored');
  assert.equal(music.track('chapter:1'), track, 'A restored file recovers its saved selection');
});

test('added music is immediately selectable and served with byte ranges without hot reload', async t => {
  const root = mkdtempSync(join(tmpdir(), 'pokebros-music-http-'));
  let app;
  t.after(async () => {
    if (app) {
      app.server.closeAllConnections();
      await new Promise(r => app.server.close(r));
      app.accounts.close();
    }
    assert.equal(dirname(root), resolve(tmpdir())); rmSync(root, { recursive: true, force: true });
  });
  // The running app watches its public folder. Even a temporary test MP3 there
  // would force every player's browser to reload when it is added or removed.
  for (const name of ['package.json', 'server.mjs', 'src', 'data', 'vendor']) cpSync(join(appRoot, name), join(root, name), { recursive: true });
  const fixtureMusicRoot = join(root, 'public/portal/assets/battle');
  mkdirSync(join(fixtureMusicRoot, 'fx'), { recursive: true });
  const bytes = readFileSync(join(musicRoot, 'dpp-rival.mp3')).subarray(0, 1024);
  writeFileSync(join(fixtureMusicRoot, 'dpp-rival.mp3'), bytes);
  const { createApp } = await import(pathToFileURL(join(root, 'server.mjs')).href);
  app = createApp({ database: join(root, 'accounts.db') });
  const name = `QA ${randomUUID()} # & %.MP3`, filename = join(fixtureMusicRoot, 'fx', name);
  await app.accounts.provisionAdmin('MusicAdmin', 'test-only-password-123');
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const login = await fetch(base + '/api/trainer-portal/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1' }, body: JSON.stringify({ gamertag: 'MusicAdmin', password: 'test-only-password-123' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  writeFileSync(filename, bytes, { flag: 'wx' });
  const overview = await (await fetch(base + '/api/trainer-portal/music', { headers: { cookie } })).json();
  const track = overview.tracks.find(t => t.id === `file:fx/${name}`); assert.ok(track);
  assert.equal(overview.tracks.length, 2, 'Only the isolated fixture songs are visible');
  assert.ok(!musicCatalog().some(t => t.id === track.id), 'Test songs never enter the running app catalog');
  const saved = await fetch(base + '/api/trainer-portal/music', { method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json', 'X-Portal-Request': '1' }, body: JSON.stringify({ scene: 'chapter:1', track: track.id, expectedAccount: 'musicadmin' }) });
  assert.equal(saved.status, 200);
  const chapter = await (await fetch(base + '/api/trainer-portal/chapters', { headers: { cookie } })).json();
  assert.equal(chapter.musicUrls[1], track.url);
  const head = await fetch(base + track.url, { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-type'), 'audio/mpeg'); assert.equal(head.headers.get('content-length'), '1024');
  const partial = await fetch(base + track.url, { headers: { Range: 'bytes=100-199' } });
  assert.equal(partial.status, 206); assert.equal(partial.headers.get('content-range'), 'bytes 100-199/1024');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(100, 200));
  const suffix = await fetch(base + track.url, { headers: { Range: 'bytes=-10' } });
  assert.deepEqual(Buffer.from(await suffix.arrayBuffer()), bytes.subarray(-10));
  assert.equal((await fetch(base + track.url, { headers: { Range: 'bytes=2000-' } })).status, 416);
  rmSync(filename); assert.equal((await fetch(base + track.url)).status, 404);
  const after = await (await fetch(base + '/api/trainer-portal/music', { headers: { cookie } })).json();
  const scene = after.scenes.find(scene => scene.id === 'chapter:1');
  assert.equal(scene.track, 'none'); assert.equal(scene.missingTrack, `fx/${name}`);
});
