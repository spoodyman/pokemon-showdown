'use strict';

(() => {
  // Only app routes belong to the router. Downloads and print documents remain native links.
  globalThis.PokeRouter = class PokeRouter {
    constructor({ routes, onChange }) {
      this.routes = new Set(routes);
      this.onChange = onChange;
      this.positions = new Map();
      this.revision = 0;
      this.sequence = 0;
      history.scrollRestoration = 'manual';
      this.current = new URL(location.href);
      this.entry = history.state?.pokebros?.entry || this.nextEntry();
      history.replaceState({ ...history.state, pokebros: { entry: this.entry, scroll: history.state?.pokebros?.scroll || [0, 0] } }, '', location.href);
      document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest?.('a[href]');
        if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self') || link.relList.contains('external')) return;
        const url = this.url(link.href);
        if (!url) return;
        event.preventDefault();
        void this.navigate(url);
      });
      window.addEventListener('popstate', () => {
        this.positions.set(this.entry, [scrollX, scrollY]);
        this.entry = history.state?.pokebros?.entry || this.nextEntry();
        const url = this.url(location.href);
        if (url) void this.show(url, { restore: true });
      });
      window.addEventListener('pagehide', () => this.remember());
    }
    nextEntry() { return `${Date.now()}-${++this.sequence}`; }
    url(href) {
      const url = new URL(href, location.href);
      const route = url.pathname.replace(/\/$/, '') || '/';
      return url.origin === location.origin && this.routes.has(route) ? url : null;
    }
    remember() {
      const scroll = [scrollX, scrollY];
      this.positions.set(this.entry, scroll);
      history.replaceState({ ...history.state, pokebros: { entry: this.entry, scroll } }, '', location.href);
    }
    replace(href) {
      const url = this.url(href);
      if (!url || url.pathname !== this.current.pathname) return;
      this.current = url;
      history.replaceState(history.state, '', url);
    }
    async navigate(href, { replace = false } = {}) {
      const url = this.url(href);
      if (!url || url.href === this.current.href) return;
      this.remember();
      this.entry = this.nextEntry();
      history[replace ? 'replaceState' : 'pushState']({ pokebros: { entry: this.entry, scroll: [0, 0] } }, '', url);
      await this.show(url);
    }
    async show(url = new URL(location.href), { restore = false, initial = false } = {}) {
      const revision = ++this.revision;
      this.current = url;
      if (!restore && !initial) window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
      await this.onChange(url);
      if (revision !== this.revision) return;
      const main = document.querySelector('#page-content main');
      const target = main?.querySelector('h1, h2') || main;
      if (!initial && target && !document.querySelector('dialog[open]')) {
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
      const position = restore ? this.positions.get(this.entry) || history.state?.pokebros?.scroll || [0, 0] : [0, 0];
      let anchor;
      try { anchor = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1))); } catch {}
      if (anchor) anchor.scrollIntoView();
      else if (restore) window.scrollTo({ left: position[0], top: position[1], behavior: 'instant' });
    }
  };
})();
