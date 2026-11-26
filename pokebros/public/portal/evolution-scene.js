'use strict';
(() => {
  // Presentation only: any confirmed item, level-up or story evolution can play
  // this scene. It never awards a Pokémon or consumes an item itself.
  globalThis.PokemonEvolutionScene = class PokemonEvolutionScene {
    constructor(helpers) { Object.assign(this, helpers); this.audio = {}; }
    prepare(music = {}) {
      this.stopAudio();
      try { this.muted = localStorage.getItem('pokebros-battle-music') === 'off'; } catch { this.muted = false; }
      for (const phase of ['transform', 'complete']) if (music[phase]?.url) {
        const audio = new Audio(music[phase].url); audio.preload = 'auto'; audio.volume = 0;
        this.audio[phase] = audio;
        // Prime both tracks during the item button's user gesture for phones.
        if (!this.muted) audio.play().then(() => { if (!this.dialog) { audio.pause(); audio.currentTime = 0; } }).catch(() => {});
      }
    }
    play(evolution) {
      if (this.dialog) this.close();
      this.evolution = evolution; this.elapsed = 0; this.lastFrame = null; this.phase = 'start';
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      const dialog = document.createElement('dialog'); this.dialog = dialog;
      dialog.className = 'evolution-dialog'; dialog.setAttribute('aria-labelledby', 'evolution-title');
      dialog.innerHTML = `<div class="evolution-scene" data-phase="start"><div class="evolution-top"><span>A new chapter for your partner</span><button class="button secondary evolution-music" type="button" data-evolution-music></button></div><div class="evolution-heading"><p class="chapter-kicker">Something incredible is happening</p><h2 id="evolution-title">${this.escape(evolution.from.name)} is evolving!</h2></div><div class="evolution-stage"><div class="evolution-orbit" aria-hidden="true"></div><div class="evolution-rays" aria-hidden="true"></div><div class="evolution-art evolution-before">${this.art(evolution.from)}</div><div class="evolution-art evolution-after" aria-hidden="true">${this.art(evolution.to)}</div><div class="evolution-burst" aria-hidden="true"></div></div><div class="evolution-ending"><p data-evolution-message aria-live="polite">Watch your partner grow.</p><button type="button" class="text-button" data-evolution-skip>Skip animation</button><button type="button" class="button" data-evolution-continue hidden>Continue ${this.icon('arrow')}</button></div></div>`;
      dialog.addEventListener('load', event => { if (event.target.matches('.pokemon-idle-image')) event.target.parentElement.classList.add('idle-ready'); }, true);
      dialog.addEventListener('click', event => {
        if (event.target.closest('[data-evolution-skip]')) this.finish();
        if (event.target.closest('[data-evolution-continue]')) this.close();
        if (event.target.closest('[data-evolution-music]')) {
          this.muted = this.blocked ? false : !this.muted; this.playAudio();
        }
      });
      dialog.addEventListener('cancel', event => { event.preventDefault(); if (this.phase === 'complete') this.close(); else this.finish(); });
      dialog.addEventListener('close', () => { if (this.dialog === dialog) this.close(); });
      this.visibility = () => {
        this.lastFrame = null; dialog.classList.toggle('evolution-paused', document.hidden);
        if (document.hidden) Object.values(this.audio).forEach(audio => audio.pause()); else this.playAudio(false);
      };
      this.motionChanged = () => { if (this.motion.matches) this.finish(); };
      document.addEventListener('visibilitychange', this.visibility);
      this.motion.addEventListener('change', this.motionChanged);
      document.body.append(dialog); dialog.showModal();
      dialog.querySelector('[data-evolution-skip]').focus({ preventScroll: true });
      this.playAudio();
      this.frame = requestAnimationFrame(now => this.tick(now));
      return new Promise(resolve => { this.resolve = resolve; });
    }
    tick(now) {
      if (!this.dialog || this.phase === 'complete') return;
      if (this.lastFrame !== null && !document.hidden) this.elapsed += now - this.lastFrame;
      this.lastFrame = now;
      if (this.motion.matches && this.elapsed >= 500 || this.elapsed >= 9200) { this.finish(); return; }
      const phase = this.elapsed >= 7900 ? 'burst' : this.elapsed >= 1600 ? 'transform' : 'start';
      if (phase !== this.phase) {
        this.phase = phase; this.dialog.querySelector('.evolution-scene').dataset.phase = phase;
      }
      this.frame = requestAnimationFrame(time => this.tick(time));
    }
    finish() {
      if (!this.dialog || this.phase === 'complete') return;
      cancelAnimationFrame(this.frame); this.phase = 'complete';
      const dialog = this.dialog;
      dialog.querySelector('.evolution-scene').dataset.phase = 'complete';
      if (this.motion.matches) dialog.querySelector('.evolution-after').innerHTML = this.art(this.evolution.to);
      dialog.querySelector('.evolution-before').setAttribute('aria-hidden', 'true');
      dialog.querySelector('.evolution-after').removeAttribute('aria-hidden');
      dialog.querySelector('.evolution-heading .chapter-kicker').textContent = 'A new form. The same partner.';
      dialog.querySelector('#evolution-title').textContent = 'Congratulations!';
      dialog.querySelector('[data-evolution-message]').textContent = `Your ${this.evolution.from.name} evolved into ${this.evolution.to.name}!`;
      dialog.querySelector('[data-evolution-skip]').hidden = true;
      const next = dialog.querySelector('[data-evolution-continue]'); next.hidden = false; next.focus({ preventScroll: true });
      this.playAudio();
    }
    playAudio(restart = true) {
      const phase = this.phase === 'complete' ? 'complete' : 'transform', audio = this.audio[phase];
      for (const [key, track] of Object.entries(this.audio)) if (key !== phase || this.muted || document.hidden) track.pause();
      this.blocked = false;
      if (audio && !this.muted && !document.hidden) {
        audio.loop = phase === 'transform'; audio.volume = .35;
        if (restart) audio.currentTime = 0;
        audio.play().catch(() => { if (this.dialog && this.audio[phase] === audio) { this.blocked = true; this.musicButton(); } });
      }
      this.musicButton();
    }
    musicButton() {
      const button = this.dialog?.querySelector('[data-evolution-music]');
      if (!button) return;
      button.hidden = !Object.keys(this.audio).length;
      button.textContent = this.blocked ? 'Play music' : this.muted ? 'Music off' : 'Music on';
      button.setAttribute('aria-pressed', String(!this.muted && !this.blocked));
    }
    stopAudio() {
      for (const audio of Object.values(this.audio)) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
      this.audio = {};
    }
    close() {
      cancelAnimationFrame(this.frame); this.stopAudio();
      const dialog = this.dialog; this.dialog = null;
      if (this.visibility) document.removeEventListener('visibilitychange', this.visibility);
      this.motion?.removeEventListener('change', this.motionChanged);
      if (dialog) { if (dialog.open) dialog.close(); dialog.remove(); }
      this.resolve?.(); this.resolve = null;
    }
  };
})();
