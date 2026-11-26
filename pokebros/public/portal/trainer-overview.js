'use strict';

(() => {
  const tabs = { party: ['Party', 'user'], box: ['Pokébox', 'box'], bag: ['Bag', 'bag'] };
  const categories = { all: 'All items', medicine: 'Medicine', balls: 'Balls', held: 'Held items', berries: 'Berries' };
  const normalize = value => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  globalThis.TrainerOverview = class TrainerOverview {
    constructor(dialog, { account, api, escape, icon, onClosed }) {
      Object.assign(this, { dialog, account, api, escape, icon });
      this.root = dialog.querySelector('#trainer-overview');
      this.tab = 'party'; this.boxPage = 0; this.itemPage = 0; this.query = ''; this.category = 'all';
      this.icons = {}; this.idle = {}; this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      dialog.classList.add('trainer-overview-dialog');
      dialog.querySelector('#dialog-title').textContent = account.gamertag;
      this.onClose = () => { if (!dialog.open) { this.dispose(); onClosed?.(); } };
      this.onClick = event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.overviewTab) {
          this.tab = button.dataset.overviewTab; this.selected = null; this.render();
          this.root.querySelector(`[data-overview-tab="${this.tab}"]`).focus();
        }
        if (button.dataset.pokemon) {
          this.selected = button.dataset.pokemon; this.render(); this.focusHeading();
        }
        if (button.hasAttribute('data-overview-back')) {
          const id = this.selected; this.selected = null; this.render();
          this.root.querySelector(`[data-pokemon="${id}"]`)?.focus();
        }
        if (button.dataset.overviewPage) {
          if (this.tab === 'box') this.boxPage += Number(button.dataset.overviewPage);
          else this.itemPage += Number(button.dataset.overviewPage);
          this.renderPanel(); this.focusHeading();
        }
        if (button.dataset.overviewCategory) {
          this.category = button.dataset.overviewCategory; this.itemPage = 0; this.renderPanel();
          this.root.querySelector(`[data-overview-category="${this.category}"]`).focus();
        }
        if (button.hasAttribute('data-overview-refresh')) void this.load();
      };
      this.onInput = event => {
        if (event.target.id !== 'overview-item-search') return;
        this.query = event.target.value; this.itemPage = 0; this.renderItems();
      };
      this.spriteLoaded = event => {
        if (event.target.matches?.('.pokemon-idle-image')) event.target.parentElement.classList.toggle('idle-ready', event.type === 'load' && event.target.naturalWidth > 0);
      };
      this.refreshMotion = () => {
        if (this.disposed) return;
        for (const art of this.root.querySelectorAll('[data-overview-idle]')) {
          const image = art.querySelector('img');
          if (this.motion.matches || document.hidden) { image?.remove(); art.classList.remove('idle-ready'); }
          else if (!image) {
            const img = new Image(); img.alt = ''; img.className = 'pokemon-idle-image';
            img.src = `/portal/assets/pokemon-idle/${art.dataset.overviewIdle}`; art.append(img);
          }
        }
      };
      dialog.addEventListener('close', this.onClose);
      this.root.addEventListener('click', this.onClick);
      this.root.addEventListener('input', this.onInput);
      this.root.addEventListener('load', this.spriteLoaded, true);
      this.root.addEventListener('error', this.spriteLoaded, true);
      this.motion.addEventListener('change', this.refreshMotion);
      document.addEventListener('visibilitychange', this.refreshMotion);
      void this.load();
    }
    async load() {
      if (this.loading || this.disposed) return;
      this.loading = true; this.error = ''; this.render();
      try {
        const [data] = await Promise.all([
          this.api(`accounts/${this.account.id}/overview`),
          fetch('/portal/assets/pokemon-icons.json').then(r => r.json()).then(data => { this.icons = data; }).catch(() => {}),
          fetch('/portal/assets/pokemon-idle.json').then(r => r.json()).then(data => { this.idle = data; }).catch(() => {}),
        ]);
        if (this.disposed) return;
        this.overview = data; this.data = data.collection;
        if (this.selected && ![...this.data.party, ...this.data.box].some(p => p.id === this.selected)) this.selected = null;
      } catch (error) { if (!this.disposed) this.error = error.message; }
      finally { if (!this.disposed) { this.loading = false; this.render(); } }
    }
    partyArt(pokemon) {
      const index = this.icons[pokemon.species] ?? 0;
      const still = `<span class="partner-sprite" role="img" aria-label="${this.escape(pokemon.name)}"><span class="dex-sprite" style="background-position:-${index % 12 * 40}px -${Math.floor(index / 12) * 30}px"></span></span>`;
      const sprite = this.idle[pokemon.species];
      if (!sprite || pokemon.hp === 0) return still;
      const file = pokemon.gender === 'F' && sprite.female ? sprite.female : sprite.file;
      return `<span class="party-idle" data-overview-idle="${this.escape(file)}" aria-hidden="true">${still}</span>`;
    }
    render() {
      if (this.disposed) return;
      const { escape, icon } = this, data = this.overview;
      this.dialog.classList.toggle('pokemon-summary', !!this.selected);
      this.root.innerHTML = `<div class="overview-toolbar"><span>${data ? `Level ${data.collection.level}${data.account.active ? '' : ' · Access disabled'}` : 'Trainer collection'} · View only</span><button type="button" class="text-button" data-overview-refresh ${this.loading ? 'disabled' : ''}>${icon('refresh')}${this.loading ? 'Loading…' : 'Refresh'}</button></div>
        <div class="overview-feedback" role="status">${this.error ? `${escape(this.error)}${data ? ' Showing the last loaded collection.' : ''}` : data?.battling ? 'In battle · HP and items reflect the last saved state until the battle ends.' : ''}</div>
        ${data ? `<div class="overview-tabs" role="group" aria-label="Bro collection">${Object.entries(tabs).map(([key, [label, symbol]]) => `<button type="button" data-overview-tab="${key}" aria-pressed="${this.tab === key}">${icon(symbol)}${label}<span>${key === 'party' ? `${this.data.party.length}/6` : key === 'box' ? this.data.box.length : data.bag.items.filter(i => i.quantity > 0).length}</span></button>`).join('')}</div><div class="overview-panel" id="overview-panel"></div>` : '<p class="overview-empty">' + (this.loading ? 'Loading this bro’s collection…' : 'Connect and refresh to view this bro’s collection.') + '</p>'}`;
      if (data) this.renderPanel();
    }
    renderPanel() {
      const panel = this.root.querySelector('#overview-panel');
      if (!panel) return;
      const { escape, icon } = this;
      const pokemon = this.selected && [...this.data.party, ...this.data.box].find(p => p.id === this.selected);
      if (pokemon) {
        panel.innerHTML = `<div class="overview-detail-heading"><button type="button" class="text-button" data-overview-back>← ${tabs[this.tab][0]}</button><h3 id="overview-heading" tabindex="-1">${escape(pokemon.name)}</h3></div><div class="summary-content">${PokemonSummary.details(pokemon, this, { readOnly: true })}</div>`;
      } else if (this.tab === 'party') {
        panel.innerHTML = `<h3 class="sr-only" id="overview-heading" tabindex="-1">Party</h3>${this.data.party.length ? '' : '<p class="overview-empty">No Pokémon yet. This bro has not chosen a starter.</p>'}<div class="team-grid">${this.data.party.map((p, index) => PokemonSummary.card(p, index, this)).join('')}${Array.from({ length: 6 - this.data.party.length }, (_, i) => `<div class="team-empty"><span class="pokeball-mark" aria-hidden="true"></span><span>Slot ${this.data.party.length + i + 1}</span></div>`).join('')}</div>`;
      } else if (this.tab === 'box') {
        const pages = Math.max(1, Math.ceil(this.data.box.length / 20));
        this.boxPage = Math.max(0, Math.min(this.boxPage, pages - 1));
        const entries = this.data.box.slice(this.boxPage * 20, this.boxPage * 20 + 20);
        panel.innerHTML = `<h3 class="sr-only" id="overview-heading" tabindex="-1">Pokébox</h3>${entries.length ? '' : '<p class="overview-empty">No Pokémon stored in this bro’s Pokébox.</p>'}<div class="box-grid">${entries.map(p => PokemonSummary.boxCard(p, this)).join('')}${Array.from({ length: 20 - entries.length }, () => '<div class="box-empty" aria-hidden="true"></div>').join('')}</div>${this.pagination(this.boxPage, pages, 'Pokébox')}`;
      } else {
        panel.innerHTML = `<div class="overview-wallet">${icon('coin')}<strong>${this.overview.bag.coins.toLocaleString('en-US')}</strong> Pokécoins</div><label class="sr-only" for="overview-item-search">Search this bro’s items</label><div class="input-wrap">${icon('search')}<input id="overview-item-search" type="search" value="${escape(this.query)}" placeholder="Search items or effects" autocomplete="off"></div><div class="overview-categories" role="group" aria-label="Item categories">${Object.entries(categories).map(([id, label]) => `<button type="button" data-overview-category="${id}" aria-pressed="${id === this.category}">${label}</button>`).join('')}</div><div id="overview-items"></div>`;
        this.renderItems();
      }
      this.refreshMotion();
    }
    renderItems() {
      const { escape } = this, query = normalize(this.query);
      const items = this.overview.bag.items.filter(item => item.quantity > 0 && (this.category === 'all' || item.category === this.category) && normalize(item.name + item.description).includes(query));
      const pages = Math.max(1, Math.ceil(items.length / 12));
      this.itemPage = Math.max(0, Math.min(this.itemPage, pages - 1));
      this.root.querySelector('#overview-items').innerHTML = `<h3 class="overview-items-heading" id="overview-heading" tabindex="-1" role="status">${items.length} item types in bag</h3><div class="overview-items">${items.slice(this.itemPage * 12, this.itemPage * 12 + 12).map(item => `<article class="overview-item"><div>${PokeItemArt.html(item.id)}<h4>${escape(item.name)}</h4><strong>×${item.quantity}</strong></div><p>${escape(item.description)}</p></article>`).join('')}</div>${items.length ? this.pagination(this.itemPage, pages, 'Bag') : `<p class="overview-empty">${this.query || this.category !== 'all' ? 'No items match these filters.' : 'This bro’s bag is empty.'}</p>`}<p class="overview-bag-note">Held items appear with their Pokémon in Party or Pokébox.</p>`;
      this.root.querySelectorAll('[data-overview-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.overviewCategory === this.category)));
    }
    pagination(page, pages, label) {
      return `<nav class="box-pagination" aria-label="${label} pages"><button type="button" class="button secondary" data-overview-page="-1" ${page ? '' : 'disabled'}>Previous</button><span>Page ${page + 1} of ${pages}</span><button type="button" class="button secondary" data-overview-page="1" ${page + 1 < pages ? '' : 'disabled'}>Next</button></nav>`;
    }
    focusHeading() { this.root.querySelector('#overview-heading')?.focus({ preventScroll: true }); }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      this.dialog.removeEventListener('close', this.onClose);
      this.root.removeEventListener('click', this.onClick);
      this.root.removeEventListener('input', this.onInput);
      this.root.removeEventListener('load', this.spriteLoaded, true);
      this.root.removeEventListener('error', this.spriteLoaded, true);
      this.motion.removeEventListener('change', this.refreshMotion);
      document.removeEventListener('visibilitychange', this.refreshMotion);
      this.root.replaceChildren(); this.overview = null; this.data = null;
    }
  };
})();
