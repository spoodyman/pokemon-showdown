'use strict';
(() => {
  const pending = new Map();
  const requestId = () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16));
  const categories = { all: 'All items', medicine: 'Medicine', balls: 'Balls', held: 'Held items', berries: 'Berries' };
  globalThis.TrainerShop = class TrainerShop {
    constructor(root, helpers) {
      Object.assign(this, helpers, { root, mode: 'buy', category: 'all', query: '', page: 1 });
      this.key = `pokebros.shop:${PokeOffline.progressVersion() ?? 0}:${this.account.id}`;
      try { this.pending = pending.get(this.key) || JSON.parse(localStorage.getItem(this.key) || 'null'); } catch {}
      root.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.shopMode) { this.mode = button.dataset.shopMode; this.page = 1; this.render(); }
        else if (button.dataset.shopCategory) { this.category = button.dataset.shopCategory; this.page = 1; this.results(); }
        else if (button.dataset.shopItem) this.choose(button.dataset.shopItem);
        else if (button.hasAttribute('data-shop-refresh')) void this.load();
        else if (button.hasAttribute('data-shop-retry')) void this.trade(this.pending);
        else if (button.dataset.shopPage) { this.page += Number(button.dataset.shopPage); this.results(); this.root.querySelector('[data-shop-count]')?.focus(); }
      });
      root.addEventListener('input', event => { if (event.target.id === 'shop-search') { this.query = event.target.value; this.page = 1; this.results(); } });
      this.connection = () => { if (this.active) void this.load(); };
      window.addEventListener('online', this.connection); window.addEventListener('offline', this.connection);
      this.activate();
    }
    activate() { this.active = true; }
    deactivate() { this.active = false; this.closeTrade(); }
    dispose() { this.disposed = true; this.deactivate(); window.removeEventListener('online', this.connection); window.removeEventListener('offline', this.connection); }
    save(data) { this.data = data; PokeOffline.saveGame(this.account, 'shop', data); if (data.bag) PokeOffline.saveGame(this.account, 'bag', data.bag); }
    async load() {
      if (this.loading || this.busy || this.disposed) return;
      this.loading = true;
      try {
        const data = await this.api('shop');
        if (this.disposed) return;
        this.save(data); this.offline = false;
      } catch (error) {
        if (this.disposed || error.code === 'forbidden') return;
        this.offline = !!error.network;
        this.data ||= PokeOffline.game(this.account.id, 'shop');
        this.message = error.message;
      } finally { this.loading = false; if (!this.disposed && this.active) this.render(); }
    }
    render() {
      const { escape: e, icon } = this, npc = this.data?.shopkeeper;
      if (this.data?.unlocked !== true) {
        this.root.innerHTML = `<div class="team-heading"><div><h1>Poké Mart</h1><p>Supplies for the road ahead.</p></div><a href="/bag" class="button secondary">${icon('bag')}Bag</a></div><div class="finder-error">${icon('lock')}<h2>Shop locked</h2><p>Complete Chapter 4 to unlock the Poké Mart for every bro.</p>${this.message ? `<p role="status">${e(this.message)}</p>` : ''}<button class="button secondary" data-shop-refresh>Refresh</button></div>${TrainerAdventure.navigation({ route: '/bag', icon })}`;
        return;
      }
      this.root.innerHTML = `<div class="team-heading"><div><h1>Shop</h1><p>Stock up for your next adventure.</p></div><a href="/bag" class="button secondary">${icon('bag')}Bag</a></div>
        <section class="shop-welcome" aria-label="Shopkeeper"><span class="shop-avatar">${icon('user')}${npc?.artwork?.avatar ? `<img src="${e(npc.artwork.avatar.url)}" alt="">` : ''}</span><div><span class="chapter-kicker">Poké Mart</span><h2>${e(npc?.name || 'Shopkeeper')}</h2><p>${this.mode === 'buy' ? 'Welcome! Take a look around. A well-stocked bag makes all the difference.' : 'Something to spare? I’ll buy the items you no longer need.'}</p></div>${npc?.artwork?.front ? `<img class="shop-owner" src="${e(npc.artwork.front.url)}" alt="${e(npc.name)}">` : ''}</section>
        <div class="shop-toolbar"><div class="shop-modes" aria-label="Shop action">${['buy','sell'].map(mode => `<button type="button" data-shop-mode="${mode}" aria-pressed="${this.mode === mode}">${mode === 'buy' ? 'Buy items' : 'Sell items'}</button>`).join('')}</div><span class="shop-wallet">${icon('coin')}<strong>${this.data?.bag.coins ?? '—'}</strong><span>coins</span></span><button type="button" class="icon-button" data-shop-refresh aria-label="Refresh shop">${icon('refresh')}</button></div>
        ${this.offline ? '<p class="offline-banner" role="status">Offline · browsing saved stock. Connect to buy or sell.</p>' : ''}
        ${this.data?.battling ? '<p class="notice">Finish or leave your battle before buying or selling.</p>' : ''}
        ${this.pending ? `<p class="notice">A purchase or sale is unconfirmed. Check it before trading again.</p><button class="button secondary" type="button" data-shop-retry ${this.busy || !navigator.onLine ? 'disabled' : ''}>Check and retry</button>` : ''}
        <p class="shop-message ${this.error ? 'error' : ''}" role="status" aria-live="polite">${e(this.message || '')}</p>
        <div class="shop-filters"><label class="input-wrap" for="shop-search">${icon('search')}<input id="shop-search" type="search" placeholder="Find an item…" value="${e(this.query)}" aria-label="Search items" autocomplete="off"></label><div class="shop-categories" aria-label="Item categories">${Object.entries(categories).map(([id, name]) => `<button type="button" data-shop-category="${id}" aria-pressed="${id === this.category}">${name}</button>`).join('')}</div></div>
        <div data-shop-results></div><p class="journey-note">Battle-benefit held items are limited to one of each per trainer, counting your bag, party and Pokébox. Balls, medicine and evolution-only items have no ownership limit. Sell prices are half the buying price. Only bag stock can be sold; take held items back first. Trading pauses during battles.</p>
        <details class="shop-help"><summary>Using your purchases</summary><p>Open a Pokémon in My party or Pokébox and choose Use item. Use medicine to heal, or give it a held item. Berries and other single-use held items stay consumed after battle. Balls are reserved for future wild encounters. Use compatible evolution stones and trade items through Use item to evolve your Pokémon. Fossil revival and breeding are not available yet.</p></details>
        ${TrainerAdventure.navigation({ route: '/bag', icon })}`;
      this.results();
      this.root.querySelectorAll('.shop-owner,.shop-avatar img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
    }
    results() {
      const e = this.escape, query = this.query.trim().toLowerCase();
      const items = (this.data?.bag.items || []).filter(item => (this.mode === 'buy' || item.quantity > 0) &&
        (this.category === 'all' || item.category === this.category) && (!query || `${item.name} ${item.description}`.toLowerCase().includes(query)));
      const pages = Math.max(1, Math.ceil(items.length / 24)); this.page = Math.min(this.page, pages);
      this.root.querySelectorAll('[data-shop-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.shopCategory === this.category)));
      this.root.querySelector('[data-shop-results]').innerHTML = `<p class="shop-count" data-shop-count tabindex="-1" role="status">${items.length} ${this.mode === 'sell' ? 'owned ' : ''}items · Page ${this.page} of ${pages}</p><div class="shop-grid">${items.slice((this.page - 1) * 24, this.page * 24).map(item => {
        const price = this.mode === 'buy' ? item.price : item.sellPrice;
        const limited = item.maxOwned === 1, full = limited && item.ownedQuantity >= item.maxOwned;
        return `<article class="shop-item"><div class="shop-item-heading">${PokeItemArt.html(item.id)}<div><h3>${e(item.name)}</h3><span>${categories[item.category]} · In bag: ${item.quantity}</span></div></div><p>${e(item.description)}</p>${limited ? `<small class="shop-item-limit">Owned: ${item.ownedQuantity} / 1${item.heldQuantity ? ` · Held: ${item.heldQuantity}` : ''}</small>` : ''}<button class="button secondary" type="button" data-shop-item="${e(item.id)}" ${this.busy || this.pending || this.offline || this.data.battling || !navigator.onLine || this.mode === 'buy' && (full || this.data.bag.coins < price) ? 'disabled' : ''}>${this.mode === 'buy' ? full ? 'Owned' : 'Buy' : 'Sell'}<span>${this.icon('coin')}${price}</span></button></article>`;
      }).join('') || '<p class="journey-note">No items found. Try another category or search.</p>'}</div>${pages > 1 ? `<nav class="box-pagination" aria-label="Shop pages"><button class="button secondary" data-shop-page="-1" ${this.page === 1 ? 'disabled' : ''}>Previous</button><span>${this.page} / ${pages}</span><button class="button secondary" data-shop-page="1" ${this.page === pages ? 'disabled' : ''}>Next</button></nav>` : ''}`;
    }
    closeTrade() {
      if (!this.dialog) return;
      this.dialog.removeEventListener('submit', this.submitTrade); this.dialog.removeEventListener('input', this.updateTotal);
      if (this.dialog.open && this.dialog.querySelector('#shop-trade')) this.dialog.close();
      this.dialog = null;
    }
    choose(id) {
      const item = this.data?.bag.items.find(item => item.id === id);
      if (!item || this.busy || this.pending || this.offline || this.data.battling || !navigator.onLine) return;
      this.closeTrade();
      const buy = this.mode === 'buy', price = buy ? item.price : item.sellPrice;
      const max = Math.min(999, buy ? Math.min(Math.floor(this.data.bag.coins / price), item.maxOwned === 1 ? Math.max(0, item.maxOwned - item.ownedQuantity) : Infinity) : item.quantity);
      if (max < 1) return;
      this.openDialog(`${buy ? 'Buy' : 'Sell'} ${item.name}`, `<form id="shop-trade"><div class="shop-trade-item">${PokeItemArt.html(item.id)}<p>${this.escape(item.description)}</p></div><p class="journey-note">${price} coins each · ${item.quantity} in your bag${item.maxOwned === 1 ? '<br>Limit: 1 total across your bag, party and Pokébox.' : ''}</p><label class="field-label" for="shop-quantity">Quantity</label><input id="shop-quantity" name="quantity" type="number" inputmode="numeric" min="1" max="${max}" step="1" value="1" required><p class="shop-total" aria-live="polite"></p><div class="dialog-actions"><button class="button secondary" type="button" data-action="close">Cancel</button><button class="button" type="submit">Confirm ${buy ? 'purchase' : 'sale'}</button></div></form>`);
      this.dialog = document.getElementById('dialog');
      this.updateTotal = () => {
        const quantity = Number(this.dialog.querySelector('#shop-quantity').value), total = quantity * price;
        const valid = Number.isInteger(quantity) && quantity > 0 && quantity <= max;
        this.dialog.querySelector('.shop-total').textContent = valid ? `${buy ? 'Pay' : 'Receive'} ${total} coins · Balance after: ${this.data.bag.coins + (buy ? -total : total)}` : `Choose a whole quantity from 1 to ${max}.`;
        this.dialog.querySelector('[type="submit"]').disabled = !valid;
      };
      this.submitTrade = event => {
        if (event.target.id !== 'shop-trade') return;
        event.preventDefault();
        const quantity = Number(this.dialog.querySelector('#shop-quantity').value);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) return;
        const request = { requestId: requestId(), action: this.mode, item: item.id, quantity, expectedAccount: this.account.id };
        this.closeTrade(); void this.trade(request);
      };
      this.dialog.addEventListener('submit', this.submitTrade); this.dialog.addEventListener('input', this.updateTotal);
      this.updateTotal(); this.dialog.querySelector('#shop-quantity').focus();
    }
    async trade(request) {
      if (!request || this.busy || !navigator.onLine || this.disposed) return;
      this.pending = request; pending.set(this.key, request);
      try { localStorage.setItem(this.key, JSON.stringify(request)); } catch {}
      const clear = () => { this.pending = null; pending.delete(this.key); try { localStorage.removeItem(this.key); } catch {} };
      this.busy = true; this.error = false; this.message = 'Confirming your trade…'; this.render();
      try {
        const result = await this.api('shop', 'POST', request);
        if (this.disposed) return;
        clear(); this.save(result); this.offline = false;
        const receipt = result.receipt;
        this.message = `${receipt.action === 'buy' ? 'Bought' : 'Sold'} ${receipt.quantity} × ${receipt.name} for ${receipt.total} coins.`;
      } catch (error) {
        if (this.disposed || error.code === 'forbidden') return;
        if (!error.network) clear();
        this.error = true; this.offline = !!error.network;
        this.message = error.network ? 'Trade unconfirmed. Check and retry when connected; you will only be charged or paid once.' : error.message;
        if (error.code === 'item-limit') {
          try { const data = await this.api('shop'); if (!this.disposed) this.save(data); } catch {}
        }
      } finally { this.busy = false; if (!this.disposed && this.active) this.render(); }
    }
  };
})();
