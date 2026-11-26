'use strict';
(() => {
  const pendingVisits = new Map();
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
    c => (Number(c) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16));
  globalThis.TrainerPokemonCenter = class TrainerPokemonCenter {
    constructor(adventure) {
      this.adventure = adventure;
      this.revision = 0;
      this.key = `pokebros.center:${PokeOffline.progressVersion() ?? 0}:${adventure.account.id}`;
      try { this.pending = pendingVisits.get(this.key) || JSON.parse(localStorage.getItem(this.key) || 'null'); } catch {}
    }
    async open() {
      const a = this.adventure;
      if (a.disposed || !a.active || !a.data?.services?.center) return;
      this.close(); a.releaseSummary();
      a.openDialog('Pokémon Center', '<div class="center-content"><p role="status">Preparing your visit…</p></div>');
      const dialog = this.dialog = document.getElementById('dialog'), visit = this.visit = {}, revision = this.revision;
      dialog.classList.add('center-dialog'); this.message = ''; this.healed = false;
      this.onClick = event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.hasAttribute('data-center-heal')) void this.heal();
        if (button.hasAttribute('data-center-refresh')) void this.open();
      };
      this.onClose = () => { if (!dialog.open) this.close(); };
      dialog.addEventListener('click', this.onClick); dialog.addEventListener('close', this.onClose);
      dialog.addEventListener('load', a.spriteLoaded, true); dialog.addEventListener('error', a.spriteLoaded, true);
      this.connection = () => this.render();
      window.addEventListener('online', this.connection); window.addEventListener('offline', this.connection);
      this.data = null;
      try { const data = await a.api('center'); if (this.visit === visit && revision === this.revision && !a.disposed) this.data = data; }
      catch (error) { if (this.visit === visit) this.message = error.message; }
      if (this.visit === visit) this.render();
    }
    close() {
      if (!this.dialog) return;
      const dialog = this.dialog; this.dialog = null; this.visit = null;
      dialog.removeEventListener('click', this.onClick); dialog.removeEventListener('close', this.onClose);
      dialog.removeEventListener('load', this.adventure.spriteLoaded, true); dialog.removeEventListener('error', this.adventure.spriteLoaded, true);
      window.removeEventListener('online', this.connection); window.removeEventListener('offline', this.connection);
      if (dialog.open && dialog.classList.contains('center-dialog')) dialog.close();
    }
    render() {
      if (!this.dialog?.open || this.adventure.disposed) return;
      const { escape: e, icon } = this.adventure, data = this.data, nurse = data?.nurse;
      const content = this.dialog.querySelector('.center-content');
      if (!data?.unlocked) {
        content.innerHTML = `<p role="status">${e(this.message || 'Complete Chapter 3 to unlock the Pokémon Center.')}</p><button class="button secondary" data-center-refresh>Try again</button>`;
        return;
      }
      content.innerHTML = `<section class="shop-welcome center-welcome"><span class="shop-avatar">${icon('user')}${nurse.artwork?.avatar ? `<img src="${e(nurse.artwork.avatar.url)}" alt="">` : ''}</span><div><span class="chapter-kicker">Welcome back</span><h3>${e(nurse.name)}</h3><p>Your whole party, feeling their best.</p></div>${nurse.artwork?.front ? `<img class="shop-owner" src="${e(nurse.artwork.front.url)}" alt="${e(nurse.name)}">` : ''}</section>
        <p class="journey-note">Restore HP, PP and status for every Pokémon in your party, including fainted partners. Pokémon in your box stay as they are.</p>
        <div class="center-party ${this.healed ? 'center-healed' : ''}">${data.party.map(pokemon => `<article class="center-partner">${this.adventure.partyArt(pokemon)}<div><strong>${e(pokemon.name)}</strong><span>HP ${pokemon.hp} / ${pokemon.maxHp}</span><div class="center-hp"><span style="width:${Math.round(pokemon.hp / pokemon.maxHp * 100)}%"></span></div><small>${pokemon.hp === 0 ? 'Fainted' : e(({psn:'Poisoned',tox:'Badly poisoned',par:'Paralyzed',brn:'Burned',slp:'Asleep',frz:'Frozen'})[pokemon.status] || 'Healthy')} · PP ${pokemon.moves.reduce((n,m) => n + m.pp,0)} / ${pokemon.moves.reduce((n,m) => n + m.maxPp,0)}</small></div></article>`).join('')}</div>
        <p class="center-wallet">${icon('coin')}<strong>${data.coins} Pokécoins</strong><span>1 coin per visit · Whole party</span></p>
        <p class="center-message" role="status" aria-live="polite">${e(this.message || (this.pending ? 'A visit is unconfirmed. Check it before starting another.' : data.reason || 'Ready for a little rest?'))}</p>
        ${!navigator.onLine ? '<p class="offline-banner">Connect to visit the Pokémon Center.</p>' : ''}
        <div class="dialog-actions"><button class="button secondary" data-action="close">Back to party</button><button class="button" data-center-heal ${this.busy || !navigator.onLine || !this.pending && !data.canHeal ? 'disabled' : ''}>${this.busy ? 'Restoring…' : this.pending ? 'Check and retry visit' : 'Heal party · 1 coin'}</button></div>`;
      content.querySelectorAll('.shop-owner,.shop-avatar img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
    }
    async heal() {
      const a = this.adventure, visit = this.visit;
      if (this.busy || !visit || !navigator.onLine || !this.data?.unlocked || !this.pending && !this.data.canHeal) return;
      this.pending ||= { requestId: uuid(), expectedAccount: a.account.id };
      pendingVisits.set(this.key, this.pending);
      try { localStorage.setItem(this.key, JSON.stringify(this.pending)); } catch {}
      this.busy = true; this.message = ''; this.healed = false; this.render();
      try {
        const data = await a.api('center', 'POST', this.pending);
        if (a.disposed) return;
        this.revision++;
        this.pending = null; pendingVisits.delete(this.key);
        try { localStorage.removeItem(this.key); } catch {}
        a.data = data.collection; a.persist(); PokeOffline.saveGame(a.account, 'bag', data.bag);
        if (a.active) a.render();
        if (this.visit) {
          this.data = data; this.healed = true;
          this.message = 'Visit confirmed: your whole party was restored for 1 Pokécoin. Thank you for stopping by!';
        }
      } catch (error) {
        // Network/server errors may have happened after the payment committed.
        if (error.status >= 400 && error.status < 500) {
          this.pending = null; pendingVisits.delete(this.key);
          try { localStorage.removeItem(this.key); } catch {}
        }
        if (this.visit === visit) this.message = error.message;
      } finally { this.busy = false; this.render(); }
    }
  };
})();
