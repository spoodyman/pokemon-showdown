'use strict';

// Independent DOM renderer for the bundled Showdown simulator's ordered events.
// Ballistic summon/contact/projectile patterns follow Showdown's CC0 animations.
// See assets/battle-SOURCES.txt for the local effect assets and source attribution.
(() => {
  const colors = { Fire: '#ff983e', Water: '#70cfff', Grass: '#a4e96b', Electric: '#ffe76a', Psychic: '#ed8bff', Ice: '#b9f7ff', Poison: '#c590ff', Ghost: '#a493e8', Dark: '#9b87bf', Fighting: '#ffad80', Ground: '#d3ab6b', Rock: '#d3bc92', Bug: '#c0df76', Steel: '#d5e3ef', Dragon: '#a4a2ff', Flying: '#cdefff', Normal: '#f6e8c7' };
  const effects = { Fire: 'fireball', Water: 'waterwisp', Grass: 'leaf1', Electric: 'electroball', Psychic: 'purplewisp', Ice: 'iceball', Poison: 'purplewisp', Ghost: 'shadowball', Dark: 'shadowball' };
  const stats = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', accuracy: 'Accuracy', evasion: 'Evasion' };
  globalThis.TrainerBattleScene = class TrainerBattleScene {
    constructor(journey, playback, opening) {
      Object.assign(this, { journey, playback, opening });
      this.root = journey.root.querySelector('.rival-battle');
      this.arena = this.root.querySelector('.battle-arena');
      this.abort = new AbortController(); this.animations = new Set();
      this.shown = structuredClone(playback.initial);
      this.teams = structuredClone(playback.teams);
    }
    get reduced() { return this.journey.motion.matches; }
    check() { if (this.abort.signal.aborted) throw new DOMException('Playback cancelled', 'AbortError'); }
    cancel() { this.abort.abort(); this.journey.sounds.stop(); for (const animation of this.animations) animation.cancel(); this.arena.querySelectorAll('.battle-fx,.battle-stat-effect').forEach(node => node.remove()); }
    async wait(ms) {
      this.check();
      await new Promise((resolve, reject) => {
        const finish = () => { this.abort.signal.removeEventListener('abort', cancel); resolve(); };
        const timer = setTimeout(finish, ms);
        const cancel = () => { clearTimeout(timer); reject(new DOMException('Playback cancelled', 'AbortError')); };
        this.abort.signal.addEventListener('abort', cancel, { once: true });
      });
      this.check();
    }
    async animate(node, frames, duration, options = {}) {
      this.check(); if (!node) return;
      const animation = node.animate(frames, { duration: this.reduced ? Math.min(duration, 100) : duration, easing: 'ease-out', ...options });
      this.animations.add(animation);
      try { await animation.finished; } catch (error) { if (!this.abort.signal.aborted) throw error; }
      finally { this.animations.delete(animation); }
      this.check();
    }
    async tween(duration, draw) {
      this.check(); draw(0);
      await new Promise((resolve, reject) => {
        const start = performance.now();
        let frame;
        const cancel = () => { cancelAnimationFrame(frame); reject(new DOMException('Playback cancelled', 'AbortError')); };
        const tick = now => {
          const progress = Math.min(1, (now - start) / duration);
          draw(progress);
          if (progress < 1) frame = requestAnimationFrame(tick);
          else { this.abort.signal.removeEventListener('abort', cancel); resolve(); }
        };
        this.abort.signal.addEventListener('abort', cancel, { once: true });
        frame = requestAnimationFrame(tick);
      });
      this.check();
    }
    announce(text, event) {
      if (!text) return;
      this.announcedAt = performance.now(); this.announcedText = text;
      const node = this.root.querySelector('[data-battle-announcement]'); node.textContent = text;
      this.root.dataset.playbackEvent = event?.kind || 'intro';
      if (event) this.root.dispatchEvent(new CustomEvent('battleplayback', { detail: { ...event } }));
    }
    async holdText() {
      // Reduced motion changes movement, never the time available to read.
      const duration = Math.min(3200, Math.max(1800, 700 + (this.announcedText?.length || 0) * 35));
      const remaining = duration - (performance.now() - this.announcedAt);
      if (remaining > 0) await this.wait(remaining);
    }
    chat(body, phase, reward = false) {
      const { escape, icon } = this.journey, trainer = this.journey.data.battle.trainers?.enemy;
      const avatar = trainer?.artwork?.avatar?.url;
      const loss = phase === 'loss', summary = reward || loss;
      const title = loss && this.journey.data.battle.status === 'draw' ? 'Gelijkspel' : loss ? this.journey.data.battle.outcome?.wiped ? 'Gevecht verloren' : 'Poging afgelopen' : reward ? 'Beloning verdiend!' : trainer?.name || this.journey.data.battle.rivalName;
      this.root.classList.add('battle-conversation');
      this.root.dataset.battlePhase = phase;
      this.root.querySelector('[data-battle-announcement]').innerHTML = `<div class="battle-chat">
        <span class="mission-portrait" aria-hidden="true">${icon(loss ? 'coin' : reward ? 'bolt' : 'user')}${!summary && avatar ? `<img src="${escape(avatar)}" alt="">` : ''}</span>
        <div class="battle-chat-copy" lang="nl"><strong>${escape(title)}</strong>${body}</div>
        <button type="button" class="button" data-battle-continue disabled>${summary ? this.journey.data.battle.casual ? 'Back to battles' : 'Back to missions' : 'Continue'}${icon('arrow')}</button></div>`;
      this.journey.bindImages();
    }
    async continueChat(phase) {
      this.check();
      this.root.removeAttribute('aria-busy');
      const button = this.root.querySelector('[data-battle-continue]');
      button.disabled = false;
      button.focus({ preventScroll: true });
      const bottomBar = this.journey.root.querySelector('.trainer-tabs');
      if (bottomBar && button.getBoundingClientRect().bottom > bottomBar.getBoundingClientRect().top) {
        button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      }
      await new Promise((resolve, reject) => {
        const cancel = () => { button.removeEventListener('click', next); reject(new DOMException('Playback cancelled', 'AbortError')); };
        const next = () => {
          button.disabled = true;
          this.abort.signal.removeEventListener('abort', cancel);
          this.journey.unlockAudio(); this.journey.playMusic(true);
          resolve();
        };
        button.addEventListener('click', next, { once: true });
        this.abort.signal.addEventListener('abort', cancel, { once: true });
      });
      this.check(); this.journey.checkpoint(phase, true);
      this.root.setAttribute('aria-busy', 'true');
    }
    closeChat() {
      this.root.classList.remove('battle-conversation');
      delete this.root.dataset.battlePhase;
    }
    figure(side) { return this.arena.querySelector(`.battle-figure.${side}`); }
    updateTeam(side, pokemon) {
      const team = this.teams[side], slot = team.findIndex(member => member.id === pokemon.id);
      if (slot < 0) return;
      if (pokemon.active) for (const member of team) {
        if (member.id !== pokemon.id && member.active) this.updateTeam(side, { ...member, active: false });
      }
      team[slot] = { ...team[slot], ...pokemon, summoned: team[slot].summoned || pokemon.summoned || pokemon.active };
      const node = this.root.querySelector(`[data-battle-team="${side}"] [data-team-slot="${slot}"]`);
      // HP/status events do not restart a tiny idle animation that has not changed.
      const template = document.createElement('template'); template.innerHTML = this.journey.teamSlot(team[slot], slot, side);
      const next = template.content.firstElementChild;
      if (node && (node.dataset.state !== next.dataset.state || node.getAttribute('aria-label') !== next.getAttribute('aria-label') || node.querySelector('img')?.getAttribute('src') !== next.querySelector('img')?.getAttribute('src'))) {
        node.replaceWith(next); this.journey.bindImages();
      }
    }
    point(side) {
      const a = this.arena.getBoundingClientRect(), r = this.figure(side).getBoundingClientRect();
      return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2 };
    }
    async effect(file, start, end, { duration = 450, delay = 0, size = 64, arc = false, color } = {}) {
      if (this.reduced) return;
      await this.wait(delay);
      const ball = file === 'pokeball';
      const node = document.createElement(file && !ball ? 'img' : 'span'); node.className = `battle-fx ${ball ? 'battle-item-fx' : file ? '' : 'battle-ring'}`;
      node.setAttribute('aria-hidden', 'true');
      if (ball) node.innerHTML = PokeItemArt.html('pokeball');
      else if (file) { node.src = `/portal/assets/battle/fx/${file}.png`; node.alt = ''; }
      node.style.cssText = `left:0;top:0;width:${size}px;height:${size}px;--effect-color:${color || '#fff5c5'}`;
      this.arena.append(node);
      const transform = (p, scale = 1, rotate = 0) => `translate(${p.x - size / 2}px,${p.y - size / 2}px) scale(${scale}) rotate(${rotate}deg)`;
      const frames = [{ transform: transform(start, file === 'pokeball' ? .8 : .4), opacity: .9 },
        ...(arc ? [{ transform: transform({ x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - 50 }, 1, 150), opacity: 1, offset: .5 }] : []),
        { transform: transform(end, file === 'pokeball' ? 1 : 1.3, file === 'pokeball' ? 300 : 0), opacity: file === 'pokeball' ? 1 : 0 }];
      try { await this.animate(node, frames, duration, { easing: 'linear' }); } finally { node.remove(); }
    }
    async health(side, pokemon, animate = true) {
      const previous = this.shown[side]; this.shown[side] = { ...pokemon };
      const old = this.arena.querySelector(`.battle-health.${side}`);
      const changing = animate && previous && previous.hp !== pokemon.hp;
      old.outerHTML = this.journey.health(changing ? { ...pokemon, hp: previous.hp, status: previous.status } : pokemon, side);
      const panel = this.arena.querySelector(`.battle-health.${side}`); panel.style.visibility = 'visible';
      if (changing) {
        const meter = panel.querySelector('[role="meter"]'), fill = meter.firstElementChild, number = panel.querySelector('[data-battle-hp]');
        const duration = this.reduced ? 300 : 1100 + 900 * Math.min(1, Math.abs(previous.hp - pokemon.hp) / pokemon.maxHp);
        await this.tween(duration, progress => {
          const hp = previous.hp + (pokemon.hp - previous.hp) * progress, ratio = hp / pokemon.maxHp * 100;
          const displayed = Math.round(hp);
          fill.style.width = `${ratio}%`;
          meter.setAttribute('aria-valuenow', String(displayed));
          meter.classList.toggle('hp-low', ratio <= 20); meter.classList.toggle('hp-mid', ratio > 20 && ratio <= 50);
          number.textContent = String(displayed);
        });
        panel.outerHTML = this.journey.health(pokemon, side);
      }
      this.updateTeam(side, pokemon);
    }
    async statChange(event) {
      if (event.stages === 0) return; // A stat at its limit did not change.
      const up = event.kind === 'boost', node = document.createElement('div');
      node.className = `battle-stat-effect ${up ? 'stat-up' : 'stat-down'}`; node.setAttribute('aria-hidden', 'true');
      const amount = Math.min(6, Math.max(1, Math.abs(event.stages) || 1));
      const label = document.createElement('span'); label.className = 'battle-stat-label';
      label.textContent = `${stats[event.stat] || 'Stat'} ${up ? '+' : '−'}${amount}`;
      node.append(label);
      const arrows = [20, 50, 80].map(left => {
        const arrow = document.createElement('span'); arrow.className = 'battle-stat-arrow';
        arrow.textContent = up ? '↑' : '↓'; arrow.style.left = `${left}%`; node.append(arrow); return arrow;
      });
      this.figure(event.side).append(node);
      try {
        await Promise.all([
          this.journey.sounds.statChange(up, this.abort.signal),
          this.reduced ? this.wait(1100) : Promise.all([
            ...arrows.map((arrow, index) => this.animate(arrow, [
              { transform: `translate(-50%,${up ? 26 : -26}px)`, opacity: 0 },
              { opacity: 1, offset: .25 },
              { transform: `translate(-50%,${up ? -30 : 30}px)`, opacity: 0 },
            ], 950, { delay: index * 90, easing: 'ease-in-out' })),
            this.animate(this.figure(event.side), [{ filter: 'brightness(1)' },
              { filter: `brightness(1.3) drop-shadow(0 0 14px ${up ? '#7bddd1' : '#b88af1'})`, offset: .45 }, { filter: 'brightness(1)' }], 1100),
          ]),
        ]);
        await this.holdText();
      } finally { node.remove(); }
    }
    async summon(side, pokemon, initial = false) {
      const figure = this.figure(side), before = this.shown[side];
      const recalling = !initial && before?.hp > 0;
      if (recalling) {
        this.announce(`Come back, ${before.name}!`);
        await this.animate(figure, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.08)', opacity: 0, filter: 'brightness(3)' }], 250);
      }
      // Animation styles revert when recall finishes. Hide the sprite before
      // waiting for its dialogue, and keep it hidden until the next ball opens.
      figure.style.visibility = 'hidden';
      this.arena.querySelector(`.battle-health.${side}`).style.visibility = 'hidden';
      if (recalling) {
        this.updateTeam(side, { ...before, active: false });
        await this.holdText();
      }
      figure.innerHTML = this.journey.art(pokemon, side === 'player'); this.journey.bindImages();
      this.announce(side === 'enemy' ? `${this.journey.data.battle.rivalName} sent out ${pokemon.name}!` : `Go, ${pokemon.name}!`);
      const trainer = this.arena.querySelector(`.battle-trainer.${side}`);
      const end = this.point(side), field = this.arena.getBoundingClientRect(), person = trainer.getBoundingClientRect();
      const start = initial ? { x: person.left - field.left + person.width * (side === 'player' ? .7 : .3), y: person.top - field.top + person.height * .45 } :
        { x: side === 'player' ? -15 : this.arena.clientWidth + 15, y: side === 'player' ? this.arena.clientHeight * .8 : 30 };
      await Promise.all([
        this.journey.sounds.throwBall(this.abort.signal),
        this.effect('pokeball', start, end, { arc: true, size: 32, duration: 450 }),
        initial ? this.animate(trainer, [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${side === 'player' ? '-' : ''}140%)`, opacity: 0 }], 450, { fill: 'forwards' }) : Promise.resolve(),
      ]);
      figure.style.visibility = 'visible';
      await Promise.all([
        this.journey.sounds.openBall(this.abort.signal),
        this.journey.sounds.cry(pokemon, this.abort.signal),
        this.effect(null, end, end, { size: 120, color: '#fff2a5' }),
        this.animate(figure, [{ transform: 'scale(.05)', opacity: 0, filter: 'brightness(3)' }, { transform: 'scale(1.08)', opacity: 1, filter: 'brightness(1.5)', offset: .75 }, { transform: 'scale(1)', opacity: 1, filter: 'brightness(1)' }], 450),
        this.health(side, pokemon, false),
      ]);
      await this.holdText();
    }
    async intro() {
      const trainers = this.journey.data.battle.trainers;
      this.root.classList.add('battle-intro');
      this.announce(`${trainers?.enemy.name || this.journey.data.battle.rivalName} challenges you!`);
      await Promise.all(['player','enemy'].map(side => this.animate(this.arena.querySelector(`.battle-trainer.${side}`), [
        { transform: `translateX(${side === 'player' ? '-' : ''}100%)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 },
      ], 550, { fill: 'forwards' })));
      await this.holdText();
      this.chat(`<p>${this.journey.escape(this.journey.data.battle.story?.intro || 'Laat zien wat jij en je Pokémon kunnen!')}</p>`, 'intro');
      await this.continueChat('intro');
      this.closeChat();
      await this.summon('enemy', this.playback.initial.enemy, true);
      await this.summon('player', this.playback.initial.player, true);
      this.root.classList.remove('battle-intro');
    }
    async returnOpponent(text) {
      this.root.classList.add('battle-outro', 'battle-conversation');
      const trainer = this.arena.querySelector('.battle-trainer.enemy');
      trainer.getAnimations().forEach(animation => animation.cancel());
      this.arena.querySelector('.battle-health.enemy').style.visibility = 'hidden';
      this.figure('enemy').style.visibility = 'hidden';
      this.announce(text);
      await this.animate(trainer, [{ transform: 'translateX(140%)', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], 650, { fill: 'forwards' });
      await this.holdText();
    }
    async loss() {
      const { battle } = this.journey.data, { icon } = this.journey;
      const outcome = battle.outcome, coins = outcome?.coins;
      if (battle.casual) {
        await this.returnOpponent(battle.status === 'draw' ? 'Draw!' : `${battle.rivalName} won!`);
        this.chat(`<div class="battle-coin-reward ${coins?.amount < 0 ? 'battle-coin-loss' : ''}">${icon('coin')}<span>Pokécoins <small>Saldo: ${coins?.from ?? 0} → ${coins?.to ?? 0}</small></span><strong>${coins?.amount < 0 ? '−1' : '0'}</strong></div><p class="battle-reward-note">${battle.status === 'draw' ? 'Gelijkspel. Er zijn geen munten gewonnen of verloren.' : coins?.amount < 0 ? 'Je hebt 1 Pokécoin verloren.' : 'Je saldo was al 0; je verliest geen munten.'}</p><p class="battle-reward-note">Je opgeslagen levels, HP, status, PP en vastgehouden items blijven behouden. Gebruikte drankjes blijven verbruikt.</p>`, 'loss');
        await this.continueChat('loss'); return;
      }
      await this.returnOpponent(outcome?.wiped ? `${battle.rivalName} won!` : 'Battle ended.');
      this.chat(`${coins ? `<div class="battle-coin-reward ${coins.amount < 0 ? 'battle-coin-loss' : ''}" data-battle-loss-coins>${icon('coin')}<span>Pokécoins <small>Saldo: ${coins.from} → ${coins.to}</small></span><strong>${coins.amount < 0 ? `−${Math.abs(coins.amount)}` : '0'}</strong></div>` : ''}
        ${outcome && (!outcome.wiped || coins?.amount === 0) ? `<p class="battle-reward-note">${outcome.wiped ? 'Geen Pokécoins verloren: je saldo was al 0.' : 'Geen Pokécoins verloren.'}</p>` : ''}
        ${outcome ? `<p class="battle-reward-note">${outcome.wiped ? 'Je party is volledig genezen en alle statusproblemen zijn verholpen.' : 'Je resterende HP en statusproblemen zijn opgeslagen.'} Je kunt deze missie opnieuw proberen.</p>` : '<p class="battle-reward-note">Je kunt deze missie opnieuw proberen.</p>'}`, 'loss');
      await this.continueChat('loss');
    }
    async victory() {
      const { battle } = this.journey.data, { escape } = this.journey;
      this.journey.playVictoryMusic();
      await this.returnOpponent('You won!');
      if (!this.journey.checkpoint('defeat')) {
        this.chat(`<p>${escape(battle.story?.defeat || 'Goed gevochten! Jullie hebben deze overwinning verdiend.')}</p>`, 'defeat');
        await this.continueChat('defeat');
      }
      const rewards = battle.rewards, level = rewards?.level;
      const gain = level ? level.to - level.from : 0;
      this.chat(`${level ? `<p>${gain > 0 ? 'Je hele team is sterker geworden!' : 'Je team heeft het maximale level bereikt.'}</p>
        <div class="battle-level-reward"><span>Teamlevel</span><strong data-reward-level>${level.from}</strong><span class="battle-level-gain">${gain > 0 ? `+${gain}` : 'MAX'}</span></div>
        <p class="battle-reward-note">Voor alle Pokémon in je party én je Pokébox.</p>` : battle.casual ? '<p>Je hebt het gevecht gewonnen!</p><p class="battle-reward-note">Je opgeslagen team en levels blijven behouden. Gebruikte drankjes blijven verbruikt.</p>' : '<p>Je hebt de missie voltooid!</p>'}
        ${rewards?.coins?.amount > 0 ? `<div class="battle-coin-reward">${this.journey.icon('coin')}<span>Pokécoins <small>Saldo: ${rewards.coins.to}</small></span><strong>+${rewards.coins.amount}</strong></div>` : ''}
        ${(rewards?.items || []).filter(item => item.quantity > 0).map(item => `<div class="battle-item-reward">${PokeItemArt.html(item.id)}<span>${escape(item.name)}</span><strong>+${Number(item.quantity)}</strong></div>`).join('')}`, 'rewards', true);
      if (level && gain > 0) {
        const number = this.root.querySelector('[data-reward-level]');
        await this.wait(this.reduced ? 100 : 350);
        await this.animate(number, [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-12px)', opacity: 0 }], 200);
        number.textContent = level.to;
        const saved = this.journey.data.collection.party.find(pokemon => pokemon.id === this.shown.player.id);
        if (saved) await this.health('player', saved, false);
        else this.arena.querySelector('.battle-health.player>div>span').textContent = `Lv. ${level.to}`;
        this.journey.rewardChime();
        await Promise.all([
          this.animate(number, [{ transform: 'translateY(12px) scale(.8)', opacity: 0 }, { transform: 'translateY(0) scale(1.25)', opacity: 1, offset: .55 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], 600),
          this.animate(this.arena.querySelector('.battle-health.player'), [{ boxShadow: '0 0 0 0 #7bddd100' }, { boxShadow: '0 0 28px 5px #7bddd180' }, { boxShadow: '0 0 0 0 #7bddd100' }], 800),
        ]);
      } else if (rewards?.items?.length || rewards?.coins?.amount > 0) this.journey.rewardChime();
      await this.continueChat('rewards');
    }
    async move(event) {
      const { side, move } = event, target = event.target || side, a = this.point(side), b = this.point(target);
      if (event.still) { await this.wait(450); return; }
      if (move.category === 'Physical') {
        const dx = (b.x - a.x) * .55, dy = (b.y - a.y) * .55;
        const claw = /scratch|slash|claw|cut/.test(move.id);
        await Promise.all([
          this.animate(this.figure(side), [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}px,${dy}px)`, offset: .45 }, { transform: 'translate(0,0)' }], 600),
          claw && !event.miss ? this.effect('rightclaw', b, b, { delay: 220, size: 65, duration: 320 }) : Promise.resolve(),
          move.type === 'Grass' && !event.miss ? this.effect('leaf1', a, b, { delay: 100, size: 36 }) : Promise.resolve(),
        ]);
      } else if (move.category === 'Special') {
        await Promise.all([this.animate(this.figure(side), [{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], 600),
          ...[0,90,180].map((delay, i) => this.effect(effects[move.type] || 'wisp', { x: a.x, y: a.y + i * 6 - 6 },
            { x: b.x, y: b.y + i * 8 - 8 }, { delay, duration: 450, size: move.type === 'Grass' ? 40 : 65, arc: move.type === 'Water' })),
        ]);
      } else {
        await Promise.all([this.animate(this.figure(side), [{ transform: 'translateY(0)' }, { transform: 'translateY(-9px)', offset: .45 }, { transform: 'translateY(0)' }], 550),
          ...[0,130,260].map(delay => this.effect(null, a, b, { delay, size: 85, duration: 440, color: colors[move.type] })),
        ]);
      }
      await this.wait(this.reduced ? 260 : 160);
    }
    async step(event) {
      this.check();
      if (event.kind === 'win') this.journey.playVictoryMusic();
      this.announce(event.kind === 'damage' ? `${event.pokemon.name} took damage!` : event.text, event);
      if (event.kind === 'move') await Promise.all([
        this.move(event),
        this.journey.sounds.move(event.move, this.abort.signal, { pokemon: this.shown[event.side], side: event.side, charge: event.still }),
      ]);
      else if (event.kind === 'switch') await this.summon(event.side, event.pokemon);
      else if (event.kind === 'damage' || event.kind === 'heal') {
        const at = this.point(event.side), healing = event.kind === 'heal';
        await Promise.all([
          event.item ? this.journey.sounds.item(event.item, this.abort.signal) : healing || event.effectiveness === null ? Promise.resolve() : this.journey.sounds.impact(event.effectiveness || 'normal', this.abort.signal),
          this.health(event.side, event.pokemon),
          this.effect(healing ? null : 'hitmarker', at, at, { size: healing ? 100 : 75, duration: 400, color: '#86efbd' }),
          this.animate(this.figure(event.side), healing ? [{ filter: 'brightness(1)' }, { filter: 'brightness(1.8) drop-shadow(0 0 12px #86efbd)' }, { filter: 'brightness(1)' }] :
            [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(-7px)', opacity: .3 }, { transform: 'translateX(7px)', opacity: 1 }, { transform: 'translateX(0)', opacity: 1 }], 450),
        ]);
        await this.wait(this.reduced ? 150 : 220);
      } else if (event.kind === 'faint') {
        await this.health(event.side, event.pokemon, false);
        await Promise.all([
          this.journey.sounds.cry(event.pokemon, this.abort.signal),
          this.animate(this.figure(event.side), [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(60px)', opacity: 0 }], 550, { fill: 'forwards' }),
        ]);
        await this.wait(350);
      } else if (event.kind === 'boost' || event.kind === 'unboost') {
        await this.statChange(event);
      } else if (event.kind === 'status') {
        if (event.pokemon) await this.health(event.side, event.pokemon, false);
        const at = this.point(event.side);
        await this.effect(null, { ...at, y: at.y + 20 }, { ...at, y: at.y - 20 }, { size: 100, duration: 500, color: event.kind === 'unboost' ? '#b88af1' : '#80e9ca' });
        await this.wait(this.reduced ? 300 : 450);
      }
      await this.holdText();
    }
    async play() {
      try {
        this.root.setAttribute('aria-busy', 'true');
        if (this.opening) await this.intro();
        for (const event of this.playback.events) {
          if (this.opening && event.kind === 'switch') continue;
          await this.step(event);
        }
        if (this.journey.data.battle.status === 'won' && !this.journey.checkpoint('rewards')) await this.victory();
        if (['lost','draw'].includes(this.journey.data.battle.status) && !this.journey.checkpoint('loss')) await this.loss();
        return true;
      } catch (error) { if (error.name !== 'AbortError') throw error; return false; }
      finally { this.root.removeAttribute('aria-busy'); }
    }
  };
})();
