'use strict';

(() => {
  globalThis.TrainerJourney = class TrainerJourney {
    constructor(root, helpers) {
      Object.assign(this, helpers); this.root = root; this.icons = {}; this.sprites = {}; this.backs = {};
      this.updateGeneration = 0;
      this.storyCheckpoints = new Map();
      this.musicWanted = true;
      try { this.musicWanted = localStorage.getItem('pokebros-battle-music') !== 'off'; } catch {}
      this.sounds = new TrainerBattleAudio(() => this.active && !this.disposed && !document.hidden && !this.offline && navigator.onLine && this.musicWanted);
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      root.addEventListener('click', event => {
        const button = event.target.closest('[data-journey]');
        if (!button || button.disabled) return;
        const action = button.dataset.journey;
        if (action === 'refresh') void this.load();
        else if (action === 'music') this.toggleMusic();
        else if (action === 'start') void this.command('start');
        else if (action === 'forfeit') { this.confirmForfeit = !this.confirmForfeit; this.render(); }
        else if (action === 'cancel-forfeit') { this.confirmForfeit = false; this.render(); }
        else if (action === 'confirm-forfeit') void this.command('forfeit');
        else void this.command(action, Number(button.dataset.index));
      });
      this.reconnect = () => { this.offline = !navigator.onLine; if (this.offline) this.sounds.suspend(); this.syncMusic(); if (this.active) void this.load(); };
      this.motionChanged = () => { this.finishPresentation(); if (this.active) void this.present(this.data?.battle); };
      this.visibilityChanged = () => {
        if (document.hidden) { this.finishPresentation(); this.sounds.suspend(); }
        if (this.active) void this.present(this.data?.battle);
        this.syncMusic();
      };
      window.addEventListener('online', this.reconnect);
      window.addEventListener('offline', this.reconnect);
      this.motion.addEventListener('change', this.motionChanged);
      document.addEventListener('visibilitychange', this.visibilityChanged);
      this.activate();
    }
    activate() {
      this.active = true;
      this.syncMusic();
      clearInterval(this.poll);
      this.poll = setInterval(() => { if (!document.hidden && navigator.onLine) void this.load(true); }, this.page === 'battles' ? 2000 : 15000);
    }
    deactivate() {
      this.active = false; this.finishPresentation(); clearInterval(this.poll); this.syncMusic();
      clearTimeout(this.completionTimer); this.sounds.suspend();
      this.root.querySelectorAll('.journey-pokemon img').forEach(img => { img.parentElement.classList.remove('is-ready'); img.remove(); });
    }
    dispose() {
      this.disposed = true; this.deactivate();
      window.removeEventListener('online', this.reconnect); window.removeEventListener('offline', this.reconnect);
      this.motion.removeEventListener('change', this.motionChanged);
      document.removeEventListener('visibilitychange', this.visibilityChanged);
      if (this.music) { this.music.removeAttribute('src'); this.music.load(); }
      this.sounds.dispose();
    }
    canPlayMusic() {
      return this.active && !this.disposed && !this.offline && navigator.onLine && !document.hidden && this.musicWanted &&
        (this.starting || this.playing || this.data?.battle?.status === 'active');
    }
    musicTheme() {
      const battle = this.data?.battle;
      return !this.starting && battle?.status === 'won' && this.victoryBattle === battle.id ? 'dpp-victory-trainer' : battle?.music || 'dpp-rival';
    }
    playMusic(userGesture = false) {
      if (userGesture) this.musicBlocked = false;
      if (!this.canPlayMusic()) return;
      if (!this.music) {
        this.music = new Audio();
        this.music.loop = true; this.music.volume = 0.3;
        this.music.addEventListener('play', () => this.updateMusicButton());
        this.music.addEventListener('pause', () => this.updateMusicButton());
        this.music.addEventListener('error', () => { this.musicBlocked = true; this.updateMusicButton(); });
      }
      const theme = this.musicTheme();
      const source = theme === 'dpp-victory-trainer' ? '/portal/assets/battle/dpp-victory-trainer.mp3' : this.data?.battle?.musicUrl || `/portal/assets/battle/${encodeURIComponent(theme)}.mp3`;
      if (this.musicTrack !== theme || this.musicSource !== source) {
        // Reuse the element unlocked by the trainer's tap, including on phones.
        this.music.pause(); this.musicPending = null; this.musicBlocked = false;
        this.musicTrack = theme; this.musicSource = source; this.music.src = source;
      }
      if (this.musicBlocked || this.musicPending || !this.music.paused) return;
      const audio = this.music, pending = audio.play();
      this.musicPending = pending;
      pending.catch(() => { if (this.musicPending === pending) this.musicBlocked = true; }).finally(() => {
        // Changing tracks can reject the previous play request after this one starts.
        if (this.musicPending !== pending) return;
        this.musicPending = null;
        if (!this.canPlayMusic()) this.music.pause();
        this.updateMusicButton();
      });
    }
    restartMusic() {
      this.musicPending = null; this.musicBlocked = false; this.victoryBattle = null;
      if (this.music) { this.music.pause(); this.music.currentTime = 0; this.music.load(); }
      this.playMusic(true);
    }
    playVictoryMusic() {
      if (this.data?.battle?.status !== 'won') return;
      this.victoryBattle = this.data.battle.id;
      this.syncMusic();
    }
    syncMusic() {
      if (this.canPlayMusic()) this.playMusic();
      else this.music?.pause();
      this.updateMusicButton();
    }
    toggleMusic() {
      this.musicWanted = !this.musicWanted;
      try { localStorage.setItem('pokebros-battle-music', this.musicWanted ? 'on' : 'off'); } catch {}
      if (this.musicWanted) { this.unlockAudio(); this.playMusic(true); }
      else { this.music?.pause(); this.sounds.suspend(); }
      this.updateMusicButton();
    }
    updateMusicButton() {
      const button = this.root.querySelector('[data-journey="music"]');
      if (!button) return;
      const playing = this.musicWanted;
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', playing ? 'Mute battle sounds and music' : 'Play battle sounds and music');
      button.textContent = playing ? '♪ Sound on' : '♪ Sound off';
    }
    unlockAudio() {
      this.sounds.unlock();
      const battle = this.data?.battle;
      if (battle) {
        this.sounds.prepare([...battle.party, battle.opponent]);
        this.sounds.prepareMoves(battle.moves);
      }
    }
    rewardChime() { this.sounds.chime(); }
    checkpoint(phase, value) {
      const battle = this.data?.battle;
      if (!battle) return false;
      const key = `pokebros.battle-story:${this.account.id}:${battle.id}:${phase}`;
      if (value) { this.storyCheckpoints.set(key, true); try { localStorage.setItem(key, '1'); } catch {} }
      try { return this.storyCheckpoints.get(key) || localStorage.getItem(key) === '1'; } catch { return !!this.storyCheckpoints.get(key); }
    }
    storyPending() {
      const battle = this.data?.battle;
      return battle && (battle.status === 'active' && battle.revision === 0 && !this.checkpoint('intro') ||
        battle.status === 'won' && !this.checkpoint('rewards') || ['lost','draw'].includes(battle.status) && !this.checkpoint('loss'));
    }
    save(data) {
      if (this.disposed) return;
      this.data = data;
      PokeOffline.saveGame(this.account, this.page, data);
      if (data.collection) PokeOffline.save(this.account, data.collection);
      if (data.bag) PokeOffline.saveGame(this.account, 'bag', data.bag);
    }
    async load(quiet = false) {
      if (this.busy || this.playing || this.loading || this.disposed || !this.active) return;
      this.loading = true;
      const generation = this.updateGeneration;
      const previous = this.data?.battle || PokeOffline.game(this.account.id, this.page)?.battle;
      try {
        const [data] = await Promise.all([this.api(this.page),
          !Object.keys(this.icons).length && fetch('/portal/assets/pokemon-icons.json').then(r => r.json()).then(value => { this.icons = value; }).catch(() => {}),
          !Object.keys(this.sprites).length && fetch('/portal/assets/pokemon-idle.json').then(r => r.json()).then(value => { this.sprites = value; }).catch(() => {}),
          !Object.keys(this.backs).length && fetch('/portal/assets/pokemon-back.json').then(r => r.json()).then(value => { this.backs = value; }).catch(() => {}),
          !Object.keys(this.sounds.manifest).length && fetch('/portal/assets/pokemon-cries.json').then(r => r.json()).then(value => { this.sounds.manifest = value; }).catch(() => {}),
          !this.sounds.diamond && fetch('/portal/assets/battle/diamond/moves.json').then(r => r.ok ? r.json() : null).then(value => { this.sounds.diamond = value; }).catch(() => {}),
        ]);
        if (this.disposed || generation !== this.updateGeneration) return;
        const changed = JSON.stringify(this.data) !== JSON.stringify(data) || this.offline;
        this.offline = false; this.message = ''; this.save(data);
        // Loading the route must finish even while a scene is waiting for a human.
        if (!quiet || changed) void this.present(previous);
      } catch (error) {
        if (this.disposed || generation !== this.updateGeneration || error.code === 'forbidden') return;
        this.offline = !!error.network;
        this.data = PokeOffline.game(this.account.id, this.page) || this.data;
        this.message = error.message; void this.present(previous);
      } finally { this.loading = false; }
    }
    async command(type, index) {
      if (this.busy || this.playing || this.storyPending() || this.offline || !navigator.onLine || !this.active) return;
      const battle = this.data?.battle;
      this.updateGeneration++;
      // Start within the tap gesture so phone browsers can allow audio.
      this.unlockAudio();
      if (type === 'start') { this.starting = true; this.restartMusic(); }
      this.busy = true; this.message = ''; this.confirmForfeit = false;
      this.root.querySelectorAll('[data-journey]').forEach(button => { button.disabled = true; });
      try {
        const result = await this.api(this.page === 'battles' ? 'battles/turn' : `missions/rival/${type === 'start' ? 'start' : 'turn'}`, 'POST', {
          expectedAccount: this.account.id, ...(type === 'start' ? {} : { battleId: battle.id, revision: battle.revision, type,
            ...(['move','switch'].includes(type) ? { index } : {}) }),
        });
        if (this.disposed) return;
        this.save(result); this.offline = false;
      } catch (error) {
        if (this.disposed || error.code === 'forbidden') return;
        this.message = error.message; this.offline = !!error.network;
      } finally {
        this.busy = false; this.starting = false;
        if (!this.disposed) {
          if (this.active && type === 'start') window.scrollTo({ top: 0, behavior: 'instant' });
          await this.present(battle);
          this.root.querySelector('[data-battle-announcement]')?.focus({ preventScroll: true });
          if (this.active && (type === 'start' || battle?.status === 'active' && this.data?.battle?.status !== 'active')) window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
    }
    finishPresentation() {
      this.scene?.cancel(); this.scene = null; this.playing = false; this.presentingBattle = null;
    }
    async present(previous) {
      const battle = this.data?.battle, playback = battle?.playback;
      const key = battle && `pokebros.battle-seen:${this.account.id}:${battle.id}`;
      let seen = -1;
      try { seen = Number(sessionStorage.getItem(key) ?? -1); } catch {}
      const opening = battle?.status === 'active' && battle.revision === 0 && !this.checkpoint('intro');
      const victory = battle?.status === 'won' && !this.checkpoint('rewards');
      const loss = ['lost','draw'].includes(battle?.status) && !this.checkpoint('loss');
      const nextTurn = previous?.id === battle?.id && playback?.fromRevision === previous?.revision && battle?.revision > previous?.revision && seen < battle.revision;
      if (!battle || !this.active || this.disposed || document.hidden || (!opening && !nextTurn && !victory && !loss)) { this.render(); return; }
      try { sessionStorage.setItem(key, String(battle.revision)); } catch {}
      this.playing = true;
      // A resumed victory skips the final turn; select its theme before rendering.
      if (victory && !nextTurn) this.victoryBattle = battle.id;
      const initial = (opening || nextTurn) && playback ? playback.initial : { player: battle.party.find(pokemon => pokemon.active) || battle.party[0], enemy: battle.opponent };
      const teams = structuredClone((opening || nextTurn) && (playback?.teams || (nextTurn && previous.teams)) || battle.teams || { player: battle.party, enemy: [battle.opponent] });
      if (opening) for (const team of Object.values(teams)) {
        for (const pokemon of team) { pokemon.active = false; pokemon.summoned = false; }
      }
      this.presentingBattle = { ...battle, status: 'active', turn: opening ? 1 : nextTurn ? previous.turn : battle.turn,
        log: opening ? [] : nextTurn ? previous.log : battle.log,
        teams, opponent: initial.enemy, party: battle.party.map(pokemon => ({ ...pokemon, ...teams.player.find(member => member.id === pokemon.id), ...(pokemon.id === initial.player.id ? initial.player : {}), active: pokemon.id === initial.player.id })) };
      this.render();
      const scene = this.scene = new TrainerBattleScene(this, { initial, teams, events: (opening || nextTurn) ? playback?.events || [] : [] }, opening);
      this.sounds.prepare([...battle.party, battle.opponent, ...scene.playback.events.map(event => event.pokemon)]);
      this.sounds.prepareMoves([...battle.moves || [], ...scene.playback.events.filter(event => event.kind === 'move').map(event => event.move)]);
      try { await scene.play(); }
      catch { this.message = 'The battle is saved. Refresh to continue the scene.'; }
      finally {
        if (this.scene === scene) {
          this.finishPresentation(); this.render();
          this.root.querySelector('[data-battle-announcement]')?.focus({ preventScroll: true });
        }
      }
    }
    art(pokemon, back = false) {
      const rear = back && this.backs[pokemon.species];
      const index = this.icons[pokemon.species] || 0, sprite = rear || this.sprites[pokemon.species];
      const file = pokemon.gender === 'F' && sprite?.female ? sprite.female : sprite?.file;
      return `<span class="journey-pokemon ${pokemon.hp === 0 ? 'is-fainted' : ''}" role="img" aria-label="${this.escape(pokemon.name)}"><span class="dex-sprite" style="background-position:-${index % 12 * 40}px -${Math.floor(index / 12) * 30}px"></span>${file && !document.hidden && !this.motion.matches && pokemon.hp !== 0 ? `<img src="/portal/assets/pokemon-${rear ? 'back' : 'idle'}/${this.escape(file)}" alt="">` : ''}</span>`;
    }
    teamSlot(pokemon, slot, side) {
      const state = !pokemon ? 'empty' : pokemon.fainted || pokemon.hp === 0 ? 'fainted' : pokemon.active ? 'active' : pokemon.summoned ? 'inactive' : 'unrevealed';
      const descriptions = { empty: 'Empty slot', fainted: 'Fainted', active: 'Active', inactive: 'Summoned, resting', unrevealed: 'Not summoned' };
      const name = pokemon && (side === 'player' || state !== 'unrevealed') ? `${pokemon.name}: ` : '';
      const label = this.escape(`Slot ${slot + 1}: ${name}${descriptions[state]}`);
      return `<li class="battle-team-slot is-${state}" data-team-slot="${slot}" data-state="${state}" aria-label="${label}" title="${label}"><span aria-hidden="true">${state === 'empty' ? '<span class="battle-team-empty"></span>' : state === 'unrevealed' ? `<span class="battle-team-ball">${PokeItemArt.html('pokeball')}</span>` : this.art(pokemon.fainted ? { ...pokemon, hp: 0 } : pokemon)}</span></li>`;
    }
    team(battle, side) {
      const members = battle.teams?.[side] || (side === 'player' ? battle.party : [battle.opponent]);
      return `<div class="battle-team ${side}" data-battle-team="${side}"><span class="battle-team-label">${side === 'player' ? 'You' : this.escape(battle.casual ? battle.rivalName : 'Rival')}</span><ol aria-label="${side === 'player' ? 'Your' : 'Opponent’s'} team">${Array.from({ length: 6 }, (_, slot) => this.teamSlot(members[slot], slot, side)).join('')}</ol></div>`;
    }
    bindImages() {
      this.root.querySelectorAll('.journey-pokemon img').forEach(img => {
        const ready = () => img.parentElement.classList.add('is-ready');
        img.addEventListener('load', ready, { once: true });
        img.addEventListener('error', () => img.remove(), { once: true });
        if (img.complete && img.naturalWidth) ready();
      });
      this.root.querySelectorAll('.mission-portrait img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
    }
    bag() {
      const { escape, icon } = this;
      const owned = this.data.items.filter(item => item.quantity > 0);
      return `<article class="bag-wallet"><span class="bag-coin" aria-hidden="true">${icon('coin')}</span><div><span>Pokécoins</span><strong data-coin-balance>${this.data.coins ?? '—'}</strong></div><p>Earn coins by completing missions.</p></article>
        <div class="bag-grid">${owned.map(item => `<article class="bag-item"><div class="bag-art" aria-hidden="true">${PokeItemArt.html(item.id)}</div><div class="bag-item-copy"><h2>${escape(item.name)}</h2><p>${escape(item.description)}</p></div><strong class="bag-quantity" aria-label="${item.quantity} ${escape(item.name)}">×${item.quantity}</strong></article>`).join('') || '<p class="journey-note">Your bag is empty.</p>'}</div>
        <p class="journey-note">Open a Pokémon in My party or Pokébox and tap Use item to heal it or give it a held item. ${this.data.services?.mart ? 'Visit the Poké Mart to buy supplies or sell spare items.' : 'The Poké Mart unlocks after your admin finishes Chapter 4.'} Your starting supplies are 5 Potions, 10 Poké Balls and 10 Pokécoins, once per adventure.</p>`;
    }
    mission() {
      const { mission, battle, level } = this.data, { escape, icon } = this;
      const completed = mission.status === 'completed', locked = mission.status === 'locked';
      if (this.presentingBattle || battle?.status === 'active' || this.storyPending()) return this.battle();
      const avatar = mission.rival.artwork?.avatar?.url;
      const finishing = completed && this.checkpoint('rewards') && !this.checkpoint('checked');
      const note = locked ? 'Unlocks after the rival chooses a starter in Chapter 2.' : mission.needsStarter ? 'Choose your starter to begin.' : mission.needsHealing ? 'Revive a party member before battling.' : battle?.status === 'lost' ? battle.outcome?.wiped ? `Your party was wiped and has been fully healed and cured. ${battle.outcome.coins.amount < 0 ? 'Lost 1 Pokécoin.' : 'No Pokécoins to lose.'} Balance: ${this.data.bag.coins}.` : 'Battle ended. Remaining HP and status conditions are saved. Heal your team or try again.' : '';
      return `<article class="mission-card ${completed ? 'mission-complete' : ''} ${finishing ? 'mission-just-completed' : ''}">
        <div class="mission-card-top"><span class="chapter-kicker">Mission 01</span><span class="mission-state" ${finishing ? 'role="status"' : ''}>${icon(completed ? 'check' : locked ? 'lock' : 'target')}${completed ? 'Completed' : locked ? 'Locked' : 'Ready'}</span></div>
        <div class="mission-intro"><span class="mission-portrait">${icon('user')}${avatar ? `<img src="${escape(avatar)}" alt="">` : ''}</span><div><h2>${escape(mission.title)}</h2><p>Defeat ${escape(mission.rival.name)}${mission.partner ? ` and ${escape(mission.partner.name)}` : ''}.</p></div>${mission.partner ? this.art(mission.partner) : ''}</div>
        <div class="mission-card-bottom"><span class="mission-reward">${icon('bolt')}${completed ? `Team level ${level}` : level >= 100 ? '+5 Pokécoins' : '+1 team level · 5 Pokécoins'}</span>${completed ? '<a class="button secondary" href="/party">View team</a>' : `<button class="button" data-journey="start" ${!mission.canStart || this.offline || this.busy ? 'disabled' : ''}>${icon('impact')}${battle?.status === 'lost' ? 'Try again' : 'Battle'}</button>`}</div>
        ${note && !completed ? `<p class="mission-note">${note}</p>` : ''}
        ${!completed ? '<details class="mission-rules"><summary>Battle rules</summary><p>HP and status carry between battles; PP refills each attempt. Win once for +1 team level (max. 100) and 5 Pokécoins. A wipe heals and cures your party and costs 1 coin (minimum balance 0). Used items stay spent. Retry after a loss; no replay after winning.</p></details>' : ''}
      </article>`;
    }
    health(pokemon, side) {
      const condition = PokemonSummary.condition(pokemon), ratio = Math.max(0, pokemon.hp / pokemon.maxHp * 100);
      return `<div class="battle-health ${side}"><div><strong>${this.escape(pokemon.name)}</strong><span>Lv. ${pokemon.level}</span></div><span class="team-hp-track ${ratio <= 20 ? 'hp-low' : ratio <= 50 ? 'hp-mid' : ''}" role="meter" aria-label="${this.escape(pokemon.name)} HP" aria-valuemin="0" aria-valuemax="${pokemon.maxHp}" aria-valuenow="${pokemon.hp}"><span style="width:${ratio}%"></span></span><small><span><span data-battle-hp>${pokemon.hp}</span> / ${pokemon.maxHp} HP</span> <span class="condition condition-${condition[0]}">${condition[1]}</span></small></div>`;
    }
    trainerArt(battle, side) {
      const trainer = battle.trainers?.[side], image = trainer?.artwork?.[side === 'player' ? 'back' : 'front']?.url;
      return `<div class="battle-trainer ${side}"><span class="battle-trainer-fallback" aria-hidden="true">${this.icon('user')}</span>${image ? `<img src="${this.escape(image)}" alt="${this.escape(trainer.name)} · ${side === 'player' ? 'back' : 'front'} view">` : ''}<span>${this.escape(trainer?.name || (side === 'player' ? this.account.gamertag : battle.rivalName))}</span></div>`;
    }
    battle() {
      const battle = this.presentingBattle || this.data.battle, { bag } = this.data, { escape } = this, player = battle.party.find(pokemon => pokemon.active) || battle.party[0];
      const disabled = this.offline || !navigator.onLine || this.busy || this.playing || this.storyPending() || battle.waiting, potions = bag.items.find(item => item.id === 'potion').quantity;
      const pendingIntro = this.data.battle.status === 'active' && this.data.battle.revision === 0 && !this.checkpoint('intro');
      return `<section class="rival-battle ${pendingIntro ? 'battle-intro battle-conversation' : ''}" aria-label="${battle.casual ? 'Trainer battle' : 'Rival battle'}"><div class="battle-top"><span>${escape(battle.rivalName)} · ${battle.casual ? battle.kind === 'live' ? 'Live battle' : 'CPU battle' : 'Rival battle'}</span><div class="battle-top-tools"><span>Turn ${battle.turn}</span><button class="battle-music" data-journey="music" type="button" aria-pressed="false" aria-label="Play battle sounds and music">Sound off</button></div></div>${this.team(battle, 'enemy')}<div class="battle-arena">${this.trainerArt(battle, 'enemy')}${this.trainerArt(battle, 'player')}${this.health(battle.opponent, 'enemy')}<div class="battle-figure enemy">${this.art(battle.opponent)}</div><div class="battle-figure player">${this.art(player, true)}</div>${this.health(player, 'player')}</div>${this.team(battle, 'player')}<div class="battle-announcement" tabindex="-1" data-battle-announcement role="status">${escape(this.playing ? 'The battle is unfolding…' : battle.waiting ? 'Waiting for your bro to choose…' : battle.forceSwitch ? 'Your Pokémon fainted. Choose another partner.' : 'Choose your move.')}</div><div class="battle-moves" aria-label="Choose a move">${battle.moves.map(move => `<button type="button" data-journey="move" data-index="${move.index}" ${disabled || move.disabled ? 'disabled' : ''}><strong>${escape(move.name)}</strong>${PokemonSummary.movePills({ ...move, pp: move.pp ?? '∞', maxPp: move.maxPp ?? undefined }, this)}</button>`).join('')}</div><div class="battle-tools">${battle.itemsAllowed === false ? '<span class="battle-no-items">Held items only</span>' : `<button class="button secondary" data-journey="potion" ${disabled || !battle.canPotion || !potions ? 'disabled' : ''}>${PokeItemArt.html('potion')}Potion <span>×${potions}</span></button>`}<button class="text-button" data-journey="forfeit" ${this.offline || this.busy || this.playing || this.storyPending() ? 'disabled' : ''}>Leave battle</button></div>${this.confirmForfeit ? battle.casual ? '<div class="battle-forfeit"><p>Forfeit this match? This counts as a loss and costs 1 Pokécoin (minimum balance 0). Saved team health and held items are unchanged.</p><button class="button secondary" data-journey="cancel-forfeit">Keep battling</button><button class="text-button" data-journey="confirm-forfeit">Forfeit match</button></div>' : '<div class="battle-forfeit"><p>Leave this attempt? HP and status will be saved. This does not heal your team or cost a coin. Used Potions stay spent.</p><button class="button secondary" data-journey="cancel-forfeit">Keep battling</button><button class="text-button" data-journey="confirm-forfeit">Leave this attempt</button></div>' : ''}<div class="battle-switches" aria-label="Switch Pokémon">${battle.party.map(pokemon => `<button data-journey="switch" data-index="${pokemon.index}" ${disabled || pokemon.active || pokemon.fainted || battle.trapped && !battle.forceSwitch ? 'disabled' : ''}>${this.art(pokemon)}<span><strong>${escape(pokemon.name)}</strong><small>${pokemon.active ? 'Active · ' : ''}${pokemon.hp} / ${pokemon.maxHp} HP</small></span></button>`).join('')}</div><details class="battle-log"><summary>Battle log</summary><ol>${battle.log.map(line => `<li>${escape(line)}</li>`).join('')}</ol></details>${battle.deadline ? '<p class="battle-clock">Time to choose: <span data-battle-deadline></span> · Missing the deadline forfeits; if neither player chooses, the match is a draw.</p>' : ''}<p class="journey-note">Turns save automatically. Return here to resume. Poké Balls cannot catch another trainer’s Pokémon.</p></section>`;
    }
    render() {
      if (!this.active || this.disposed) return;
      if (this.scene && this.playing) { this.syncMusic(); return; }
      const bag = this.page === 'bag';
      this.root.innerHTML = `<div class="team-heading"><div><h1>${bag ? 'Your bag' : 'Missions'}</h1><p>${bag ? 'Supplies for the adventure.' : 'Take the next step in your story.'}</p></div><div class="shop-heading-actions">${bag && this.data?.services?.mart ? `<a class="button secondary" href="/shop">${this.icon('bag')}Poké Mart</a>` : ''}<button class="icon-button" data-journey="refresh" aria-label="Refresh ${this.page}" title="Refresh">${this.icon('refresh')}</button></div></div>${this.offline ? '<p class="offline-banner" role="status">Offline · showing saved progress. Reconnect to battle.</p>' : ''}${this.message && !this.offline ? `<p class="notice error" role="alert">${this.escape(this.message)}</p>` : ''}${this.data ? bag ? this.bag() : this.mission() : '<p class="journey-note">Connect and refresh to load your progress.</p>'}${TrainerAdventure.navigation({ route: '/' + this.page, icon: this.icon })}`;
      this.bindImages();
      this.root.querySelectorAll('.battle-trainer img').forEach(img => {
        const ready = () => img.parentElement.classList.add('has-artwork');
        img.addEventListener('load', ready, { once: true });
        img.addEventListener('error', () => img.remove(), { once: true });
        if (img.complete && img.naturalWidth) ready();
      });
      clearTimeout(this.completionTimer);
      const card = this.root.querySelector('.mission-just-completed');
      if (card) this.completionTimer = setTimeout(() => {
        if (this.active && card.isConnected) { this.checkpoint('checked', true); card.classList.remove('mission-just-completed'); }
      }, this.motion.matches ? 100 : 1300);
      this.syncMusic();
    }
  };
})();
