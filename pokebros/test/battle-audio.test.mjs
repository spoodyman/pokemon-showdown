import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../public/portal/battle-audio.js', import.meta.url), 'utf8');
function fixture(t, fetcher) {
  const nodes = [], requests = [];
  let enabled = true;
  const param = () => ({ value: 0, setValueAtTime(value) { this.value = value; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param() });
  const source = () => {
    const result = { ...node(), start(at) { this.started = at; }, stop(at) { this.stopped = at ?? 0; if (at === undefined) this.onended?.(); } };
    nodes.push(result); return result;
  };
  class Context {
    state = 'suspended'; currentTime = 12; sampleRate = 100; destination = {};
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
    createBufferSource = source;
    createOscillator = source;
    createGain = node;
    createBiquadFilter = node;
    createBuffer() { return { getChannelData: () => new Float32Array(100) }; }
    async decodeAudioData() { return { duration: .7 }; }
  }
  const sandbox = { window: { AudioContext: Context }, setTimeout, clearTimeout, AbortSignal,
    fetch: async (...args) => { requests.push(args[0]); return fetcher ? fetcher(...args) : { ok: true, arrayBuffer: async () => new ArrayBuffer(2) }; } };
  runInNewContext(script, sandbox);
  const audio = new sandbox.TrainerBattleAudio(() => enabled);
  audio.manifest = { bulbasaur: 'bulbasaur.mp3', shayminsky: 'shaymin-sky.mp3' };
  t.after(() => audio.dispose());
  return { audio, nodes, requests, enable: value => { enabled = value; } };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('every supported species/form has a valid local Showdown cry with shared form mappings', () => {
  const catalog = JSON.parse(readFileSync(new URL('../data/pokemon-gen4.json', import.meta.url)));
  const manifest = JSON.parse(readFileSync(new URL('../public/portal/assets/pokemon-cries.json', import.meta.url)));
  assert.deepEqual(Object.keys(manifest).sort(), catalog.map(mon => mon.id).sort());
  assert.equal(new Set(Object.values(manifest)).size, 494);
  assert.equal(manifest.shayminsky, 'shaymin-sky.mp3');
  assert.equal(manifest.giratinaorigin, manifest.giratina);
  assert.equal(manifest.rotomwash, manifest.rotom);
  for (const file of new Set(Object.values(manifest))) {
    assert.match(file, /^[a-z0-9-]+\.mp3$/);
    const bytes = readFileSync(new URL('../public/portal/assets/pokemon-cries/' + file, import.meta.url));
    assert.ok(bytes.length > 100 && (bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224), file);
  }
});

test('cries preload once, repeat from zero, and cancel with their scene', async t => {
  const { audio, nodes, requests } = fixture(t);
  audio.unlock();
  audio.prepare([{ species: 'bulbasaur' }, { species: 'bulbasaur' }]);
  await tick(); assert.equal(requests.length, 1);
  const abort = new AbortController();
  const first = audio.cry({ species: 'bulbasaur' }, abort.signal);
  await tick(); assert.equal(nodes.length, 1); assert.equal(nodes[0].started, 0);
  abort.abort(); await first;
  assert.equal(nodes[0].stopped, 0); assert.equal(audio.voices.size, 0);
  const repeat = audio.cry({ species: 'bulbasaur' });
  await tick(); assert.equal(nodes.length, 2); assert.equal(nodes[1].started, 0);
  nodes[1].onended(); await repeat; assert.equal(requests.length, 1);
});

test('cancelling while a cry loads prevents late playback and missing files are harmless', async t => {
  let release;
  const { audio, nodes } = fixture(t, () => new Promise(resolve => { release = resolve; }));
  audio.unlock();
  const pending = audio.cry({ species: 'bulbasaur' });
  audio.stop(); release({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) });
  await pending; assert.equal(nodes.length, 0);
  const missing = audio.cry({ species: 'shayminsky' });
  release({ ok: false }); await missing; assert.equal(nodes.length, 0);
  await audio.cry({ species: '../invalid' }); assert.equal(nodes.length, 0);
});

test('muting, suspension and disposal stop scheduled effects and preserve silent playback', async t => {
  const { audio, nodes, enable, requests } = fixture(t);
  enable(false); audio.unlock(); await audio.cry({ species: 'bulbasaur' }); await audio.throwBall();
  assert.equal(requests.length, 0); assert.equal(nodes.length, 0);
  enable(true); audio.unlock();
  const item = audio.item('fullrestore');
  assert.equal(audio.voices.size, 4);
  enable(false); audio.suspend(); await item;
  assert.equal(audio.voices.size, 0); assert.equal(audio.context.state, 'suspended');
  assert.ok(nodes.every(node => node.stopped === 0));
  enable(true); audio.unlock(); const effect = audio.throwBall();
  audio.dispose(); await effect;
  assert.equal(audio.context.state, 'closed'); assert.equal(audio.voices.size, 0);
});

test('each medicine has a distinct cue and move categories/types choose different effects', async t => {
  const { audio } = fixture(t);
  let sounds = [];
  audio.sound = async spec => { sounds.push({ ...spec }); };
  const inventory = await import('../src/inventory.mjs');
  const signatures = new Set();
  for (const item of inventory.ITEMS.filter(item => item.heal || item.cures || item.revive)) {
    sounds = []; await audio.item(item.id);
    const signature = JSON.stringify(sounds); assert.ok(!signatures.has(signature), item.id); signatures.add(signature);
  }
  const moves = [
    { id: 'tackle', type: 'Normal', category: 'Physical' }, { id: 'scratch', type: 'Normal', category: 'Physical' },
    { id: 'growl', type: 'Normal', category: 'Status' }, { id: 'tailwhip', type: 'Normal', category: 'Status' },
    { id: 'ember', type: 'Fire', category: 'Special' }, { id: 'watergun', type: 'Water', category: 'Special' },
  ];
  const distinct = new Set();
  for (const move of moves) { sounds = []; await audio.move(move); distinct.add(JSON.stringify(sounds)); }
  assert.equal(distinct.size, moves.length);
});

test('resisted, normal and super-effective impacts differ, and stat cues rise or fall', async t => {
  const { audio, nodes, enable } = fixture(t);
  audio.unlock(); enable(false);
  await audio.impact('super'); await audio.statChange(true); assert.equal(nodes.length, 0);
  enable(true);
  let sounds = [];
  audio.sound = async spec => { sounds.push({ ...spec }); };
  const signatures = new Set();
  for (const effectiveness of ['resisted', 'normal', 'super']) {
    sounds = []; await audio.impact(effectiveness); signatures.add(JSON.stringify(sounds));
  }
  assert.equal(signatures.size, 3);
  for (const up of [true, false]) {
    sounds = []; await audio.statChange(up);
    assert.ok(sounds.length > 1);
    assert.ok(sounds.slice(1).every((sound, index) => up ? sound.frequency > sounds[index].frequency : sound.frequency < sounds[index].frequency));
  }
});
