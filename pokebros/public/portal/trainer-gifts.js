'use strict';

(() => {
  const pendingGifts = new Map();
  const normalize = value => value.normalize('NFKD').toLowerCase().replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
  const categories = { all: 'All items', medicine: 'Medicine', balls: 'Balls', held: 'Held items', berries: 'Berries' };
  const requestId = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
    digit => (Number(digit) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(digit) / 4).toString(16));
  globalThis.TrainerGiftDialog = class TrainerGiftDialog {
    constructor(dialog, { account, actor, api, escape, icon, onClosed }) {
      Object.assign(this, { dialog, account, actor, api, escape, icon });
      this.root = dialog.querySelector('#trainer-gifts');
      this.mode = 'item'; this.item = 'potion'; this.quantity = 1; this.species = ''; this.query = ''; this.page = 0;
      this.itemQuery = ''; this.itemCategory = 'all'; this.itemPage = 0; this.coins = 10;
      this.icons = {}; this.idle = {}; this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      dialog.classList.add('gift-dialog');
      this.onClose = () => { if (!dialog.open) { this.dispose(); onClosed?.(); } };
      this.onSubmit = event => { event.preventDefault(); void this.give(); };
      this.onInput = event => {
        if (event.target.id === 'gift-search') { this.query = event.target.value; this.page = 0; this.results(); }
        if (event.target.id === 'gift-quantity') { this.quantity = Number(event.target.value); this.updateSubmit(); }
        if (event.target.id === 'gift-item-search') { this.itemQuery = event.target.value; this.itemPage = 0; this.itemResults(true); }
        if (event.target.id === 'gift-coins') { this.coins = Number(event.target.value); this.updateSubmit(); }
      };
      this.onChange = event => {
        if (event.target.name === 'gift-item') {
          this.item = event.target.value;
          if (this.data.bag.items.find(item => item.id === this.item)?.maxOwned === 1) {
            this.quantity = 1; this.root.querySelector('#gift-quantity').value = '1';
          }
        }
        if (event.target.name === 'gift-pokemon') this.species = event.target.value;
        this.updateSubmit();
      };
      this.onClick = event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.giftMode) { this.mode = button.dataset.giftMode; this.render(); }
        if (button.dataset.giftPage) { this.page += Number(button.dataset.giftPage); this.results(); this.root.querySelector('#gift-results-title').focus(); }
        if (button.dataset.giftCategory) { this.itemCategory = button.dataset.giftCategory; this.itemPage = 0; this.itemResults(true); }
        if (button.dataset.giftItemPage) { this.itemPage += Number(button.dataset.giftItemPage); this.itemResults(); this.root.querySelector('#gift-item-results-title').focus(); }
        if (button.dataset.giftRetry) void this.load();
      };
      this.refreshMotion = () => {
        if (this.disposed) return;
        for (const art of this.root.querySelectorAll('[data-gift-idle]')) {
          const existing = art.querySelector('img');
          if (this.motion.matches || document.hidden) { existing?.remove(); art.classList.remove('idle-ready'); }
          else if (!existing) {
            const img = new Image(); img.alt = ''; img.className = 'pokemon-idle-image';
            img.addEventListener('load', () => { if (img.parentElement === art) art.classList.add('idle-ready'); });
            img.src = `/portal/assets/pokemon-idle/${art.dataset.giftIdle}`; art.append(img);
          }
        }
      };
      dialog.addEventListener('close', this.onClose);
      this.root.addEventListener('submit', this.onSubmit);
      this.root.addEventListener('input', this.onInput);
      this.root.addEventListener('change', this.onChange);
      this.root.addEventListener('click', this.onClick);
      this.motion.addEventListener('change', this.refreshMotion);
      document.addEventListener('visibilitychange', this.refreshMotion);
      void this.load();
    }
    async load() {
      if (this.loading || this.disposed) return;
      this.loading = true;
      this.root.innerHTML = '<div class="loading-state" role="status">Opening gifts…</div>';
      try {
        const [data, icons, idle] = await Promise.all([
          this.api(`accounts/${this.account.id}/gifts`),
          fetch('/portal/assets/pokemon-icons.json').then(r => r.json()).catch(() => ({})),
          fetch('/portal/assets/pokemon-idle.json').then(r => r.json()).catch(() => ({})),
        ]);
        if (this.disposed) return;
        Object.assign(this, { data, icons, idle });
        this.storageKey = `pokebros.gift.v1:${data.version}:${this.actor.id}:${this.account.id}`;
        try { this.pending = pendingGifts.get(this.storageKey) || JSON.parse(sessionStorage.getItem(this.storageKey) || 'null'); } catch { this.pending = null; }
        if (this.pending) {
          this.mode = this.pending.kind;
          if (this.mode === 'item') { this.item = this.pending.choice; this.quantity = this.pending.quantity; }
          else if (this.mode === 'coins') this.coins = this.pending.quantity;
          else this.species = this.pending.choice;
        }
        this.render();
        if (this.pending) this.message('A gift is unconfirmed. Retry the same gift to check it safely; it will only be given once.', true);
      } catch (error) {
        if (!this.disposed) this.root.innerHTML = `<p role="alert">${this.escape(error.message)}</p><button type="button" class="button secondary" data-gift-retry="1">Try again</button>`;
      } finally { this.loading = false; }
    }
    remember(body, completedRequestId) {
      this.pending = body;
      if (body) pendingGifts.set(this.storageKey, body);
      else if (pendingGifts.get(this.storageKey)?.requestId === completedRequestId) pendingGifts.delete(this.storageKey);
      try {
        if (body) sessionStorage.setItem(this.storageKey, JSON.stringify(body));
        else if (JSON.parse(sessionStorage.getItem(this.storageKey) || 'null')?.requestId === completedRequestId) sessionStorage.removeItem(this.storageKey);
      } catch { /* In-memory retries still work when browser storage is unavailable. */ }
    }
    sprite(pokemon) {
      const index = this.icons[pokemon.id] ?? 0, file = this.idle[pokemon.id]?.file;
      return `<span class="dex-art" aria-hidden="true" ${file ? `data-gift-idle="${this.escape(file)}"` : ''}><span class="dex-sprite" style="background-position:-${index % 12 * 40}px -${Math.floor(index / 12) * 30}px"></span></span>`;
    }
    render() {
      const e = this.escape, data = this.data;
      this.root.innerHTML = `<form id="trainer-gift-form"><div class="gift-body">
        <div class="gift-recipient"><span>${this.icon('user')}<strong>${e(data.account.gamertag)}</strong></span><span>Lv. ${data.level} · Party ${data.partyCount}/6 · Box ${data.boxCount}</span></div>
        <div class="gift-modes" role="group" aria-label="Gift type"><button type="button" data-gift-mode="item" aria-pressed="${this.mode === 'item'}">${this.icon('bag')}Items</button><button type="button" data-gift-mode="pokemon" aria-pressed="${this.mode === 'pokemon'}">${this.icon('orb')}Pokémon</button><button type="button" data-gift-mode="coins" aria-pressed="${this.mode === 'coins'}">${this.icon('coin')}Pokécoins</button></div>
        <fieldset class="gift-fields"><legend class="sr-only">Choose a gift</legend>${this.mode === 'item' ? `
          <label class="input-wrap gift-search" for="gift-item-search">${this.icon('search')}<input id="gift-item-search" type="search" placeholder="Find an item by name or effect…" aria-label="Search items by name or effect" autocomplete="off" value="${e(this.itemQuery)}"></label>
          <div class="gift-categories" role="group" aria-label="Item categories">${Object.entries(categories).map(([id, name]) => `<button type="button" data-gift-category="${id}" aria-pressed="${this.itemCategory === id}">${name}</button>`).join('')}</div>
          <div class="field gift-quantity"><label class="field-label" for="gift-quantity">Quantity to add</label><input type="number" id="gift-quantity" min="1" max="999" step="1" required inputmode="numeric" value="${this.quantity}" aria-describedby="gift-quantity-help"><small id="gift-quantity-help">1–999 per gift. Added to their current bag.</small></div><div id="gift-item-results"></div>` : this.mode === 'coins' ? `
          <div class="gift-wallet">${this.icon('coin')}<div><span>Current balance</span><strong>${data.bag.coins} Pokécoins</strong></div></div>
          <div class="field gift-quantity"><label class="field-label" for="gift-coins">Pokécoins to add</label><input id="gift-coins" type="number" min="1" max="999" step="1" required inputmode="numeric" value="${this.coins}" aria-describedby="gift-coins-help"><small id="gift-coins-help">1–999 per gift. Added to their current wallet.</small></div><p class="gift-coin-total" aria-live="polite"></p>` : `
          <p class="gift-help">${data.starterChosen ? 'Generations 1–4, including forms. Give one Pokémon at a time.' : 'This bro needs a first partner. Choose one of the 12 starters; this will save their starter choice.'}</p>
          <label class="sr-only" for="gift-search">Search Pokémon by name or Pokédex number</label><div class="input-wrap gift-search">${this.icon('search')}<input id="gift-search" type="search" placeholder="Name or number" autocomplete="off" value="${e(this.query)}"></div>
          <div id="gift-results"></div><p class="gift-help">Full HP, max IVs and level-appropriate moves. ${data.battling ? 'New Pokémon can join their next battle; their current battle team stays the same.' : 'Their shared level applies automatically.'}</p>`}</fieldset>
        <div class="gift-message" aria-live="polite"></div></div>
        <div class="gift-footer"><p class="gift-selection" id="gift-selection" aria-live="polite"></p><div class="gift-actions"><button type="button" class="button secondary" data-action="close">Done</button><button type="submit" class="button" disabled>${this.icon('gift')}Give</button></div></div></form>`;
      if (this.mode === 'item') this.itemResults();
      if (this.mode === 'pokemon') this.results();
      this.updateSubmit();
    }
    itemResults(filterChanged = false) {
      if (this.mode !== 'item' || this.disposed) return;
      const q = normalize(this.itemQuery), e = this.escape;
      const matches = this.data.bag.items.filter(item => (this.itemCategory === 'all' || item.category === this.itemCategory) &&
        (!q || normalize(`${item.name} ${item.description} ${item.id}`).includes(q)));
      if (filterChanged && !matches.some(item => item.id === this.item)) this.item = '';
      const pages = Math.max(1, Math.ceil(matches.length / 12));
      this.itemPage = Math.min(this.itemPage, pages - 1);
      this.root.querySelectorAll('[data-gift-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.giftCategory === this.itemCategory)));
      this.root.querySelector('#gift-item-results').innerHTML = `<p class="gift-results-title" id="gift-item-results-title" tabindex="-1" role="status">${matches.length} ${matches.length === 1 ? 'item' : 'items'} · Page ${this.itemPage + 1} of ${pages}</p>
        <div class="gift-items">${matches.slice(this.itemPage * 12, (this.itemPage + 1) * 12).map(item => `<label class="gift-item"><input type="radio" name="gift-item" value="${item.id}" ${this.item === item.id ? 'checked' : ''}><span class="gift-item-symbol">${PokeItemArt.html(item.id)}</span><strong>${e(item.name)}</strong><small>In bag: ${item.quantity}${item.maxOwned === 1 ? ` · Owned: ${item.ownedQuantity}/1` : ''}</small><span>${e(item.description)}</span></label>`).join('') || '<p class="gift-help">No items found. Try another category or search.</p>'}</div>
        ${pages > 1 ? `<div class="gift-pages" role="group" aria-label="Item pages"><button type="button" class="button secondary" data-gift-item-page="-1" ${this.itemPage === 0 ? 'disabled' : ''}>Previous</button><button type="button" class="button secondary" data-gift-item-page="1" ${this.itemPage + 1 >= pages ? 'disabled' : ''}>Next</button></div>` : ''}`;
      this.updateSubmit();
    }
    results() {
      if (this.mode !== 'pokemon' || this.disposed) return;
      const q = normalize(this.query), number = Number(this.query.replace(/^#/, ''));
      const matches = this.data.pokemon.filter(p => (this.data.starterChosen || this.data.starters.includes(p.id)) &&
        (!q || normalize(p.name).includes(q) || p.id.includes(q) || p.num === number));
      this.page = Math.min(this.page, Math.max(0, Math.ceil(matches.length / 12) - 1));
      const e = this.escape;
      this.root.querySelector('#gift-results').innerHTML = `<p class="gift-results-title" id="gift-results-title" tabindex="-1">${matches.length} Pokémon · Page ${this.page + 1} of ${Math.max(1, Math.ceil(matches.length / 12))}</p>
        <div class="gift-pokemon-grid">${matches.slice(this.page * 12, (this.page + 1) * 12).map(p => `<label class="gift-pokemon"><input type="radio" name="gift-pokemon" value="${e(p.id)}" ${p.id === this.species ? 'checked' : ''}><small>#${String(p.num).padStart(3, '0')} · Gen ${p.gen}</small>${this.sprite(p)}<strong>${e(p.name)}</strong><span class="pokemon-types">${p.types.map(type => `<span class="type-badge type-${type.toLowerCase()}">${e(type)}</span>`).join('')}</span></label>`).join('') || '<p class="gift-help">No matches. Try a different name or number.</p>'}</div>
        ${matches.length > 12 ? `<div class="gift-pages"><button type="button" class="button secondary" data-gift-page="-1" ${this.page === 0 ? 'disabled' : ''}>Previous</button><button type="button" class="button secondary" data-gift-page="1" ${(this.page + 1) * 12 >= matches.length ? 'disabled' : ''}>Next</button></div>` : ''}`;
      this.refreshMotion();
    }
    updateSubmit() {
      if (this.disposed || !this.data) return;
      const blocked = this.busy || !!this.pending;
      this.root.querySelector('fieldset').disabled = blocked;
      this.root.querySelectorAll('[data-gift-mode]').forEach(button => { button.disabled = blocked; });
      const coins = this.mode === 'coins';
      const selected = this.mode === 'item' ? this.data.bag.items.find(item => item.id === this.item) : this.data.pokemon.find(p => p.id === this.species);
      const full = this.mode === 'item' && selected?.maxOwned === 1 && selected.ownedQuantity >= selected.maxOwned;
      const max = this.mode === 'item' && selected?.maxOwned === 1 ? 1 : 999;
      const valid = coins ? Number.isSafeInteger(this.coins) && this.coins >= 1 && this.coins <= 999 && Number.isSafeInteger(this.data.bag.coins + this.coins) :
        selected && (this.mode === 'pokemon' || !full && Number.isSafeInteger(this.quantity) && this.quantity >= 1 && this.quantity <= max);
      if (this.mode === 'item') {
        this.root.querySelector('#gift-quantity').max = String(max);
        this.root.querySelector('#gift-quantity-help').textContent = selected?.maxOwned === 1 ?
          `Limit: 1 total across their bag, party and Pokébox. Owned: ${selected.ownedQuantity}.` : '1–999 per gift. No ownership limit for this item.';
      }
      if (coins) this.root.querySelector('.gift-coin-total').textContent = this.pending ? 'Retry checks the gift without adding coins twice.' : valid ? `Balance after gift: ${this.data.bag.coins + this.coins} Pokécoins` : 'Enter a whole amount from 1 to 999.';
      const submit = this.root.querySelector('[type="submit"]');
      submit.disabled = this.busy || !this.pending && !valid;
      submit.innerHTML = `${this.icon('gift')}${this.busy ? 'Giving…' : this.pending ? 'Retry gift' : coins ? 'Give Pokécoins' : this.mode === 'item' ? 'Give items' : 'Give Pokémon'}`;
      this.root.querySelector('#gift-selection').textContent = this.pending ? `Unconfirmed gift for ${this.data.account.gamertag} · Retry to check safely.` : valid ? coins ? `${this.coins} Pokécoins → ${this.data.account.gamertag} · Balance: ${this.data.bag.coins} → ${this.data.bag.coins + this.coins}` : this.mode === 'item' ?
        `${this.quantity} × ${selected.name} → ${this.data.account.gamertag}` :
        `${selected.name} · Lv. ${this.data.level} → ${this.data.partyCount < 6 ? 'Party' : 'Pokébox (party full)'}` : full ? 'This bro already owns this item, including held items. Limit: 1.' : coins ? 'Enter a whole amount from 1 to 999.' : this.mode === 'item' ? selected ? `Enter a whole quantity from 1 to ${max}.` : 'Choose an item to give.' : 'Choose a Pokémon to give.';
    }
    message(text, error = false) {
      const node = this.root.querySelector('.gift-message');
      if (!node) return;
      node.textContent = text; node.classList.toggle('error', error); node.setAttribute('role', error ? 'alert' : 'status');
      node.scrollIntoView({ block: 'nearest' });
    }
    async give() {
      if (this.busy || this.disposed || !this.data || this.root.querySelector('[type="submit"]').disabled || !this.root.querySelector('form').reportValidity()) return;
      const body = this.pending || { requestId: requestId(), kind: this.mode, choice: this.mode === 'coins' ? 'pokecoins' : this.mode === 'item' ? this.item : this.species,
        quantity: this.mode === 'coins' ? this.coins : this.mode === 'item' ? this.quantity : 1, expectedAccount: this.actor.id, version: this.data.version };
      this.remember(body); this.busy = true; this.updateSubmit();
      try {
        const result = await this.api(`accounts/${this.account.id}/gifts`, 'POST', body);
        this.remember(null, body.requestId);
        if (this.disposed) return;
        this.data = result; this.render();
        const receipt = result.receipt;
        this.message(receipt.kind === 'coins' ? `Given ${receipt.quantity} Pokécoins to ${result.account.gamertag}. Balance: ${result.bag.coins} Pokécoins.` : receipt.kind === 'item' ? `Given ${receipt.quantity} × ${receipt.name} to ${result.account.gamertag}.` :
          `${receipt.name} was given to ${result.account.gamertag} at level ${receipt.level} (${receipt.location === 'party' ? 'party' : 'Pokébox'}).${receipt.starter ? ' First partner saved.' : ''}`);
      } catch (error) {
        if (!error.network && (error.status < 500 || error.code === 'adventure-reset')) this.remember(null, body.requestId);
        if (error.code === 'item-limit' || error.code === 'gift-wallet-full') {
          try {
            const data = await this.api(`accounts/${this.account.id}/gifts`);
            if (!this.disposed) { this.data = data; this.render(); }
          } catch {}
        }
        if (!this.disposed) this.message(this.pending ? 'Could not confirm the gift. Retry gift to check safely; it will only be given once.' : error.message, true);
      } finally { this.busy = false; this.updateSubmit(); }
    }
    dispose() {
      this.disposed = true;
      this.dialog.removeEventListener('close', this.onClose);
      this.root.removeEventListener('submit', this.onSubmit);
      this.root.removeEventListener('input', this.onInput);
      this.root.removeEventListener('change', this.onChange);
      this.root.removeEventListener('click', this.onClick);
      this.motion.removeEventListener('change', this.refreshMotion);
      document.removeEventListener('visibilitychange', this.refreshMotion);
    }
  };
})();
