import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const journeyScript = readFileSync(new URL('../public/portal/journey.js', import.meta.url), 'utf8');
const sceneScript = readFileSync(new URL('../public/portal/battle-scene.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const audios = [], document = { hidden: false }, navigator = { onLine: true };
  class Audio {
    constructor() { this.paused = true; this.currentTime = 0; this.plays = []; audios.push(this); }
    set src(value) { this.url = value; this.currentTime = 0; this.paused = true; }
    get src() { return this.url; }
    addEventListener() {}
    pause() { this.paused = true; }
    load() { this.currentTime = 0; this.paused = true; }
    play() {
      this.paused = false; this.plays.push({ src: this.src, time: this.currentTime });
      const result = this.nextPlay || Promise.resolve(); this.nextPlay = null; return result;
    }
  }
  const sandbox = { Audio, document, navigator, localStorage: { setItem() {} } };
  runInNewContext(journeyScript, sandbox); runInNewContext(sceneScript, sandbox);
  const journey = Object.assign(Object.create(sandbox.TrainerJourney.prototype), {
    active: true, musicWanted: true, data: { battle: { id: 'first', status: 'active' } },
    root: { querySelector() { return null; } }, unlockAudio() {},
    sounds: { suspend() {}, cry: async () => {} },
  });
  return { journey, audios, document, navigator, Scene: sandbox.TrainerBattleScene };
}

test('a confirmed win keeps the battle theme until the final faint finishes, then switches once', async () => {
  const { journey: j, audios, Scene } = fixture();
  j.playMusic(true); await tick();
  const audio = audios[0]; audio.currentTime = 25;
  j.data.battle.status = 'won'; j.playing = true; j.syncMusic();
  assert.match(audio.src, /dpp-rival\.mp3$/);
  const sequence = [];
  const scene = Object.assign(Object.create(Scene.prototype), {
    journey: j, abort: new AbortController(), check() {},
    announce(text, event) { sequence.push([event.kind, audio.src]); },
    figure() { return {}; }, health: async () => {}, animate: async () => {}, wait: async () => {}, holdText: async () => {},
  });
  await scene.step({ kind: 'faint', side: 'enemy', pokemon: { hp: 0 } });
  await scene.step({ kind: 'win', text: 'You won!' }); await tick();
  assert.match(sequence[0][1], /dpp-rival\.mp3$/);
  assert.match(sequence[1][1], /dpp-victory-trainer\.mp3$/);
  assert.equal(audios.length, 1, 'Reuse the gesture-unlocked media element on phones');
  assert.equal(audio.plays.length, 2); assert.equal(audio.plays[1].time, 0);
  assert.equal(audio.loop, true); assert.equal(audio.volume, .3);
  audio.currentTime = 8;
  j.playVictoryMusic(); j.playMusic(true); j.syncMusic(); await tick();
  assert.equal(audio.plays.length, 2, 'Continue and rerenders must not restart the fanfare');
  assert.equal(audio.currentTime, 8);
});

test('victory respects mute, visibility, offline and navigation, then stops when rewards close', async () => {
  const { journey: j, audios, document, navigator } = fixture();
  j.playing = true; j.data.battle.status = 'won'; j.playVictoryMusic(); await tick();
  const audio = audios[0]; audio.currentTime = 6;
  j.toggleMusic(); assert.equal(audio.paused, true);
  j.syncMusic(); assert.equal(audio.paused, true);
  j.toggleMusic(); await tick(); assert.equal(audio.paused, false); assert.equal(audio.currentTime, 6);
  for (const [object, property, stopped, resumed] of [[document, 'hidden', true, false], [navigator, 'onLine', false, true], [j, 'offline', true, false], [j, 'active', false, true]]) {
    object[property] = stopped; j.syncMusic(); assert.equal(audio.paused, true);
    object[property] = resumed; j.syncMusic(); await tick(); assert.equal(audio.paused, false);
    assert.equal(audio.currentTime, 6);
  }
  j.playing = false; j.syncMusic(); assert.equal(audio.paused, true);
});

test('muted wins stay silent and losses/forfeits never select victory music', async () => {
  const { journey: j, audios } = fixture();
  j.musicWanted = false; j.playing = true; j.data.battle.status = 'won';
  j.playVictoryMusic(); assert.equal(audios.length, 0);
  j.toggleMusic(); await tick(); assert.match(audios[0].src, /dpp-victory-trainer\.mp3$/);
  j.data.battle = { id: 'lost', status: 'lost' }; j.playVictoryMusic(); j.syncMusic(); await tick();
  assert.match(audios[0].src, /dpp-rival\.mp3$/);
  j.playing = false; j.syncMusic(); assert.equal(audios[0].paused, true);
});

test('a new attempt restarts the battle theme even after a previous victory', async () => {
  const { journey: j, audios } = fixture();
  j.playing = true; j.data.battle.status = 'won'; j.playVictoryMusic(); await tick();
  const audio = audios[0]; audio.currentTime = 12;
  j.starting = true; j.restartMusic(); await tick();
  assert.match(audio.src, /dpp-rival\.mp3$/); assert.equal(audio.currentTime, 0);
  assert.equal(audios.length, 1);
  audio.currentTime = 20; j.restartMusic(); await tick(); assert.equal(audio.currentTime, 0);
});

test('a cancelled old play request cannot block the victory track or its pending request', async () => {
  const { journey: j, audios } = fixture();
  j.playMusic(); await tick(); const audio = audios[0]; audio.pause();
  let rejectOld, finishVictory;
  audio.nextPlay = new Promise((resolve, reject) => { rejectOld = reject; }); j.playMusic();
  j.playing = true; j.data.battle.status = 'won';
  audio.nextPlay = new Promise(resolve => { finishVictory = resolve; }); j.playVictoryMusic();
  const pending = j.musicPending;
  rejectOld(new Error('Old source changed')); await tick();
  assert.equal(j.musicBlocked, false); assert.equal(j.musicPending, pending);
  finishVictory(); await tick(); assert.equal(j.musicPending, null); assert.equal(audio.paused, false);
});

test('autoplay rejection is recoverable by Continue and never rejects scene playback', async () => {
  const { journey: j, audios } = fixture();
  j.playMusic(); await tick(); const audio = audios[0];
  j.playing = true; j.data.battle.status = 'won';
  audio.nextPlay = Promise.reject(new Error('NotAllowedError'));
  j.playVictoryMusic(); audio.paused = true; await tick();
  assert.equal(j.musicBlocked, true); const plays = audio.plays.length;
  j.syncMusic(); assert.equal(audio.plays.length, plays);
  j.playMusic(true); await tick();
  assert.equal(j.musicBlocked, false); assert.equal(audio.paused, false);
  assert.match(audio.src, /dpp-victory-trainer\.mp3$/);
});

test('custom mission music uses its catalog URL and switches to the victory song after a win', async () => {
  const { journey: j, audios } = fixture();
  j.data.battle.music = 'file:fx/Night #1.mp3';
  j.data.battle.musicUrl = '/portal/assets/battle/fx/Night%20%231.mp3';
  j.playMusic(true); await tick();
  assert.equal(audios[0].src, j.data.battle.musicUrl);
  j.data.battle.status = 'won'; j.playing = true; j.playVictoryMusic(); await tick();
  assert.equal(audios[0].src, '/portal/assets/battle/dpp-victory-trainer.mp3');
});
