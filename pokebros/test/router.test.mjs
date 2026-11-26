import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/portal/router.js', import.meta.url), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
function browser(onChange = () => {}) {
  const documentEvents = {}, windowEvents = {}, changes = [], scrolls = [];
  const location = new URL('https://pokebros.example/admin');
  const entries = [{ url: location.href, state: null }]; let index = 0, focusCount = 0;
  const heading = { setAttribute() {}, focus() { focusCount++; } };
  const context = {
    URL, Date, console, location, scrollX: 0, scrollY: 0,
    document: {
      addEventListener(name, callback) { documentEvents[name] = callback; },
      querySelector(selector) { return selector === '#page-content main' ? { querySelector: () => heading } : null; },
      getElementById() { return null; },
    },
    window: {
      addEventListener(name, callback) { windowEvents[name] = callback; },
      scrollTo({ left, top }) { context.scrollX = left;context.scrollY = top;scrolls.push(top); },
    },
    history: {
      get state() { return entries[index].state; },
      replaceState(state, _, href) { location.href = new URL(href, location).href;entries[index] = { state, url: location.href }; },
      pushState(state, _, href) { location.href = new URL(href, location).href;entries.splice(++index);entries.push({ state, url: location.href }); },
    },
  };
  runInNewContext(source, context);
  const router = new context.PokeRouter({ routes: ['/admin', '/admin/bros', '/admin/pokemon', '/party', '/box'], onChange: async url => { changes.push(url.pathname + url.search);await onChange(url); } });
  return {
    router, context, changes, entries, scrolls, get focusCount() { return focusCount; },
    async pop(offset) { index += offset;location.href = entries[index].url;windowEvents.popstate();await tick(); },
    click(href, overrides = {}) {
      const link = { href: new URL(href, location).href, target: '', hasAttribute: () => false, relList: { contains: () => false }, ...overrides.link };
      const event = { button: 0, target: { closest: () => link }, preventDefault() { this.defaultPrevented = true; }, ...overrides };
      documentEvents.click(event);return event;
    },
  };
}

test('internal navigation changes route and focuses its heading without replacing the document', async () => {
  const b = browser();
  assert.equal(b.click('/admin/bros').defaultPrevented, true);await tick();
  assert.deepEqual(b.changes, ['/admin/bros']);
  assert.equal(b.entries.length, 2);assert.equal(b.focusCount, 1);
  await b.router.navigate('/admin/bros');assert.equal(b.entries.length, 2);
});

test('modified, external, download and print links keep browser behavior', async () => {
  const b = browser();
  for (const [url, options] of [
    ['/party', { ctrlKey: true }], ['/party', { metaKey: true }], ['/party', { shiftKey: true }],
    ['/party', { altKey: true }], ['/party', { button: 1 }], ['/party', { defaultPrevented: true }],
    ['/party', { link: { target: '_blank' } }], ['/party', { link: { hasAttribute: () => true } }],
    ['/party', { link: { relList: { contains: () => true } } }],
    ['https://other.example/party', {}], ['/starter-print.html', {}], ['/admin/unknown', {}], ['mailto:trainer@example.com', {}],
  ]) assert.equal(!!b.click(url, options).defaultPrevented, !!options.defaultPrevented, url);
  await tick();assert.deepEqual(b.changes, []);assert.equal(b.entries.length, 1);
});

test('finder query changes preserve the history entry and Back restores scroll', async () => {
  const b = browser();await b.router.navigate('/admin/pokemon');
  b.context.scrollY = 720;b.router.remember();
  const entry = b.context.history.state.pokebros.entry;
  b.router.replace('/admin/pokemon?q=eevee');
  assert.equal(b.context.history.state.pokebros.entry, entry);assert.equal(b.context.history.state.pokebros.scroll[1], 720);
  await b.router.navigate('/admin/bros');b.context.scrollY = 120;
  await b.pop(-1);assert.equal(b.context.scrollY, 720);assert.equal(b.context.location.search, '?q=eevee');
  await b.pop(1);assert.equal(b.context.scrollY, 120);
});

test('Back and Forward replay query-bearing routes without adding entries', async () => {
  const b = browser();await b.router.navigate('/admin/pokemon?q=eevee');await b.router.navigate('/admin/bros');
  await b.router.navigate('/admin/pokemon?q=piplup');
  await b.pop(-1);await b.pop(-1);assert.equal(b.changes.at(-1), '/admin/pokemon?q=eevee');
  await b.pop(1);await b.pop(1);assert.equal(b.changes.at(-1), '/admin/pokemon?q=piplup');assert.equal(b.entries.length, 4);
});

test('a delayed previous route cannot steal focus or scroll from the current route', async () => {
  let release;
  const b = browser(url => url.pathname === '/admin/bros' ? new Promise(resolve => release = resolve) : undefined);
  const pending = b.router.navigate('/admin/bros');await b.router.navigate('/box');
  b.context.scrollY = 400;const focused = b.focusCount;release();await pending;
  assert.equal(b.context.location.pathname, '/box');assert.equal(b.focusCount, focused);assert.equal(b.context.scrollY, 400);
});

test('trailing slashes and malformed fragment text stay valid app routes', async () => {
  const b = browser();await b.router.navigate('/admin/pokemon/?gen=4#%broken');
  assert.equal(b.context.location.pathname, '/admin/pokemon/');assert.equal(b.entries.length, 2);
  b.router.replace('/party');assert.equal(b.context.location.pathname, '/admin/pokemon/');
});
