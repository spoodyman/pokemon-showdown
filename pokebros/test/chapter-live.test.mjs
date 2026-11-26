import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const settle = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const timers = new Map(), events = new Map();
  let nextTimer = 0, calls = 0, reveals = 0;
  const target = name => ({
    addEventListener(type, listener) { events.set(`${name}:${type}`, listener); },
    removeEventListener(type) { events.delete(`${name}:${type}`); },
  });
  class EventSource {
    listeners = new Map();
    addEventListener(type, listener) { this.listeners.set(type, listener); }
    emit(type, data) { this.listeners.get(type)?.({ data: JSON.stringify(data) }); }
    close() { this.closed = true; }
  }
  const context = { document: { hidden: false, ...target('document') }, window: target('window'), EventSource,
    performance: { now: () => 100 },
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  runInNewContext(readFileSync(new URL('../public/portal/chapters.js', import.meta.url), 'utf8'), context);
  const bro = { id: 'berethor430', name: 'Berethor430', pokemon: null };
  const initial = { cast: [bro], remainingStarters: 12, version: 0 };
  let response = () => initial;
  const manager = Object.assign(Object.create(context.ChapterManager.prototype), {
    data: { ...initial },
    story: { chapter: 1, index: 0, scenes: [
      { kind: 'starter', character: bro }, { kind: 'trainer-reveal', character: bro },
    ] },
    async api(route) { assert.equal(route, 'chapters/cast'); calls++; return response(); },
    nextScene() { reveals++; this.story.scene = this.story.scenes[++this.story.index]; },
    waitingLabel() {}, render() {},
    stopStory() { this.disconnectCeremony(); this.story = null; },
  });
  manager.story.scene = manager.story.scenes[0];
  const claimed = { cast: [{ ...bro, pokemon: { id: 'saved-cyndaquil', species: 'cyndaquil', name: 'Cyndaquil' } }], remainingStarters: 11, version: 0 };
  return { manager, context, timers, events, initial, claimed,
    respond: fn => { response = fn; }, calls: () => calls, reveals: () => reveals,
    async poll() {
      assert.equal(timers.size, 1, 'Exactly one scheduled check');
      const timer = [...timers.values()][0];
      assert.equal(timer.delay, 1000);
      timer.callback(); await settle();
    },
  };
}

test('a silent open stream cannot strand the chapter after a phone claims its starter', async () => {
  const f = fixture();
  f.manager.connectCeremony();
  f.manager.feed.emit('open'); // No cast events or errors ever arrive through this tunnel.
  await settle();
  assert.equal(f.calls(), 1, 'Opening the stream does not overlap the initial check');
  await f.poll();
  assert.equal(f.reveals(), 0);
  f.respond(() => f.claimed);
  await f.poll();
  assert.equal(f.reveals(), 1);
  assert.equal(f.manager.story.scene.pokemon.id, 'saved-cyndaquil');
  await f.poll();
  assert.equal(f.reveals(), 1, 'Repeated snapshots do not replay the reveal');
  assert.equal(f.manager.story.disconnected, false);
});

test('polling recovers after an offline failure even when no stream error fires', async () => {
  const f = fixture();
  f.respond(() => { throw { network: true }; });
  f.manager.connectCeremony(); await settle();
  assert.equal(f.manager.story.disconnected, true);
  f.respond(() => f.claimed);
  await f.poll();
  assert.equal(f.manager.story.disconnected, false);
  assert.equal(f.reveals(), 1);
});

test('a slower poll cannot overwrite a newer streamed choice', async () => {
  const f = fixture();
  let resolve;
  f.respond(() => new Promise(r => { resolve = r; }));
  f.manager.connectCeremony();
  f.manager.feed.emit('cast', f.claimed);
  assert.equal(f.reveals(), 1);
  resolve(f.initial); await settle();
  assert.equal(f.manager.data.cast[0].pokemon.id, 'saved-cyndaquil');
  assert.equal(f.reveals(), 1);
  assert.equal(f.timers.size, 1);
});

test('reconnecting or returning to the chapter checks immediately without duplicate polls', async () => {
  const f = fixture();
  f.manager.connectCeremony(); await settle();
  let resolve;
  f.respond(() => new Promise(r => { resolve = r; }));
  f.events.get('window:online')();
  f.events.get('document:visibilitychange')();
  f.manager.feed.emit('open'); f.manager.feed.onerror();
  assert.equal(f.calls(), 2, 'Only one request may be in flight');
  resolve(f.claimed); await settle();
  assert.equal(f.reveals(), 1);
  assert.equal(f.timers.size, 1);
});

test('closing or finishing the story ignores late responses and stops all live checks', async () => {
  for (const finished of [false, true]) {
    const f = fixture();
    let resolve;
    f.respond(() => new Promise(r => { resolve = r; }));
    f.manager.connectCeremony();
    const feed = f.manager.feed;
    if (finished) { f.manager.story.complete = true; f.manager.disconnectCeremony(); }
    else f.manager.stopStory();
    resolve(f.claimed); await settle();
    feed.emit('cast', f.claimed); feed.onerror();
    assert.equal(f.reveals(), 0);
    assert.equal(feed.closed, true);
    assert.equal(f.timers.size, 0);
    assert.equal(f.events.size, 0);
  }
});

test('polling respects revoked admin access and adventure resets', async () => {
  for (const reset of [false, true]) {
    const f = fixture();
    f.respond(() => { if (reset) return { ...f.claimed, version: 1 }; throw { code: 'forbidden' }; });
    f.manager.connectCeremony(); await settle();
    assert.equal(f.manager.story, null);
    assert.equal(f.reveals(), 0);
    assert.equal(f.timers.size, 0);
    assert.equal(f.events.size, 0);
    assert.match(f.manager.message, reset ? /adventure was reset/ : /admin session ended/);
  }
});
