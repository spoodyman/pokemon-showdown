'use strict';
(() => {
  const requestId = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,
    digit => (Number(digit) ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> Number(digit) / 4).toString(16));
  globalThis.TrainerBattles = class TrainerBattles extends TrainerJourney {
    constructor(root, helpers) {
      super(root, { ...helpers, page:'battles' });
      this.opponents = 'bros';
      try { this.pendingStart = JSON.parse(sessionStorage.getItem(`pokebros.battle-start:${this.account.id}`)); } catch {}
      root.addEventListener('click', event => {
        const button = event.target.closest('[data-casual]');
        if (!button || button.disabled) return;
        const action = button.dataset.casual;
        if (action === 'bros' || action === 'npcs') { this.opponents = action; this.render(); }
        else if (action === 'retry') void this.lobbyCommand('start', this.pendingStart);
        else if (['npc','bro-cpu','live'].includes(action)) {
          const body = { kind:action, opponent:button.dataset.opponent, requestId:requestId(), expectedAccount:this.account.id };
          this.setPending(body); void this.lobbyCommand('start', body);
        } else void this.lobbyCommand('challenge', { challengeId:button.dataset.challenge, action, expectedAccount:this.account.id });
      });
      this.clock = setInterval(() => this.updateClock(), 1000);
    }
    updateClock() {
      const label = this.root.querySelector('[data-battle-deadline]'), deadline = this.data?.battle?.deadline;
      if (!label || !deadline) return;
      const left = Math.max(0, Math.ceil((deadline-Date.now())/1000));
      label.textContent = `${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`;
    }
    setPending(value) {
      this.pendingStart = value;
      try { if (value) sessionStorage.setItem(`pokebros.battle-start:${this.account.id}`,JSON.stringify(value));
        else sessionStorage.removeItem(`pokebros.battle-start:${this.account.id}`); } catch {}
    }
    save(data) {
      super.save(data);
      if (this.pendingStart && (data.battle?.requestId === this.pendingStart.requestId || data.challenges?.some(c => c.id === this.pendingStart.requestId))) this.setPending(null);
    }
    async lobbyCommand(action, body) {
      if (!body || this.busy || this.playing || this.offline || !this.active) return;
      const previous = this.data?.battle;
      this.updateGeneration++; this.unlockAudio(); this.busy = true; this.message = '';
      const starting = action === 'start' && body.kind !== 'live' || body.action === 'accept';
      if (starting) { this.starting = true; this.restartMusic(); }
      this.render();
      try {
        const result = await this.api(`battles/${action}`, 'POST', body);
        if (this.disposed) return;
        if (action === 'start') this.setPending(null);
        this.save(result); this.offline = false;
      } catch (error) {
        if (this.disposed || error.code === 'forbidden') return;
        this.message = error.message; this.offline = !!error.network;
        if (action === 'start' && !error.network) this.setPending(null);
      } finally {
        this.busy = false; this.starting = false;
        if (!this.disposed && this.active) { window.scrollTo({top:0,behavior:'instant'}); void this.present(previous); }
      }
    }
    lobby() {
      const { data, escape, icon } = this, ready = data.collection.starterChosen && data.collection.party.length && !data.missionActive;
      const disabled = !ready || this.busy || this.offline || !!this.pendingStart;
      const last = data.battle;
      return `${data.missionActive ? '<p class="notice">Finish your current mission battle first. <a href="/missions">Return to Missions</a></p>' : !ready ? '<p class="notice">Choose your starter before battling. <a href="/party">Open My party</a></p>' : ''}
        ${this.pendingStart ? '<p class="notice">A battle request is unconfirmed. Retry to check the same request safely.</p><button class="button secondary" data-casual="retry">Retry request</button>' : ''}
        ${last && last.status !== 'active' ? `<div class="battle-last-result" role="status">${icon(last.status==='won'?'check':'coin')}<span>Last match: <strong>${last.status==='won'?'Won':last.status==='draw'?'Draw':'Lost'}</strong> against ${escape(last.rivalName)} · ${last.outcome?.coins?.amount > 0 ? '+1' : last.outcome?.coins?.amount < 0 ? '−1' : '0'} Pokécoins</span></div>` : ''}
        ${data.challenges.length ? `<section class="battle-challenges" aria-label="Live challenges">${data.challenges.map(c => `<article><div><strong>${escape(c.name)}</strong><p>${c.incoming?'Invites you to a live battle.':'Waiting for this bro to accept.'} Expires in ${Math.max(1,Math.ceil((c.expires-Date.now())/60000))} min.</p></div><div>${c.incoming?`<button class="button" data-casual="accept" data-challenge="${c.id}" ${disabled?'disabled':''}>Accept</button><button class="text-button" data-casual="decline" data-challenge="${c.id}">Decline</button>`:`<button class="text-button" data-casual="cancel" data-challenge="${c.id}">Cancel</button>`}</div></article>`).join('')}</section>` : ''}
        <div class="battle-lobby-tabs" role="group" aria-label="Battle opponents"><button data-casual="bros" aria-pressed="${this.opponents==='bros'}">${icon('user')}Bros</button><button data-casual="npcs" aria-pressed="${this.opponents==='npcs'}">${icon('shield')}NPCs</button><span>${icon('coin')}${data.bag.coins} coins</span></div>
        <div class="battle-opponents">${(this.opponents==='npcs'?data.npcs:data.bros).map(opponent => `<article class="battle-opponent"><div class="battle-opponent-header"><span class="mission-portrait">${icon('user')}${opponent.artwork?.avatar?`<img src="${escape(opponent.artwork.avatar.url)}" alt="">`:''}</span><div><h2>${escape(opponent.name)}</h2><p>${opponent.count} Pokémon${opponent.level?` · Lv. ${opponent.level}`:''}${this.opponents==='npcs'?` · ${escape(opponent.label)}`:''}</p></div></div><div class="battle-opponent-actions">${this.opponents==='npcs'?`<button class="button secondary" data-casual="npc" data-opponent="${escape(opponent.id)}" ${disabled||!opponent.ready?'disabled':''}>${icon('impact')}Battle NPC</button>`:`<button class="button secondary" data-casual="bro-cpu" data-opponent="${escape(opponent.id)}" ${disabled||!opponent.ready?'disabled':''}>${icon('impact')}CPU battle</button><button class="button secondary" data-casual="live" data-opponent="${escape(opponent.id)}" ${disabled||!opponent.ready||opponent.busy||data.challenges.some(c=>!c.incoming)?'disabled':''}>Live challenge</button>`}</div>${!opponent.ready?'<p class="battle-opponent-note">Waiting for a starter.</p>':opponent.busy?'<p class="battle-opponent-note">Currently battling · CPU match available.</p>':''}</article>`).join('')||'<p class="journey-note">No other bros yet. You can battle an NPC.</p>'}</div>
        <details class="battle-lobby-rules"><summary>Battle rules</summary><p>Both teams use the higher trainer level for this match. Saved levels stay unchanged. Teams start at full HP and PP with no status conditions. HP, PP, status and held items return to their saved state afterward. Bro battles allow held items, but no bag items. Against NPCs, Potions use your turn and stay spent.</p><p>Every win earns 1 Pokécoin; every loss or forfeit costs 1 (minimum balance 0). Draws have no coin change. CPU battles leave the other bro’s team and wallet unchanged. Live battles affect both wallets. No levels or mission progress are awarded.</p><p>For live play, both bros open Battle. Accept a challenge to lock in both current parties. Each side has 3 minutes per decision; a missing choice loses by timeout, or draws if neither chooses. Choices are private until the turn resolves. Refresh or reconnect to resume. Challenges expire after 5 minutes.</p></details>`;
    }
    render() {
      if (!this.active || this.disposed) return;
      if (this.scene && this.playing) { this.syncMusic(); return; }
      const active = this.data && (this.presentingBattle || this.data.battle?.status==='active' || this.storyPending());
      this.root.innerHTML = `<div class="team-heading"><div><h1>Battle</h1><p>${active?'Put your team to the test.':'Challenge a bro or meet an NPC.'}</p></div><button class="icon-button" data-journey="refresh" aria-label="Refresh battles">${this.icon('refresh')}</button></div>${this.offline?'<p class="offline-banner" role="status">Offline · reconnect to resume or start a battle.</p>':''}${this.message?`<p class="notice error" role="alert">${this.escape(this.message)}</p>`:''}${this.data?active?this.battle():this.lobby():'<p class="journey-note">Connect and refresh to load battles.</p>'}${TrainerAdventure.navigation({route:'/battle',icon:this.icon})}`;
      this.bindImages();
      this.root.querySelectorAll('.battle-trainer img').forEach(img => {
        const ready = () => img.parentElement.classList.add('has-artwork');
        img.addEventListener('load',ready,{once:true}); img.addEventListener('error',()=>img.remove(),{once:true});
        if(img.complete&&img.naturalWidth) ready();
      });
      this.updateClock(); this.syncMusic();
    }
    dispose() { clearInterval(this.clock); super.dispose(); }
  };
})();
