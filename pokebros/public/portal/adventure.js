'use strict';

(() => {
  const isPokemonCode = code => /^(PBSTART1|PBGIFT1):[A-Za-z0-9_-]{24}$/.test(code);
  const BOX_PAGE_SIZE = 20;
  const pendingMedicine = new Map();
  const medicineRequestId = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
    digit => (Number(digit) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(digit) / 4).toString(16));
  globalThis.TrainerAdventure = class TrainerAdventure {
    constructor(root, helpers) {
      this.root = root;
      Object.assign(this, helpers);
      this.data = null;
      this.boxPage = 1;
      this.icons = {};
      this.idleSprites = {};
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
      this.message = '';
      this.busy = false;
      this.disposed = false;
      this.active = true;
      this.careSounds = new TrainerBattleAudio(() => {
        if (!this.active || this.disposed || document.hidden || !this.summaryDialog?.open) return false;
        try { return localStorage.getItem('pokebros-battle-music') !== 'off'; } catch { return true; }
      });
      this.center = new TrainerPokemonCenter(this);
      this.evolutionScene = new PokemonEvolutionScene({ escape: this.escape, icon: this.icon, art: pokemon => this.partyArt(pokemon) });
      this.revealTimers = [];
      this.refreshMotion = () => { if (this.active && this.data && !this.disposed) this.render(); };
      this.stopOnHide = () => { if (document.hidden) { this.stopCamera(); this.careSounds.suspend(); } this.refreshMotion(); };
      this.stopOnLeave = () => { this.stopCamera(); this.careSounds.suspend(); };
      this.spriteLoaded = event => {
        if (event.target.matches?.('.pokemon-idle-image')) event.target.parentElement.classList.toggle('idle-ready', event.type === 'load' && event.target.naturalWidth > 0);
      };
      root.addEventListener('load', this.spriteLoaded, true);
      root.addEventListener('error', this.spriteLoaded, true);
      this.reducedMotion.addEventListener('change', this.refreshMotion);
      navigator.serviceWorker?.addEventListener('controllerchange', this.refreshMotion);
      document.addEventListener('visibilitychange', this.stopOnHide);
      window.addEventListener('pagehide', this.stopOnLeave);
      root.addEventListener('click', event => void this.click(event));
    }
    pending() { const pending = PokeOffline.pending(); return pending?.owner === this.account.id ? pending : null; }
    persist() { PokeOffline.save(this.account, this.data); }
    updateServices(services) {
      if (!this.data || this.disposed || !services || JSON.stringify(this.data.services) === JSON.stringify(services)) return;
      this.data.services = services; this.persist();
      if (this.active && !this.busy) this.render();
    }
    activate(route) {
      this.active = true; this.route = route;
      this.render();
      if (this.pendingReveal) {
        const [pokemon, created] = this.pendingReveal; this.pendingReveal = null;
        this.reveal(pokemon, created);
      }
    }
    deactivate() {
      this.active = false; this.stopCamera(); this.center.close();
      this.careSounds.suspend();
      this.revealTimers.forEach(clearTimeout);
      this.root.querySelectorAll('.pokemon-idle-image').forEach(image => { image.parentElement.classList.remove('idle-ready'); image.remove(); });
      this.releaseSummary();
    }
    async load() {
      await Promise.all([
        !Object.keys(this.icons).length && fetch('/portal/assets/pokemon-icons.json').then(response => response.json()).then(icons => { this.icons = icons; }).catch(() => {}),
        !Object.keys(this.idleSprites).length && fetch('/portal/assets/pokemon-idle.json').then(response => response.json()).then(sprites => { this.idleSprites = sprites; }).catch(() => {}),
      ]);
      if (this.disposed) return;
      try {
        this.data = await this.api('collection');
        this.offline = false;
        if (this.disposed) return;
        this.persist();
      } catch (error) {
        if (this.disposed) return;
        if (error.code === 'forbidden') { this.onAuthFailure(); return; }
        const profile = PokeOffline.profile();
        if (error.network && profile?.account.id === this.account.id) {
          this.offline = true;
          this.data = profile.collection;
        } else this.message = error.message;
      }
      if (this.disposed) return;
      this.render();
      if (!this.offline && this.pending()) await this.claim(this.pending().code);
    }
    setOffline(value) { this.offline = value; if (!this.disposed) this.render(); }
    static navigation({ route, icon, disabled = false, pokedexUrl = '/pokedex' }) {
      return `<nav class="trainer-tabs" aria-label="Your Pokémon"><a href="/party" ${['/', '/party', '/starter'].includes(route) ? 'aria-current="page"' : ''}>${icon('user')}<span>My party</span></a><a href="/box" ${route === '/box' ? 'aria-current="page"' : ''}>${icon('box')}<span>Pokébox</span></a><a href="${pokedexUrl}" ${route === '/pokedex' ? 'aria-current="page"' : ''}>${icon('book')}<span>Pokédex</span></a><a href="/bag" ${route === '/bag' ? 'aria-current="page"' : ''}>${icon('bag')}<span>Bag</span></a><a href="/missions" ${route === '/missions' ? 'aria-current="page"' : ''}>${icon('target')}<span>Missions</span></a><a href="/battle" ${route === '/battle' ? 'aria-current="page"' : ''}>${icon('impact')}<span>Battle</span></a><button type="button" class="trainer-scan" data-game="scan" aria-haspopup="dialog" aria-controls="dialog" ${disabled ? 'disabled' : ''}>${icon('scan')}<span>Scan QR</span></button></nav>`;
    }
    nav() {
      return TrainerAdventure.navigation({ route: this.route, icon: this.icon, pokedexUrl: this.escape(this.pokedexHref?.() || '/pokedex'), disabled: !this.data || this.busy || this.pending() });
    }
    art(pokemon, cls = '') {
      const index = this.icons[pokemon.species] ?? 0;
      return `<span class="partner-sprite ${cls}" role="img" aria-label="${this.escape(pokemon.name)}"><span class="dex-sprite" style="background-position:-${index % 12 * 40}px -${Math.floor(index / 12) * 30}px"></span></span>`;
    }
    partyArt(pokemon) {
      const sprite = this.idleSprites[pokemon.species];
      if (!sprite || !this.active || document.hidden || this.reducedMotion.matches || pokemon.hp === 0) return this.art(pokemon);
      const file = pokemon.gender === 'F' && sprite.female ? sprite.female : sprite.file;
      return `<span class="party-idle" aria-hidden="true">${this.art(pokemon)}<img class="pokemon-idle-image" src="/portal/assets/pokemon-idle/${this.escape(file)}" alt="" decoding="async"></span>`;
    }
    card(pokemon, index) { return PokemonSummary.card(pokemon, index, this); }
    collectionNotice(label) {
      const pending = this.pending();
      return pending ? '<button type="button" class="team-notice" data-game="pending">QR scan saved · Review</button>' : this.message ? `<button type="button" class="team-notice" data-game="message">${this.escape(this.message)}</button>` : this.offline ? `<p class="team-notice" role="status">Offline · showing your saved ${label}</p>` : '';
    }
    party() {
      const notice = this.collectionNotice('party');
      return `<div class="team-heading"><div><h1>Your party</h1><p>Tap a partner for stats and moves.</p></div><div class="party-heading-actions">${this.data.services?.center ? `<button type="button" class="button secondary party-center-button" data-game="center" aria-label="Pokémon Center" aria-haspopup="dialog">${this.icon('heart')}<span><span class="center-label-prefix">Pokémon </span>Center</span></button>` : ''}<span class="party-count">${this.data.party.length} / 6</span></div></div>${notice}<div class="team-grid">${this.data.party.map((pokemon, index) => this.card(pokemon, index)).join('')}${Array.from({ length: 6 - this.data.party.length }, (_, index) => `<div class="team-empty"><span class="pokeball-mark" aria-hidden="true"></span><span>Slot ${this.data.party.length + index + 1}</span></div>`).join('')}</div>`;
    }
    box() {
      const pages = Math.max(1, Math.ceil(this.data.box.length / BOX_PAGE_SIZE));
      this.boxPage = Math.min(Math.max(1, this.boxPage), pages);
      const pokemon = this.data.box.slice((this.boxPage - 1) * BOX_PAGE_SIZE, this.boxPage * BOX_PAGE_SIZE);
      return `<div class="team-heading"><div><h1>Your Pokébox</h1><p>${this.data.box.length ? 'Tap a Pokémon for details.' : 'Scan QR to welcome a new partner.'}</p></div><span class="party-count">${this.data.box.length} stored</span></div>${this.collectionNotice('Pokébox')}<div class="box-grid" aria-label="Stored Pokémon">${pokemon.map(entry => PokemonSummary.boxCard(entry, this)).join('')}${Array.from({ length: BOX_PAGE_SIZE - pokemon.length }, () => '<div class="box-empty" aria-hidden="true"></div>').join('')}</div><nav class="box-pagination" aria-label="Pokébox pages"><button type="button" class="button secondary" data-game="box-previous" aria-label="Previous Pokébox page" ${this.boxPage === 1 ? 'disabled' : ''}>Previous</button><span id="box-page-label" role="status" aria-live="polite" tabindex="-1">Page ${this.boxPage} of ${pages}</span><button type="button" class="button secondary" data-game="box-next" aria-label="Next Pokébox page" ${this.boxPage === pages ? 'disabled' : ''}>Next</button></nav>`;
    }
    showDetails(id) {
      const pokemon = [...this.data.party, ...this.data.box].find(entry => entry.id === id);
      if (!pokemon) return;
      this.releaseSummary();
      this.openDialog(pokemon.name, `<div class="summary-content">${PokemonSummary.details(pokemon, this)}</div>`);
      const dialog = document.getElementById('dialog');
      dialog.classList.add('pokemon-summary'); dialog.dataset.partnerId = id;
      this.summaryDialog = dialog;
      this.summarySession = { id, editing: false, loading: false, saving: false };
      dialog.addEventListener('load', this.spriteLoaded, true);
      dialog.addEventListener('error', this.spriteLoaded, true);
      this.summaryClosed = () => {
        if (!dialog.open || !dialog.classList.contains('pokemon-summary')) this.releaseSummary();
      };
      dialog.addEventListener('close', this.summaryClosed);
      this.summaryClick = event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.hasAttribute('data-summary-edit')) void this.editDetails();
        if (button.hasAttribute('data-summary-care')) void this.openCare();
        if (button.hasAttribute('data-care-item')) void this.useMedicine(button.dataset.careItem);
        if (button.hasAttribute('data-care-hold')) void this.useMedicine(button.dataset.careHold, 'hold');
        if (button.hasAttribute('data-care-retry')) void this.useMedicine();
        if (button.hasAttribute('data-care-back')) { this.summarySession.caring = false; this.paintSummary('[data-summary-care]'); }
        if (button.hasAttribute('data-move-slot') && this.summarySession?.editing) {
          this.summarySession.activeMoveSlot = Number(button.dataset.moveSlot);
          this.refreshMoveChoices();
        }
        if (button.hasAttribute('data-summary-cancel')) {
          this.summarySession.editing = false;
          this.paintSummary('[data-summary-edit]');
        }
        if (button.hasAttribute('data-transfer')) {
          const location = button.dataset.location;
          dialog.close(); void this.movePokemon(id, location);
        }
      };
      this.summarySubmit = event => {
        if (event.target.id !== 'pokemon-edit-form') return;
        event.preventDefault(); event.stopPropagation(); void this.saveDetails();
      };
      this.summaryChange = event => {
        if (event.target.matches('[data-move-choice]') && this.summarySession?.editing) {
          this.summarySession.moves[this.summarySession.activeMoveSlot] = event.target.value;
          this.refreshMoveChoices();
        }
      };
      dialog.addEventListener('click', this.summaryClick);
      dialog.addEventListener('submit', this.summarySubmit);
      dialog.addEventListener('change', this.summaryChange);
    }
    paintSummary(focus, message = '') {
      const dialog = this.summaryDialog, session = this.summarySession;
      if (!dialog?.open || !session) return;
      const pokemon = [...this.data.party, ...this.data.box].find(entry => entry.id === session.id);
      if (!pokemon) return;
      dialog.classList.toggle('pokemon-editor', session.editing);
      dialog.querySelector('#dialog-title').textContent = session.editing ? `Edit ${pokemon.name}` : pokemon.name;
      dialog.querySelector('.summary-content').innerHTML = PokemonSummary.details(pokemon, this, session);
      this.refreshDetailsControls();
      this.refreshMoveChoices();
      if (message) this.summaryMessage(message);
      dialog.scrollTop = 0;
      if (focus) dialog.querySelector(focus)?.focus({ preventScroll: true });
    }
    summaryMessage(message, error = false) {
      const node = this.summaryDialog?.querySelector('[data-summary-message]');
      if (!node) return;
      node.hidden = !message; node.textContent = message;
      node.classList.toggle('error', error);
      node.setAttribute('role', error ? 'alert' : 'status');
    }
    async openCare() {
      const session = this.summarySession;
      if (!session || session.loading || this.busy || !navigator.onLine) return;
      session.loading = true; this.refreshDetailsControls();
      try {
        const care = await this.api(`collection/${session.id}/items`);
        if (this.disposed || this.summarySession !== session) return;
        session.care = care; session.caring = true; this.offline = false;
        session.careKey = `pokebros.medicine:${PokeOffline.progressVersion() ?? 0}:${this.account.id}:${session.id}`;
        try { session.pendingMedicine = pendingMedicine.get(session.careKey) || JSON.parse(sessionStorage.getItem(session.careKey) || 'null'); } catch {}
        this.replaceCarePokemon(care.pokemon); PokeOffline.saveGame(this.account, 'bag', care.bag); this.persist();
        this.paintSummary('[data-care-back]');
      } catch (error) {
        if (!this.disposed && this.summarySession === session) this.summaryMessage(error.message, true);
      } finally { session.loading = false; if (!this.disposed) this.refreshDetailsControls(); }
    }
    replaceCarePokemon(pokemon) {
      for (const location of ['party','box']) this.data[location] = this.data[location].map(entry => entry.id === pokemon.id ? pokemon : entry);
    }
    async useMedicine(item, action) {
      const session = this.summarySession;
      if (!session?.caring || this.busy || !navigator.onLine) return;
      const request = session.pendingMedicine || { requestId: medicineRequestId(), item, expectedAccount: this.account.id, ...(action ? { action } : {}) };
      if (!request.item && request.action !== 'hold') return;
      const scroll = this.summaryDialog.scrollTop;
      if (request.action !== 'hold' && (session.pendingMedicine || session.care.evolutions?.some(option => option.id === request.item))) {
        this.evolutionScene.prepare(session.care.evolutionMusic);
      }
      this.careSounds.unlock();
      session.pendingMedicine = request; pendingMedicine.set(session.careKey, request);
      try { sessionStorage.setItem(session.careKey, JSON.stringify(request)); } catch {}
      const clearPending = () => {
        session.pendingMedicine = null; pendingMedicine.delete(session.careKey);
        try { sessionStorage.removeItem(session.careKey); } catch {}
      };
      this.busy = true; session.saving = true; this.paintSummary(null, 'Using item…');
      try {
        const result = await this.api(`collection/${session.id}/items`, 'POST', request);
        if (this.disposed) return;
        clearPending(); this.data = result.collection; this.offline = false; this.persist();
        PokeOffline.saveGame(this.account, 'bag', result.bag);
        if (this.summarySession === session) {
          session.care = result;
          const receipt = result.receipt;
          if (!['hold', 'evolve'].includes(receipt.action)) void this.careSounds.item(receipt.item);
          session.careMessage = receipt.action === 'evolve' ? `${receipt.evolution.from.name} evolved into ${receipt.evolution.to.name}! ${receipt.name} was used.` : receipt.action === 'hold' ? `${receipt.name ? `${receipt.pokemonName} is now holding ${receipt.name}.` : 'Held item removed.'}${receipt.returned ? ` ${receipt.returned} returned to your bag.` : ''}` : `${receipt.name} used on ${receipt.pokemonName}.${receipt.revived ? ' Revived!' : ''}${receipt.healed > 0 ? ` Restored ${receipt.healed} HP.` : ''}${receipt.cured ? ' Status condition cured.' : ''}`;
          if (receipt.action === 'evolve' && this.active && this.summaryDialog?.open) {
            session.evolved = true;
            await this.evolutionScene.play(receipt.evolution);
          }
        }
      } catch (error) {
        if (this.disposed) return;
        if (!error.network) clearPending();
        session.careMessage = error.network ? 'This item use is unconfirmed. Check and retry to resolve it safely; the item is only spent once.' : error.message;
        session.careError = true;
        if (error.code === 'forbidden') return this.onAuthFailure();
      } finally {
        this.evolutionScene.stopAudio();
        this.busy = false; session.saving = false;
        if (!this.disposed) {
          this.render();
          if (this.summarySession === session) {
            this.paintSummary(session.pendingMedicine ? '[data-care-retry]' : '[data-care-back]', session.careMessage);
            if (session.evolved) { this.summaryDialog.scrollTop = scroll; session.evolved = false; }
            this.summaryMessage(session.careMessage, !!session.careError); session.careError = false;
          }
        }
      }
    }
    async editDetails() {
      const session = this.summarySession;
      if (!session || session.loading || this.offline || this.busy) return;
      session.loading = true; this.summaryMessage(''); this.refreshDetailsControls();
      try {
        const options = await this.api(`collection/${session.id}/training`);
        if (this.disposed || this.summarySession !== session) return;
        session.options = options; session.editing = true; session.loading = false;
        const pokemon = [...this.data.party, ...this.data.box].find(entry => entry.id === session.id);
        session.moves = Array.from({ length: 4 }, (_, index) => pokemon.moves[index]?.id || '');
        session.activeMoveSlot = 0;
        this.paintSummary('#pokemon-nature');
      } catch (error) {
        if (this.disposed || this.summarySession !== session) return;
        if (error.code === 'forbidden') return this.onAuthFailure();
        if (error.network) this.offline = true;
        this.summaryMessage(error.message, true);
      } finally {
        session.loading = false;
        if (!this.disposed && this.summarySession === session) this.refreshDetailsControls();
      }
    }
    refreshMoveChoices() {
      const session = this.summarySession, form = this.summaryDialog?.querySelector('#pokemon-edit-form');
      if (!session?.editing || !form) return;
      const activeSlot = session.activeMoveSlot;
      for (const button of form.querySelectorAll('[data-move-slot]')) {
        const index = Number(button.dataset.moveSlot), move = session.options.moves.find(entry => entry.id === session.moves[index]);
        button.setAttribute('aria-pressed', String(index === activeSlot));
        button.querySelector('[data-slot-name]').textContent = move?.name || 'Empty slot';
      }
      form.querySelector('#summary-move-picker-title').textContent = `Choose Move ${activeSlot + 1}`;
      for (const input of form.querySelectorAll('[data-move-choice]')) {
        const assigned = input.value ? session.moves.findIndex((id, index) => id === input.value && index !== activeSlot) : -1;
        input.checked = input.value === session.moves[activeSlot];
        input.disabled = assigned !== -1;
        const note = input.closest('label').querySelector('[data-move-assigned]');
        if (note) { note.hidden = assigned === -1; note.textContent = assigned === -1 ? '' : `Already in Move ${assigned + 1}`; }
      }
    }
    async saveDetails() {
      const session = this.summarySession, form = this.summaryDialog?.querySelector('#pokemon-edit-form');
      if (!session?.editing || !form || this.busy || this.offline) return;
      const moves = session.moves.filter(Boolean);
      if (!moves.length || new Set(moves).size !== moves.length) {
        this.summaryMessage('Choose 1–4 different moves.', true); return;
      }
      const changes = { nature: form.elements.nature.value, ability: form.querySelector('[name="ability"]:checked').value, moves, expectedAccount: this.account.id };
      session.saving = true; this.busy = true; this.summaryMessage('Saving changes…'); this.refreshDetailsControls();
      try {
        const collection = await this.api(`collection/${session.id}/training`, 'PATCH', changes);
        if (this.disposed) return;
        this.data = collection; this.persist();
        if (this.summarySession === session) {
          session.editing = false;
          this.paintSummary('[data-summary-edit]', 'Changes saved.');
        }
      } catch (error) {
        if (this.disposed) return;
        if (error.code === 'forbidden') return this.onAuthFailure();
        if (error.network) this.offline = true;
        if (this.summarySession === session) this.summaryMessage(error.message, true);
        else this.message = error.message;
      } finally {
        session.saving = false; this.busy = false;
        if (!this.disposed) {
          this.render();
          if (this.summarySession === session && !session.editing) this.summaryDialog?.querySelector('[data-summary-edit]')?.focus({ preventScroll: true });
        }
      }
    }
    releaseSummary() {
      this.evolutionScene.close();
      this.careSounds.stop();
      const dialog = this.summaryDialog;
      if (!dialog) return;
      dialog.removeEventListener('load', this.spriteLoaded, true);
      dialog.removeEventListener('error', this.spriteLoaded, true);
      dialog.removeEventListener('close', this.summaryClosed);
      dialog.removeEventListener('click', this.summaryClick);
      dialog.removeEventListener('submit', this.summarySubmit);
      dialog.removeEventListener('change', this.summaryChange);
      dialog.querySelectorAll('.summary-sprite .pokemon-idle-image').forEach(image => { image.parentElement.classList.remove('idle-ready'); image.remove(); });
      this.summaryDialog = null;
      this.summaryClosed = null;
      this.summarySession = null;
    }
    refreshDetailsControls() {
      const dialog = document.getElementById('dialog');
      if (!dialog?.open || !dialog.classList.contains('pokemon-summary') || !this.data) return;
      const pokemon = [...this.data.party, ...this.data.box].find(entry => entry.id === dialog.dataset.partnerId);
      if (!pokemon) { dialog.close(); return; }
      // Refresh only the art so motion preferences and visibility never reset dialog focus or scroll.
      dialog.querySelector('.summary-sprite').innerHTML = this.partyArt(pokemon);
      const rule = PokemonSummary.moveRule(pokemon, this), button = dialog.querySelector('[data-transfer]');
      if (button) {
        button.disabled = rule.disabled; button.textContent = rule.label; button.dataset.location = rule.location;
        dialog.querySelector('[data-transfer-help]').textContent = this.offline ? 'Connect to edit or move Pokémon.' : rule.reason || 'Stats, moves and HP stay with your Pokémon.';
      }
      const session = this.summarySession, edit = dialog.querySelector('[data-summary-edit]');
      const care = dialog.querySelector('[data-summary-care]');
      if (care) care.disabled = this.offline || this.busy || session?.loading;
      dialog.querySelectorAll('[data-care-item]').forEach(button => { button.disabled = !navigator.onLine || this.busy || !!session?.pendingMedicine || button.dataset.available !== 'true'; });
      const retry = dialog.querySelector('[data-care-retry]');
      if (retry) retry.disabled = this.busy || !navigator.onLine;
      const back = dialog.querySelector('[data-care-back]');
      if (back) back.disabled = this.busy;
      if (edit) { edit.disabled = this.offline || this.busy || session?.loading; edit.textContent = session?.loading ? 'Loading…' : 'Edit Pokémon'; }
      const form = dialog.querySelector('#pokemon-edit-form');
      if (form) {
        form.querySelector('fieldset').disabled = this.offline || this.busy;
        form.querySelector('[data-summary-save]').disabled = this.offline || this.busy;
        form.querySelector('[data-summary-save]').textContent = session?.saving ? 'Saving…' : 'Save changes';
        form.querySelector('[data-summary-cancel]').disabled = !!session?.saving;
        form.querySelector('[data-edit-connection]').hidden = !this.offline;
      }
    }
    pendingPanel() {
      return `<div class="pending-scan" role="status"><strong>Your QR scan is saved.</strong><p>${this.busy ? 'Confirming your scan…' : 'Reconnect to confirm your scan. A saved scan does not reserve a single-use code.'}</p><button type="button" class="button secondary" data-game="refresh" ${this.busy ? 'disabled' : ''}>Try again</button><button type="button" class="text-button" data-game="discard" ${this.busy ? 'disabled' : ''}>Discard saved scan</button></div>`;
    }
    render() {
      if (!this.root.isConnected) return;
      const pending = this.pending();
      const box = this.route === '/box';
      const isParty = !!this.data?.starterChosen && !box;
      const isBox = !!this.data && box;
      this.root.classList.toggle('party-screen', isParty);
      this.root.classList.toggle('box-screen', isBox);
      let content;
      if (isParty) {
        content = this.party();
      } else if (isBox) {
        content = this.box();
      } else if (!this.data) {
        content = `<section class="journey-empty"><div class="pokeball-mark" aria-hidden="true"></div><h1>Your adventure is here.</h1><p>Connect to load your party. Once saved on this device, you can view it offline.</p><button type="button" class="button" data-game="refresh">Try again</button></section>`;
      } else if (!this.data.starterChosen && !box) {
        content = `<section class="starter-welcome"><div class="eyebrow">Chapter 01 · A new beginning</div><h1>Your first partner<br><em>is waiting</em></h1><p>Choose a pokéball in real life, then tap Scan QR below.</p><div class="starter-orbit" aria-hidden="true"><div class="starter-ring"></div><div class="summon-ball idle-ball"><span class="ball-upper"></span><span class="ball-lower"></span><span class="ball-band"></span><span class="ball-button"></span></div><span class="orbit-caption">YOUR STORY STARTS WITH A SCAN</span></div>${pending ? `<div class="pending-scan" role="status"><strong>Your mystery scan is saved.</strong><p>${this.offline ? 'Reconnect to confirm your starter. The surprise is still waiting.' : this.busy ? 'Confirming your starter…' : 'Connect to confirm your saved scan.'}</p><button type="button" class="button secondary" data-game="refresh" ${this.busy ? 'disabled' : ''}>Try again</button><button type="button" class="text-button" data-game="discard" ${this.busy ? 'disabled' : ''}>Discard saved scan</button></div>` : `<p class="starter-footnote">${this.offline ? 'You can save a scan now. Reconnect to receive your starter.' : 'Your starter joins your party as soon as your code is confirmed.'}</p>`}<div class="starter-regions"><span>Kanto</span><span>Johto</span><span>Hoenn</span><span>Sinnoh</span></div></section>`;
      }
      const alerts = isParty || isBox ? '' : `${this.offline ? '<div class="offline-banner" role="status"><span></span>Offline · showing your saved adventure</div>' : ''}${this.message ? `<div class="notice error" role="alert">${this.escape(this.message)}</div>` : ''}`;
      this.root.innerHTML = `${alerts}${content}${this.nav()}`;
      this.refreshDetailsControls();
    }
    async click(event) {
      const target = event.target.closest('button');
      if (!target || target.disabled) return;
      if (target.dataset.game === 'box-previous' || target.dataset.game === 'box-next') {
        this.boxPage += target.dataset.game === 'box-next' ? 1 : -1;
        this.render();
        const button = this.root.querySelector(`[data-game="${target.dataset.game}"]`);
        (button && !button.disabled ? button : this.root.querySelector('#box-page-label'))?.focus({ preventScroll: true });
        return;
      }
      if (target.dataset.pokemon) return this.showDetails(target.dataset.pokemon);
      if (target.dataset.game === 'pending') return this.reviewPending();
      if (target.dataset.game === 'message') return this.openDialog('Your collection', `<p>${this.escape(this.message)}</p>`);
      if (target.dataset.game === 'center') return this.center.open();
      if (target.dataset.game === 'scan') return this.openScanner();
      if (target.dataset.game === 'refresh' && !this.busy) return this.load();
      if (target.dataset.game === 'discard') { PokeOffline.clearPending(); this.render(); return; }
      if (target.dataset.move) return this.movePokemon(target.dataset.move, target.dataset.location);
    }
    reviewPending() {
      this.openDialog('Saved QR scan', this.pendingPanel());
      const dialog = document.getElementById('dialog');
      dialog.querySelector('[data-game="refresh"]').onclick = () => { dialog.close(); void this.load(); };
      dialog.querySelector('[data-game="discard"]').onclick = () => { dialog.close(); PokeOffline.clearPending(); this.render(); };
    }
    async movePokemon(id, location) {
      if (!this.busy && !this.offline) {
        this.busy = true; this.message = ''; this.render();
        try {
          this.data = await this.api(`collection/${id}`, 'PATCH', { location });
          if (!this.disposed) this.persist();
        } catch (error) {
          if (this.disposed) return;
          if (error.code === 'forbidden') return this.onAuthFailure();
          this.message = error.message;
          if (error.network) this.offline = true;
        } finally { this.busy = false; if (!this.disposed) this.render(); }
      }
    }
    async openScanner() {
      if (!this.data || this.busy || this.pending()) return;
      this.openDialog('Scan QR', `<p class="scan-intro">${this.data?.starterChosen ? 'Point your camera at a Pokébros QR code, or scan a photo.' : 'Point your camera at one mystery starter card or a gift QR for one of the 12 starters. Your first choice is final once confirmed.'}</p><div class="camera-stage"><video id="starter-camera" autoplay muted playsinline aria-label="QR scanner camera"></video><div class="scan-target" aria-hidden="true"><span></span></div><p id="camera-hint">Starting your camera…</p></div><div id="scan-message" aria-live="polite"></div><div class="scanner-actions"><button type="button" class="button secondary" id="restart-camera">${this.icon('scan')}Start camera</button><label class="button secondary photo-button">${this.icon('image')}Scan a photo<input id="qr-photo" type="file" accept="image/*" capture="environment"></label></div><details class="manual-scan"><summary>Have the QR text instead?</summary><form id="scan-code-form"><label class="field-label" for="qr-text">Paste the code from your QR reader</label><input id="qr-text" type="text" autocomplete="off" spellcheck="false" maxlength="160" placeholder="Paste your Pokémon QR text" required><button type="submit" class="button full">Confirm this code</button></form></details>`);
      this.dialog = document.getElementById('dialog');
      this.dialog.classList.add('scanner-dialog');
      this.dialog.addEventListener('close', () => this.stopCamera(), { once: true });
      document.getElementById('restart-camera').addEventListener('click', () => void this.startCamera());
      document.getElementById('scan-code-form').addEventListener('submit', event => {
        event.preventDefault(); event.stopPropagation();
        void this.acceptScan(document.getElementById('qr-text').value.trim());
      });
      document.getElementById('qr-photo').addEventListener('change', event => void this.scanPhoto(event.target.files[0]));
      await this.startCamera();
    }
    scanMessage(message) {
      const node = document.getElementById('scan-message');
      if (node) node.innerHTML = `<div class="notice error" role="alert">${this.escape(message)}</div>`;
    }
    async startCamera() {
      this.stopCamera();
      const video = document.getElementById('starter-camera');
      const hint = document.getElementById('camera-hint');
      if (!video || !this.dialog?.open) return;
      const generation = this.cameraGeneration;
      if (!navigator.mediaDevices?.getUserMedia) {
        hint.textContent = 'Use Scan a photo to choose or take a picture of your code.';
        this.scanMessage('Live camera scanning needs a secure HTTPS connection. You can still scan a photo.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
        if (generation !== this.cameraGeneration || this.disposed || !video.isConnected || !this.dialog.open) { stream.getTracks().forEach(track => track.stop()); return; }
        this.stream = stream;
        video.srcObject = stream;
        await video.play();
        hint.textContent = 'Keep the whole QR code inside the frame.';
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true });
        let last = 0;
        const scan = time => {
          if (generation !== this.cameraGeneration || !this.stream || !this.dialog?.open) return;
          if (time - last > 180 && video.readyState >= 2) {
            last = time;
            const scale = Math.min(1, 960 / video.videoWidth);
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
            canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const decoded = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (decoded && isPokemonCode(decoded.data.trim())) { void this.acceptScan(decoded.data.trim()); return; }
            if (decoded) this.scanMessage('That is not a Pokébros gift or starter code. Try a Pokémon QR card.');
          }
          this.scanFrame = requestAnimationFrame(scan);
        };
        this.scanFrame = requestAnimationFrame(scan);
      } catch (error) {
        if (generation !== this.cameraGeneration) return;
        this.stopCamera();
        if (!hint.isConnected) return;
        hint.textContent = 'Scan a photo, or allow camera access and try again.';
        this.scanMessage(error.name === 'NotAllowedError' ? 'Camera access was not allowed. You can scan a photo instead.' : 'The camera could not start. Try again or scan a photo.');
      }
    }
    stopCamera() {
      this.cameraGeneration = (this.cameraGeneration || 0) + 1;
      cancelAnimationFrame(this.scanFrame);
      this.stream?.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    async scanPhoto(file) {
      if (!file || this.busy) return;
      if (file.size > 20 * 1024 * 1024) { this.scanMessage('Choose a photo smaller than 20 MB.'); return; }
      this.stopCamera();
      let bitmap;
      try {
        bitmap = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const result = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (!this.dialog?.open || this.disposed) return;
        if (!result) { this.scanMessage('No QR code found. Try a clear photo with the whole code visible.'); return; }
        await this.acceptScan(result.data.trim());
      } catch { this.scanMessage('This photo could not be read. Try another image or use the camera.'); }
      finally { bitmap?.close(); const input = document.getElementById('qr-photo'); if (input) input.value = ''; }
    }
    async acceptScan(code) {
      if (this.busy) return;
      if (!isPokemonCode(code)) { this.scanMessage('That is not a Pokébros gift or starter code. Choose a Pokémon QR card.'); return; }
      this.stopCamera();
      if (!PokeOffline.queue(this.account.id, code) && this.offline) { this.scanMessage('This browser cannot save the scan offline. Reconnect and scan it again.'); return; }
      this.dialog?.close();
      if (this.offline || !navigator.onLine) { this.offline = true; this.render(); return; }
      await this.claim(code);
    }
    async claim(code) {
      if (this.busy || this.disposed) return;
      this.busy = true; this.message = ''; this.render();
      try {
        // Recheck the session before applying a queued scan to prevent cross-account claims.
        const session = await this.api('session');
        if (this.disposed) return;
        if (session.account?.id !== this.account.id) { this.onAuthFailure(); return; }
        const result = await this.api(code.startsWith('PBGIFT1:') ? 'gift' : 'starter', 'POST', { code, expectedAccount: this.account.id });
        if (this.disposed) return;
        this.data = result.collection;
        this.offline = false;
        this.persist(); PokeOffline.clearPending();
        this.render();
        if (this.active) this.reveal(result.pokemon, result.created);
        else this.pendingReveal = [result.pokemon, result.created];
      } catch (error) {
        if (this.disposed) return;
        if (error.code === 'forbidden') { this.onAuthFailure(); return; }
        if (error.network || error.status >= 500) {
          this.offline = true;
          this.message = this.pending() ? 'Your scan is saved. Reconnect or try again to receive your Pokémon.' : 'Could not save your scan on this device. Reconnect and scan your card again.';
        } else {
          PokeOffline.clearPending(); this.message = error.message;
          if (error.code === 'starter-already-chosen') { try { this.data = await this.api('collection'); this.persist(); } catch {} }
        }
        this.render();
      } finally { this.busy = false; if (!this.disposed && !document.getElementById('starter-reveal')) this.render(); }
    }
    reveal(pokemon, created = true) {
      this.openDialog('A new bond is forming…', `<div id="starter-reveal" class="starter-reveal phase-shake"><div class="reveal-rays" aria-hidden="true"></div><div class="reveal-stage"><div class="summon-glow" aria-hidden="true"></div><div class="summon-ball" aria-hidden="true"><span class="ball-upper"></span><span class="ball-lower"></span><span class="ball-band"></span><span class="ball-button"></span></div><div class="summoned-partner">${this.art(pokemon)}</div>${Array.from({ length: 12 }, (_, i) => `<i class="summon-spark" style="--spark:${i}" aria-hidden="true"></i>`).join('')}</div><p class="reveal-eyebrow">Your adventure begins</p><h3 id="reveal-name" aria-live="polite">Who will it be?</h3><p class="reveal-copy">A new friend. A whole new story.</p><button type="button" id="reveal-continue" class="button" hidden>Meet my party ${this.icon('arrow')}</button><button type="button" id="skip-reveal" class="text-button">Skip animation</button></div>`);
      const dialog = document.getElementById('dialog');
      dialog.classList.add('reveal-dialog');
      const reveal = document.getElementById('starter-reveal');
      const timers = this.revealTimers;
      const finish = () => {
        timers.forEach(clearTimeout);
        if (this.disposed || !reveal.isConnected || !dialog.open) return;
        reveal.className = 'starter-reveal phase-revealed';
        document.getElementById('dialog-title').textContent = !created ? 'Already in your collection.' : pokemon.isStarter ? 'Your first partner is here.' : 'Your gift is here.';
        document.getElementById('reveal-name').textContent = !created ? `${pokemon.name} is already yours!` : pokemon.isStarter ? `${pokemon.name}, I choose you!` : `Welcome, ${pokemon.name}!`;
        reveal.querySelector('.reveal-eyebrow').textContent = !created ? 'A familiar friend' : pokemon.isStarter ? 'Your adventure begins' : 'A new partner joins your story';
        reveal.querySelector('.reveal-copy').textContent = !created ? `You have already claimed this code. ${pokemon.name} is in your ${pokemon.location === 'box' ? 'Pokébox' : 'party'}.` : pokemon.location === 'box' ? `Your party is full. ${pokemon.name} is waiting in your Pokébox.` : `${pokemon.name} has joined your party. Let’s make some memories.`;
        document.getElementById('reveal-continue').textContent = pokemon.location === 'box' ? 'Open Pokébox' : pokemon.isStarter ? 'Meet my party' : 'View my party';
        document.getElementById('reveal-continue').hidden = false;
        document.getElementById('skip-reveal').hidden = true;
      };
      document.getElementById('skip-reveal').addEventListener('click', finish);
      document.getElementById('reveal-continue').addEventListener('click', () => { dialog.close(); const destination = pokemon.location === 'box' ? '/box' : '/party'; if (this.route !== destination) void this.navigate(destination); else this.render(); });
      dialog.addEventListener('close', () => { timers.forEach(clearTimeout); if (!this.disposed) this.render(); }, { once: true });
      if (!created || matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
      else {
        timers.push(setTimeout(() => { reveal.className = 'starter-reveal phase-open'; }, 2400));
        timers.push(setTimeout(finish, 3400));
      }
    }
    dispose() {
      this.disposed = true; this.active = false; this.pendingReveal = null; this.stopCamera();
      this.careSounds.dispose(); this.center.close();
      this.releaseSummary();
      this.revealTimers.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', this.stopOnHide);
      window.removeEventListener('pagehide', this.stopOnLeave);
      this.reducedMotion.removeEventListener('change', this.refreshMotion);
      navigator.serviceWorker?.removeEventListener('controllerchange', this.refreshMotion);
      this.root.removeEventListener('load', this.spriteLoaded, true);
      this.root.removeEventListener('error', this.spriteLoaded, true);
    }
  };
})();
