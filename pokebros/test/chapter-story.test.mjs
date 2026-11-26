import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chapterLessons } from '../src/chapter-lessons.mjs';

function fixture() {
  const document = { hidden: false };
  const context = { document, clearTimeout() {}, cancelAnimationFrame() {} };
  for (const file of ['pokemon-summary', 'chapter-lessons', 'chapters']) runInNewContext(readFileSync(new URL(`../public/portal/${file}.js`, import.meta.url), 'utf8'), context);
  const manager = Object.assign(Object.create(context.ChapterManager.prototype), {
    data: { professor: { id: 'professor', name: 'Professor' }, rival: { id: 'rival', name: 'Blue' }, nurse: { id: 'nurse', name: 'Joy' }, shopkeeper: { id: 'shopkeeper', name: 'Mart' },
      progress: [0, 1, 2, 3, 4].map(chapter => ({ chapter, completed: false, unlocked: true })), version: 0,
      cast: [{ id: 'ash', name: 'Ash' }, { id: 'misty', name: 'Misty' }], lessons: chapterLessons(), remainingStarters: 10 },
  });
  return { manager, document, context };
}

test('story dialogue lasts 10 seconds; the prologue and scanner wait never auto-advance', () => {
  const { manager } = fixture();
  assert.equal(manager.scenes(0).length, 0);
  for (const chapter of [1, 2, 3, 4]) {
    const scenes = manager.scenes(chapter);
    for (const scene of scenes) assert.equal(scene.duration, ['choose', 'starter'].includes(scene.kind) ? undefined : 10000);
  }
  const lessons = manager.scenes(1).filter(scene => scene.kind === 'lesson');
  assert.equal(lessons.map(scene => scene.topic).join(','), 'party,nature,ability,moves,types,items,pokeballs');
  assert.equal(manager.scenes(1).filter(scene => scene.kind === 'starter').map(scene => scene.character.id).sort().join(','), 'ash,misty');
});

test('starter reveals draw eleven distinct Dutch lines per phase and keep the trainer as speaker', () => {
  const { manager, context } = fixture();
  manager.data.cast = Array.from({ length: 22 }, (_, index) => ({ id: `bro${index}`, name: `Bro ${index}`,
    artwork: { avatar: { url: `/avatars/bro${index}.png` } } }));
  const scenes = manager.scenes(1), reveals = scenes.filter(scene => scene.kind === 'trainer-reveal');
  for (const field of ['text', 'reaction']) {
    assert.equal(new Set(reveals.map(scene => scene[field])).size, 11);
    for (const group of [reveals.slice(0, 11), reveals.slice(11)]) assert.equal(new Set(group.map(scene => scene[field])).size, 11);
  }
  // Rendering the opened ball again must retain the assigned line, rather than
  // rerolling it on resize, live updates or a reduced-motion preference change.
  context.Math = { random: () => assert.fail('Dialogue must be drawn only once per playback') };
  manager.escape = String; manager.icon = () => '';
  for (const scene of reveals) {
    assert.equal(scene.speaker, scene.character);
    assert.match(manager.portrait(scene.speaker), new RegExp(scene.character.artwork.avatar.url));
    assert.doesNotMatch(scene.text, /\{pokemon\}|Cyndaquil|kiest voor jou|daar gaat je/);
    scene.pokemon = { name: 'Cyndaquil' };
    const reaction = manager.openedText(scene);
    assert.ok(reaction.includes('Cyndaquil')); assert.ok(!reaction.includes('{pokemon}'));
    assert.equal(manager.openedText(scene), reaction);
    const call = scenes.find(entry => entry.kind === 'starter' && entry.character.id === scene.character.id);
    assert.equal(call.speaker, manager.data.professor, 'The professor still calls the trainer up to scan');
  }
  assert.equal(manager.openedText({ kind: 'reveal', pokemon: { name: 'Charmander' } }), manager.revealText('Charmander'), 'The rival keeps their own dialogue');
});

test('ending a chapter replaces only dialogue with two actions and keeps music running', async () => {
  const { manager, document } = fixture();
  let paused = 0, plays = 0, disconnected = 0, focused = 0;
  const dialogue = { classList: { add() {}, remove() {} }, querySelector() { return { focus() { focused++; } }; } };
  const root = { querySelector(selector) { return selector === '.story-dialogue' ? dialogue : dialogue.querySelector(); },
    set innerHTML(_) { assert.fail('The final stage must not be replaced'); } };
  Object.assign(manager, { story: { chapter: 1, version: 0, root }, active: true, musicWanted: true, musicTrack: 'dpp-trainer',
    async api() { return { progress: manager.data.progress }; }, render() {},
    music: { pause() { paused++; }, play() { plays++; return Promise.resolve(); } },
    disconnectCeremony() { disconnected++; }, updateMusicButton() {}, icon: () => '' });
  await manager.finish();
  assert.equal(paused, 0); assert.equal(disconnected, 1); assert.equal(focused, 1);
  assert.equal((dialogue.innerHTML.match(/<button/g) || []).length, 2);
  assert.match(dialogue.innerHTML, /data-story-play="2"/);
  assert.doesNotMatch(dialogue.innerHTML, /Opnieuw afspelen/);
  manager.playMusic(); await Promise.resolve(); assert.equal(plays, 1, 'Completed chapters can resume music');
  document.hidden = true; manager.playMusic(); assert.equal(paused, 1);
  document.hidden = false; manager.musicWanted = false; manager.playMusic(); assert.equal(paused, 2);
  manager.story.chapter = 4; await manager.finish();
  assert.match(dialogue.innerHTML, /disabled title="Er is nog geen volgend hoofdstuk/);
  assert.doesNotMatch(dialogue.innerHTML, /data-story-play="3"/);
});

test('locked chapter cards omit story details and early direct starts do nothing', async () => {
  const { manager } = fixture();
  manager.data.progress = [0, 1, 2].map(chapter => ({ chapter, unlocked: chapter === 0, completed: false }));
  Object.assign(manager, { root: {}, active: true, escape: String, icon: () => '', bindImages() {},
    portrait: () => { assert.fail('Locked artwork must not render'); }, api: () => assert.fail('A locked start must not load or play') });
  manager.render();
  assert.match(manager.root.innerHTML, /Chapter 1, locked/);
  assert.match(manager.root.innerHTML, /Chapter 2, locked/);
  assert.doesNotMatch(manager.root.innerHTML, /Onze eerste partners|Een rivaal verschijnt|Professor|Blue|Still choosing|data-chapter="[12]"/);
  await manager.start(1); await manager.start(2); manager.play(2);
  manager.data.progress[1].unlocked = true; manager.portrait = () => '';
  manager.render();
  assert.match(manager.root.innerHTML, /Onze eerste partners/);
  assert.doesNotMatch(manager.root.innerHTML, /Een rivaal verschijnt|Blue|data-chapter="2"/);
});

test('completion save failure stays locked and can retry without stopping music or replaying', async () => {
  const { manager } = fixture();
  manager.data.progress[2].unlocked = false;
  let calls = 0;
  const dialogue = { classList: { add() {}, remove() {} } }, root = { querySelector(selector) {
    return selector === '.story-dialogue' ? dialogue : { focus() {} };
  } };
  Object.assign(manager, { story: { chapter: 1, version: 0, root }, render() {}, icon: () => '', disconnectCeremony() {},
    async api(route, method, body) {
      assert.equal(route, 'chapters/complete'); assert.equal(method, 'POST'); assert.equal(body.chapter, 1); assert.equal(body.version, 0);
      if (++calls === 1) throw new Error('Offline');
      return { progress: manager.data.progress.map(entry => ({ ...entry, unlocked: true, completed: entry.chapter < 2 })) };
    } });
  await manager.finish();
  assert.equal(manager.unlocked(2), false); assert.equal(manager.story.complete, true);
  assert.match(dialogue.innerHTML, /data-story-save/); assert.doesNotMatch(dialogue.innerHTML, /data-story-play/);
  assert.equal((dialogue.innerHTML.match(/<button/g) || []).length, 2);
  await manager.saveCompletion();
  assert.equal(manager.unlocked(2), true); assert.match(dialogue.innerHTML, /data-story-play="2"/);
  assert.doesNotMatch(dialogue.innerHTML, /data-story-save/); assert.equal(calls, 2);
});

test('shared party and move components keep English defaults and allow Dutch read-only story examples', () => {
  const { manager, context } = fixture(), pokemon = manager.data.lessons.pokemon;
  const helpers = { escape: value => String(value), icon: () => '', partyArt: () => '' };
  const card = context.PokemonSummary.card(pokemon, 0, helpers);
  assert.match(card, /<button/); assert.match(card, /Healthy/); assert.match(card, /No item/);
  const sample = context.PokemonSummary.card(pokemon, 0, { ...helpers, readOnly: true, text: s => ({ Healthy: 'Gezond', 'No item': 'Geen voorwerp' })[s] || s });
  assert.match(sample, /<article/); assert.match(sample, /Gezond/); assert.doesNotMatch(sample, /data-pokemon|aria-haspopup|<button/);
  const move = context.PokemonSummary.movePills(pokemon.moves[0], helpers);
  assert.match(move, /Physical/); assert.match(move, /Power/); assert.match(move, /Accuracy/);
});

function dialogueInput(overrides = {}) {
  return { type: 'click', detail: 1, target: { closest: selector => selector === '.story-dialogue' ? {} : null },
    preventDefault() { this.prevented = true; }, ...overrides };
}

test('manual dialogue advance replaces the old timer with a full countdown and still auto-advances', () => {
  const { manager, context } = fixture();
  let now = 1000, nextId = 0, finished = 0;
  const timers = new Map();
  Object.assign(context, { performance: { now: () => now },
    setTimeout(callback, delay) { const id = ++nextId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); } });
  manager.paintScene = () => {};
  manager.finish = () => { finished++; manager.story.complete = true; };
  const duration = 10000;
  manager.story = { chapter: 1, index: -1, scenes: Array.from({ length: 3 }, () => ({ kind: 'professor', duration })) };
  manager.nextScene(now);
  const oldTimer = timers.get(manager.timer);
  now = 4000;
  assert.equal(manager.advanceDialogue(dialogueInput()), true);
  assert.equal(manager.story.index, 1);
  assert.equal(manager.story.deadline, now + duration);
  assert.equal(timers.size, 1);
  assert.equal(timers.get(manager.timer).delay, duration);
  oldTimer.callback();
  assert.equal(manager.story.index, 1, 'A stale timer cannot skip another line');
  now = manager.story.deadline;
  timers.get(manager.timer).callback();
  assert.equal(manager.story.index, 2);
  assert.equal(manager.story.deadline, now + duration);
  assert.equal(manager.advanceDialogue(dialogueInput()), true);
  assert.equal(finished, 1, 'Skipping the last line uses normal chapter completion');
  assert.equal(manager.advanceDialogue(dialogueInput()), false);
  assert.equal(timers.size, 0);
});

test('manual advance cannot bypass QR scans, partner saves or unopened reveal animations', () => {
  const { manager, context } = fixture();
  context.performance = { now: () => 1234 };
  let advanced = 0;
  manager.nextScene = () => { advanced++; };
  for (const state of [
    { chapter: 0 }, { complete: true }, { pending: true, scene: { kind: 'starter' } },
    { pending: true, scene: { kind: 'rival' } },
    { scene: { kind: 'reveal' } }, { scene: { kind: 'trainer-reveal' } },
  ]) {
    manager.story = { chapter: 1, duration: 10000, scene: { kind: 'professor' }, ...state };
    assert.equal(manager.advanceDialogue(dialogueInput()), false);
    assert.equal(manager.advanceDialogue(dialogueInput({ type: 'keydown', key: 'Enter' })), false);
  }
  assert.equal(advanced, 0);
  manager.story = { chapter: 1, duration: 10000, scene: { kind: 'trainer-reveal', opened: true } };
  assert.equal(manager.advanceDialogue(dialogueInput()), true);
  assert.equal(advanced, 1);
});

test('keyboard advance handles Enter and Space once without hijacking other controls', () => {
  const { manager, context } = fixture();
  context.performance = { now: () => 1234 };
  let advanced = 0;
  manager.nextScene = () => { advanced++; };
  manager.story = { chapter: 1, duration: 10000, scene: { kind: 'professor' } };
  for (const key of ['Enter', ' ']) {
    const event = dialogueInput({ type: 'keydown', key });
    assert.equal(manager.advanceDialogue(event), true);
    assert.equal(event.prevented, true, 'Prevent scrolling and synthetic button clicks');
    const repeated = dialogueInput({ type: 'keydown', key, repeat: true });
    assert.equal(manager.advanceDialogue(repeated), false);
    assert.equal(repeated.prevented, true);
  }
  for (const event of [
    dialogueInput({ type: 'keydown', key: 'Escape' }),
    dialogueInput({ type: 'keydown', key: 'Enter', ctrlKey: true }),
    dialogueInput({ type: 'keydown', key: 'Enter', isComposing: true }),
    dialogueInput({ target: { closest: () => null } }),
    dialogueInput({ target: { closest: () => ({ hasAttribute: () => false }) } }),
    dialogueInput({ type: 'keydown', key: 'Enter', target: { closest: () => ({ hasAttribute: () => false }) } }),
  ]) {
    assert.equal(manager.advanceDialogue(event), false);
    assert.equal(event.prevented, undefined);
  }
  assert.equal(advanced, 2);
});
