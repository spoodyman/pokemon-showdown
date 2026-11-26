'use strict';

// Local Diamond move sequences, Showdown cries and synthesized fallback effects.
// No external audio at runtime. DS animation timing is adapted to the web scene.
(() => {
  const moveVoices = {
    Normal: [320, 'triangle'], Fire: [160, 'sawtooth'], Water: [540, 'sine'], Grass: [760, 'triangle'],
    Electric: [960, 'square'], Ice: [1400, 'sine'], Fighting: [180, 'triangle'], Poison: [240, 'sawtooth'],
    Ground: [90, 'triangle'], Flying: [620, 'sine'], Psychic: [880, 'sine'], Bug: [430, 'square'],
    Rock: [120, 'triangle'], Ghost: [280, 'sine'], Dragon: [200, 'sawtooth'], Dark: [130, 'sine'], Steel: [1100, 'triangle'],
  };
  const medicines = {
    potion: [440, 554, 659], superpotion: [523, 659, 784], hyperpotion: [587, 740, 880], maxpotion: [659, 831, 988],
    antidote: [330, 494, 660], paralyzeheal: [370, 554, 740], awakening: [392, 587, 784],
    burnheal: [415, 622, 831], iceheal: [466, 698, 932], fullheal: [494, 740, 988],
    fullrestore: [523, 784, 1047, 1319], revive: [262, 392, 523, 659], maxrevive: [330, 494, 659, 988],
  };
  globalThis.TrainerBattleAudio = class TrainerBattleAudio {
    constructor(enabled) {
      this.enabled = enabled;
      this.buffers = new Map(); this.pending = new Map(); this.voices = new Set();
      this.manifest = {}; this.diamond = null; this.generation = 0;
      this.preloadQueue = new Set(); this.preloadWorkers = 0;
    }
    unlock() {
      if (!this.enabled() || this.disposed) return;
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.context ||= new AudioContext();
        if (!this.output) {
          // One shared boost for cries, effects, medicine and reward chimes.
          // Music has its own HTML audio player and is not routed through here.
          this.output = this.context.createGain();
          this.output.gain.value = 3;
          // Repeated native cues can overlap. Keep the requested effects boost
          // while limiting peaks; music remains on its separate audio player.
          this.limiter = this.context.createDynamicsCompressor?.();
          if (this.limiter) {
            this.limiter.threshold.value = -4; this.limiter.knee.value = 0;
            this.limiter.ratio.value = 20; this.limiter.attack.value = .003; this.limiter.release.value = .08;
            this.output.connect(this.limiter); this.limiter.connect(this.context.destination);
          } else this.output.connect(this.context.destination);
        }
        void this.context.resume().catch(() => {});
      } catch { /* Audio must never prevent a battle from continuing. */ }
    }
    async buffer(file) {
      if (!this.context || this.disposed || !/^(?:diamond\/\d+|[a-z0-9-]+)\.mp3$/.test(file || '')) return null;
      if (this.buffers.has(file)) return this.buffers.get(file);
      if (this.pending.has(file)) return this.pending.get(file);
      const request = (async () => {
        try {
          const url = file.startsWith('diamond/') ? '/portal/assets/battle/' + file : '/portal/assets/pokemon-cries/' + file;
          const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (!response.ok) return null;
          const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
          if (this.disposed) return null;
          this.buffers.set(file, buffer);
          if (this.buffers.size > 96) this.buffers.delete(this.buffers.keys().next().value);
          return buffer;
        } catch { return null; }
        finally { this.pending.delete(file); }
      })();
      this.pending.set(file, request);
      return request;
    }
    prepare(pokemon) {
      if (!this.enabled()) return;
      for (const species of new Set(pokemon.filter(Boolean).map(mon => mon.species))) void this.buffer(this.manifest[species]);
    }
    prepareMoves(moves = []) {
      if (!this.enabled() || !this.context || this.disposed) return;
      for (const move of moves) {
        const entry = this.diamond?.moves?.[typeof move === 'string' ? move : move?.id];
        for (const cue of [...entry?.cues || [], ...entry?.charge || []]) {
          if (cue.file && !this.buffers.has('diamond/' + cue.file)) this.preloadQueue.add('diamond/' + cue.file);
        }
      }
      // A battle needs its own moves, not a download of the entire sound library.
      while (this.preloadWorkers < 4 && this.preloadQueue.size) {
        this.preloadWorkers++;
        void (async () => {
          try {
            while (this.preloadQueue.size && this.enabled() && !this.disposed) {
              const file = this.preloadQueue.values().next().value;
              this.preloadQueue.delete(file); await this.buffer(file);
            }
          } finally { this.preloadWorkers--; }
        })();
      }
    }
    track(source, gain, signal, filter, timeout = 6000) {
      // Each source is disposable: repeats always begin at zero, and cancelling
      // a scene cannot leave a delayed cry playing over the next screen.
      let resolve, finished = false;
      const done = new Promise(finish => { resolve = finish; });
      const voice = { stop: () => { try { source.stop(); } catch {} finish(); } };
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer); this.voices.delete(voice); signal?.removeEventListener('abort', voice.stop);
        source.disconnect(); gain.disconnect(); filter?.disconnect(); resolve();
      };
      const timer = setTimeout(voice.stop, timeout);
      source.onended = finish; this.voices.add(voice);
      signal?.addEventListener('abort', voice.stop, { once: true });
      return done;
    }
    async cry(pokemon, signal) {
      if (!this.enabled() || signal?.aborted || this.context?.state !== 'running') return;
      const generation = this.generation;
      let timer;
      // Usually already decoded during the opening dialogue. A slow or missing
      // asset must not stall the turn or start playing after its animation.
      const buffer = await Promise.race([this.buffer(this.manifest[pokemon?.species]),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 500); })]);
      clearTimeout(timer);
      if (!buffer || signal?.aborted || generation !== this.generation || !this.enabled() || this.context.state !== 'running') return;
      try {
        const source = this.context.createBufferSource(), gain = this.context.createGain();
        source.buffer = buffer; gain.gain.value = .5;
        source.connect(gain); gain.connect(this.output);
        const done = this.track(source, gain, signal);
        source.start(0); source.stop(this.context.currentTime + Math.min(buffer.duration, 5));
        await done;
      } catch { /* Missing/unsupported audio leaves the visual sequence intact. */ }
    }
    sound({ frequency = 440, end = frequency, duration = .2, delay = 0, wave = 'sine', volume = .07, noise = false }, signal) {
      const context = this.context;
      if (!this.enabled() || signal?.aborted || context?.state !== 'running') return Promise.resolve();
      try {
        const start = context.currentTime + delay, gain = context.createGain();
        let source, filter;
        if (noise) {
          if (!this.noise) {
            this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
            const samples = this.noise.getChannelData(0);
            for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
          }
          source = context.createBufferSource(); source.buffer = this.noise;
          filter = context.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = .8;
          filter.frequency.setValueAtTime(frequency, start);
          filter.frequency.exponentialRampToValueAtTime(end, start + duration);
          source.connect(filter); filter.connect(gain);
        } else {
          source = context.createOscillator(); source.type = wave;
          source.frequency.setValueAtTime(frequency, start);
          source.frequency.exponentialRampToValueAtTime(end, start + duration);
          source.connect(gain);
        }
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(volume, start + .015);
        gain.gain.exponentialRampToValueAtTime(.001, start + duration);
        gain.connect(this.output);
        const done = this.track(source, gain, signal, filter);
        source.start(start); source.stop(start + duration + .02);
        return done;
      } catch { return Promise.resolve(); }
    }
    throwBall(signal) {
      return Promise.all([
        this.sound({ noise: true, frequency: 700, end: 3400, duration: .32, volume: .14 }, signal),
        this.sound({ frequency: 850, end: 360, duration: .24, volume: .035 }, signal),
      ]);
    }
    openBall(signal) {
      return Promise.all([0, .08].map((delay, i) => this.sound({ frequency: 700 * (i + 1), end: 1400 * (i + 1), duration: .16, delay, volume: .045 }, signal)));
    }
    async move(move, signal, { pokemon, side = 'player', charge = false } = {}) {
      const entry = this.diamond?.moves?.[move.id];
      if (!entry) return this.syntheticMove(move, signal);
      if (!this.enabled() || signal?.aborted || this.context?.state !== 'running') return;
      const cues = charge ? entry.charge || [] : entry.cues;
      // Mirror Move/Nature Power have no cue of their own: the simulator emits
      // the called move separately. Never add a synthetic sound to that silence.
      if (!cues.length) return;
      const generation = this.generation;
      let timer;
      const files = [...new Set(cues.filter(cue => cue.file).map(cue => cue.file))];
      const buffers = await Promise.race([
        Promise.all(files.map(file => this.buffer('diamond/' + file))),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 750); }),
      ]);
      clearTimeout(timer);
      if (signal?.aborted || generation !== this.generation || !this.enabled() || this.context.state !== 'running') return;
      if (!buffers || buffers.some(buffer => !buffer)) return this.syntheticMove(move, signal);
      await Promise.all(cues.map(cue => {
        if (cue.cry) return this.cry(pokemon, signal);
        try {
          const buffer = buffers[files.indexOf(cue.file)], context = this.context;
          const source = context.createBufferSource(), gain = context.createGain();
          const delay = Math.min(cue.at, 4000) / 1000;
          const duration = Math.min(buffer.duration, (cue.duration || 6000) / 1000, 6);
          const start = context.currentTime + delay;
          source.buffer = buffer;
          gain.gain.setValueAtTime(0, start);
          gain.gain.linearRampToValueAtTime(.34, start + .005);
          gain.gain.setValueAtTime(.34, start + Math.max(.005, duration - .015));
          gain.gain.linearRampToValueAtTime(0, start + duration);
          source.connect(gain);
          const pan = context.createStereoPanner?.();
          if (pan) {
            pan.pan.value = Math.max(-1, Math.min(1, (cue.pan || 0) * (side === 'enemy' ? -1 : 1)));
            gain.connect(pan); pan.connect(this.output);
          } else gain.connect(this.output);
          const done = this.track(source, gain, signal, pan, (delay + duration) * 1000 + 1000);
          source.start(start); source.stop(start + duration);
          return done;
        } catch { /* A playback failure must not interrupt the simulator's turn. */ }
      }));
    }
    syntheticMove(move, signal) {
      const [frequency, wave] = moveVoices[move.type] || moveVoices.Normal;
      if (/growl|roar|screech/.test(move.id)) {
        return Promise.all([0, .12, .24].map(delay => this.sound({ frequency: 180, end: 70, wave: 'sawtooth', duration: .16, delay, volume: .06 }, signal)));
      }
      if (move.category === 'Physical') {
        const claw = /scratch|slash|claw|cut/.test(move.id);
        return Promise.all([
          this.sound({ noise: true, frequency: claw ? 3400 : 1100, end: 400, duration: .22, volume: .16 }, signal),
          this.sound({ frequency, end: frequency * .45, wave, duration: .23, delay: .18, volume: .045 }, signal),
          ...(claw ? [this.sound({ noise: true, frequency: 4200, end: 900, duration: .18, delay: .21, volume: .12 }, signal)] : []),
        ]);
      }
      const status = move.category === 'Status';
      return Promise.all([0, .13, .26].map((delay, i) => this.sound({ frequency: frequency * (1 + i * .25),
        end: frequency * (status ? 1.5 : .7), wave, duration: .23, delay, volume: .055 }, signal)).concat(
        status ? [] : [this.sound({ noise: true, frequency: frequency * 3, end: frequency, duration: .4, volume: .12 }, signal)]));
    }
    impact(effectiveness = 'normal', signal) {
      if (effectiveness === 'resisted') return Promise.all([
        this.sound({ noise: true, frequency: 340, end: 100, duration: .18, volume: .1 }, signal),
        this.sound({ frequency: 160, end: 75, duration: .22, wave: 'triangle', volume: .07 }, signal),
      ]);
      if (effectiveness === 'super') return Promise.all([
        this.sound({ noise: true, frequency: 2600, end: 300, duration: .32, volume: .24 }, signal),
        this.sound({ frequency: 220, end: 65, duration: .28, wave: 'triangle', volume: .12 }, signal),
        this.sound({ noise: true, frequency: 1700, end: 160, duration: .18, delay: .12, volume: .13 }, signal),
      ]);
      return Promise.all([
        this.sound({ noise: true, frequency: 1000, end: 180, duration: .2, volume: .18 }, signal),
        this.sound({ frequency: 240, end: 100, duration: .16, wave: 'triangle', volume: .07 }, signal),
      ]);
    }
    statChange(up, signal) {
      const notes = up ? [330, 440, 587, 784] : [784, 587, 440, 330];
      return Promise.all(notes.map((frequency, index) => this.sound({ frequency, end: frequency * (up ? 1.12 : .88),
        duration: .25, delay: index * .12, wave: 'triangle', volume: .075 }, signal)));
    }
    item(id, signal) {
      if (id === 'pokeball') return this.throwBall(signal);
      const notes = medicines[id] || [440, 660, 880];
      return Promise.all(notes.map((frequency, index) => this.sound({ frequency, end: frequency * 1.03,
        duration: .22, delay: index * .1, volume: .09, wave: 'sine' }, signal)));
    }
    chime() {
      const context = this.context;
      if (!this.enabled() || context?.state !== 'running') return;
      const now = context.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        const tone = context.createOscillator(), gain = context.createGain(), start = now + index * .12;
        tone.type = 'sine'; tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(.12, start + .015);
        gain.gain.exponentialRampToValueAtTime(.001, start + .45);
        tone.connect(gain); gain.connect(this.output);
        this.track(tone, gain);
        tone.start(start); tone.stop(start + .46);
      });
    }
    stop() {
      this.generation++;
      this.preloadQueue.clear();
      for (const voice of [...this.voices]) voice.stop();
    }
    suspend() { this.stop(); void this.context?.suspend().catch(() => {}); }
    dispose() {
      this.disposed = true; this.stop(); this.buffers.clear(); this.noise = null;
      this.output?.disconnect();
      this.limiter?.disconnect();
      void this.context?.close().catch(() => {});
    }
  };
})();
