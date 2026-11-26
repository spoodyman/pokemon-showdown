'use strict';

(() => {
  const DIALOGUE_MS = 10000;
  const CAST_POLL_MS = 1000;
  const STARTER_CURIOSITY = [
    'Wie zou er in deze Pokébal zitten? Ik ben zo benieuwd!',
    'Mijn eerste partner... Zou die net zo nieuwsgierig zijn als ik?',
    'Oké, daar gaan we! Wie komt er tevoorschijn?',
    'Ik voel iets bewegen... Wie zou er op me wachten?',
    'Wat voor Pokémon heb ik gekozen? Ik kan niet wachten om je te zien!',
    'Dit is het moment! Met wie ga ik straks op avontuur?',
    'Een hele wereld wacht op ons... Maar wie wordt mijn maatje?',
    'Zou het een druktemaker zijn, of juist een rustige Pokémon?',
    'Mijn hart gaat tekeer! Wie zit er verstopt in deze Pokébal?',
    'Kom maar tevoorschijn! Ik wil weten wie mijn nieuwe vriend wordt.',
    'Wat spannend... Zou deze Pokémon ook klaar zijn voor avontuur?',
  ];
  const STARTER_DELIGHT = [
    '{pokemon}! Wat een geweldige keuze! Ik heb nu al zin in ons avontuur!',
    'Yes, {pokemon}! Jij en ik gaan samen de wereld ontdekken!',
    'Wauw, {pokemon}! Ik ben zo blij met jou. Op naar ons eerste avontuur!',
    '{pokemon}, jij past helemaal bij mij! Ik kan niet wachten om samen op pad te gaan!',
    'Daar ben je, {pokemon}! Met jou erbij wordt dit een avontuur om nooit te vergeten!',
    'Geweldig, {pokemon}! Laten we samen sterker worden en nieuwe plekken ontdekken!',
    '{pokemon}! Dit voelt meteen goed. Ons avontuur kan beginnen!',
    'Kijk nou, {pokemon}! Ik had me geen leukere partner kunnen wensen. Op naar de eerste uitdaging!',
    'Welkom bij het team, {pokemon}! Ik sta te popelen om met jou op avontuur te gaan!',
    'Wat een geluk, een {pokemon}! Samen gaan we een hoop mooie dingen beleven!',
    'Haha, {pokemon}! Wij worden een topteam. Kom, het avontuur wacht op ons!',
  ];
  function drawLine(pool, variants) {
    if (!pool.length) pool.push(...variants);
    return pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  }
  globalThis.ChapterManager = class ChapterManager {
    constructor(root, helpers) {
      Object.assign(this, helpers);
      this.root = root; this.active = true; this.operation = 0;
      this.progressTimer = setInterval(() => void this.refreshProgress(), 5000);
      this.icons = {}; this.idleSprites = {};
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.motionChanged = () => { if (this.story?.scene && !this.story.complete) this.paintScene(this.story.scene); };
      this.motion.addEventListener('change', this.motionChanged);
      this.musicWanted = true;
      this.musicVisibility = () => { if (document.hidden) this.music?.pause(); else if (this.story) this.playMusic(); };
      document.addEventListener('visibilitychange', this.musicVisibility);
      this.resized = () => this.measureDialogue();
      window.addEventListener('resize', this.resized);
      root.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.dataset.chapter) void this.start(Number(button.dataset.chapter));
        if (button.hasAttribute('data-chapters-refresh')) void this.load();
      });
    }
    async load() {
      if (this.busy || this.story?.dialog.open) return;
      this.busy = true;
      try {
        const [data, icons, sprites] = await Promise.all([
          this.api('chapters'),
          fetch('/portal/assets/pokemon-icons.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
          fetch('/portal/assets/pokemon-idle.json').then(r => r.ok ? r.json() : {}).catch(() => ({})),
        ]);
        if (this.disposed) return;
        this.data = data; this.icons = icons; this.idleSprites = sprites; this.message = '';
      } catch (error) { this.message = error.message; }
      finally { this.busy = false; if (!this.disposed) this.render(); }
    }
    unlocked(chapter) { return chapter === 0 || !!this.data?.progress?.find(entry => entry.chapter === chapter)?.unlocked; }
    async refreshProgress() {
      if (!this.active || !this.data || this.busy || this.progressLoading || document.hidden) return;
      this.progressLoading = true;
      try {
        const result = await this.api('chapters/progress');
        if (!this.active || this.disposed) return;
        if (result.version !== this.data.version) { this.stopStory(); await this.load(); return; }
        if (JSON.stringify([result.progress, result.rivalChallenge]) === JSON.stringify([this.data.progress, this.data.rivalChallenge])) return;
        this.data.progress = result.progress; this.data.rivalChallenge = result.rivalChallenge;
        this.render();
        if (this.story?.complete) this.paintEnding();
      } catch { /* Keep the current story while reconnecting. */ }
      finally { this.progressLoading = false; }
    }
    lockedCard(chapter) {
      const requirement = chapter === 1 ? 'Play the prologue and choose Begin hoofdstuk 1' : chapter === 3 ? 'Finish Chapter 2 and have every active bro win the first rival mission' : `Finish Chapter ${chapter - 1}`;
      const progress = chapter === 3 && this.data.rivalChallenge ? `<div class="chapter-card-meta">${this.data.rivalChallenge.won} / ${this.data.rivalChallenge.total} bros have won</div>` : '';
      return `<article class="chapter-card chapter-locked" aria-label="Chapter ${chapter}, locked"><span class="chapter-number" aria-hidden="true">${String(chapter).padStart(2, '0')}</span><span class="chapter-kicker">Locked chapter</span><div class="chapter-card-symbol">${this.icon('lock')}</div><h2>Chapter ${chapter}</h2><p>${requirement} to reveal this chapter.</p>${progress}<button class="button secondary" disabled>${this.icon('lock')}Locked</button></article>`;
    }
    serviceCard(chapter) {
      if (!this.unlocked(chapter)) return this.lockedCard(chapter);
      const center = chapter === 3, npc = center ? this.data.nurse : this.data.shopkeeper;
      return `<article class="chapter-card"><span class="chapter-number" aria-hidden="true">0${chapter}</span><span class="chapter-kicker">Chapter ${chapter} · ${center ? 'The Pokémon Center' : 'The Poké Mart'}</span><div class="chapter-card-symbol">${this.portrait(npc)}</div><h2 lang="nl">${center ? 'Even op adem komen' : 'Goed voorbereid op pad'}</h2><p>${this.escape(npc.name)} ${center ? 'explains how to rest and restore your whole party.' : 'shows you how to buy and sell supplies for the road ahead.'}</p><div class="chapter-card-meta">Unlocks ${center ? 'the Pokémon Center · 1 coin per visit' : 'the Poké Mart · Buy and sell'}</div><button class="button" data-chapter="${chapter}" ${this.busy ? 'disabled' : ''}>${this.icon('play')}${this.data.progress.find(entry => entry.chapter === chapter).completed ? 'Replay' : 'Play'} Chapter ${chapter}</button></article>`;
    }
    render() {
      const { escape, icon, data } = this;
      if (!data) {
        this.root.innerHTML = `<div class="finder-error" role="alert"><p>${escape(this.message || 'Chapters could not be loaded.')}</p><button class="button secondary" data-chapters-refresh>Try again</button></div>`;
        return;
      }
      const ready = !!data.rivalStarter || data.remainingStarters > 0;
      this.root.innerHTML = `${this.message ? `<p class="notice error" role="alert">${escape(this.message)}</p>` : ''}
        <div class="chapters-toolbar"><p>Play the story in order to reveal each chapter. Click or tap dialogue, or press Enter or Space, to continue early. Otherwise it advances after ${DIALOGUE_MS / 1000} seconds; starter choices wait for a scan.</p><button class="button secondary" data-chapters-refresh ${this.busy ? 'disabled' : ''}>Refresh chapters</button></div>
        <div class="chapter-cards">
          <article class="chapter-card chapter-intro-card"><span class="chapter-number" aria-hidden="true">00</span><span class="chapter-kicker">Prologue · The adventure awaits</span><div class="chapter-card-symbol">${icon('music')}</div><h2 lang="nl">Het avontuur wacht</h2><p>Set the mood with a full-screen introduction and music. Start Chapter 1 when everyone is ready.</p><div class="chapter-card-meta">Music · Start when ready</div><button class="button" data-chapter="0" ${this.busy ? 'disabled' : ''}>${icon('play')}Play prologue</button></article>
          ${this.unlocked(1) ? `<article class="chapter-card"><span class="chapter-number" aria-hidden="true">01</span><span class="chapter-kicker">Chapter 1 · The beginning</span><div class="chapter-card-symbol">${this.portrait(data.professor)}</div><h2 lang="nl">Onze eerste partners</h2><p>${escape(data.professor.name)} welcomes every bro to the world of Pokémon. Choose a mystery Pokéball when your name is called.</p><div class="chapter-card-meta">${data.cast.length} ${data.cast.length === 1 ? 'bro' : 'bros'} · Random order · Live reveals</div><button class="button" data-chapter="1" ${this.busy || !data.cast.length ? 'disabled' : ''}>${icon('play')}${data.progress.find(entry => entry.chapter === 1).completed ? 'Replay' : 'Play'} Chapter 1</button><p class="chapter-note">Bros scan on their own phones. Saved starters reveal automatically on replay.</p></article>` : this.lockedCard(1)}
          ${this.unlocked(2) ? `<article class="chapter-card chapter-rival-card"><span class="chapter-number" aria-hidden="true">02</span><span class="chapter-kicker">Chapter 2 · A new challenger</span><div class="chapter-card-symbol">${this.portrait(data.rival)}</div><h2 lang="nl">Een rivaal verschijnt</h2><p>${escape(data.rival.name)} has a dream: become the Pokémon League Champion. Every champion needs a first partner.</p><div class="chapter-card-meta">${data.rivalStarter ? `${escape(data.rivalStarter.name)} · Partner saved` : `${data.remainingStarters} unchosen starter species`}</div><button class="button" data-chapter="2" ${this.busy || !ready ? 'disabled' : ''}>${icon('play')}${data.progress.find(entry => entry.chapter === 2).completed ? 'Replay' : 'Play'} Chapter 2</button><p class="chapter-note">${ready ? 'The rival chooses once. Replays reveal the same saved partner.' : 'All 12 starters have been chosen. The rival needs an unchosen starter.'}</p></article>` : this.lockedCard(2)}
          ${this.serviceCard(3)}${this.serviceCard(4)}
        </div>${this.unlocked(1) && data.cast.some(bro => !bro.pokemon) ? `<p class="chapter-awaiting">Still choosing a starter: ${data.cast.filter(bro => !bro.pokemon).map(bro => escape(bro.name)).join(', ')}.</p>` : ''}
        <p class="chapter-settings">Configure character artwork in <a href="/admin/npcs">NPCs</a> and <a href="/admin/bros">Your bros</a>.</p>`;
      this.bindImages(this.root);
    }
    portrait(character) {
      if (!character) return `<span class="story-portrait story-narrator">${this.icon('book')}</span>`;
      const url = character.artwork?.avatar?.url;
      return `<span class="story-portrait"><span class="story-art-fallback" aria-hidden="true">${this.escape(character.name.slice(0, 2).toUpperCase())}</span>${url ? `<img class="story-image" src="${this.escape(url)}" alt="${this.escape(character.name)}">` : ''}</span>`;
    }
    characterArt(character) {
      const image = character.artwork?.front || character.artwork?.avatar;
      return `<div class="story-character ${!character.artwork?.front ? 'story-character-portrait' : ''}"><div class="story-character-glow"></div><span class="story-art-fallback" aria-hidden="true">${this.icon('user')}</span>${image ? `<img class="story-image" src="${this.escape(image.url)}" alt="${this.escape(character.name)}">` : ''}</div>`;
    }
    pokemonArt(pokemon) {
      const index = this.icons[pokemon.species] ?? 0, sprite = this.idleSprites[pokemon.species];
      const file = pokemon.gender === 'F' && sprite?.female ? sprite.female : sprite?.file;
      return `<span class="story-pokemon-art" role="img" aria-label="${this.escape(pokemon.name)}"><span class="dex-sprite story-art-fallback" style="background-position:-${index % 12 * 40}px -${Math.floor(index / 12) * 30}px"></span>${file && !this.motion.matches ? `<img class="story-image" src="/portal/assets/pokemon-idle/${this.escape(file)}" alt="">` : ''}</span>`;
    }
    bindImages(root) {
      root.querySelectorAll('.story-image').forEach(img => {
        const loaded = () => img.parentElement?.classList.add('story-image-ready');
        img.addEventListener('load', loaded, { once: true });
        img.addEventListener('error', () => { img.parentElement?.classList.remove('story-image-ready'); img.remove(); }, { once: true });
        if (img.complete && img.naturalWidth) loaded();
      });
    }
    async start(chapter) {
      if (this.busy || !this.active || this.disposed || ![0, 1, 2, 3, 4].includes(chapter)) return;
      if (!this.unlocked(chapter) && !(chapter === 1 && this.story?.chapter === 0)) return;
      const operation = this.operation;
      // Keep the current scene's music playing while the next chapter loads.
      if (!this.story) this.prepareMusic(chapter);
      this.busy = true; this.message = ''; this.render();
      this.story?.root.querySelectorAll('[data-story-play]').forEach(button => { button.disabled = true; });
      try {
        // The untimed prologue is completed explicitly by its continue button.
        if (chapter === 1 && this.story?.chapter === 0) {
          await this.api('chapters/complete', 'POST', { chapter: 0, version: this.story.version });
          if (!this.active || this.disposed || operation !== this.operation) return;
        }
        const data = await this.api('chapters');
        if (!this.active || this.disposed || operation !== this.operation) return;
        this.data = data;
        if (!this.unlocked(chapter)) this.message = 'Finish the previous chapter to unlock this one.';
        else if (chapter === 1 && !data.cast.length) this.message = 'Add an active bro before starting the ceremony.';
        else if (chapter === 2 && !data.rivalStarter && !data.remainingStarters) this.message = 'All 12 starters have been chosen. The rival needs an unchosen starter.';
        else this.play(chapter);
      } catch (error) {
        if (!this.story) this.music?.pause();
        if (this.active) this.message = error.message;
      } finally {
        this.busy = false;
        if (!this.story) this.music?.pause();
        if (!this.disposed) this.render();
        if (this.story && this.message) {
          let error = this.story.root.querySelector('.story-navigation-error');
          if (!error) { error = document.createElement('p'); error.className = 'story-navigation-error'; error.setAttribute('role', 'alert'); (this.story.root.querySelector('.story-dialogue') || this.story.root.querySelector('.story-prologue')).append(error); }
          error.textContent = 'Het volgende hoofdstuk kon niet starten. Controleer de verbinding en probeer het opnieuw.';
          this.story.root.querySelectorAll('[data-story-play]').forEach(button => { button.disabled = false; });
        }
      }
    }
    scenes(chapter) {
      const { rival, professor } = this.data;
      if (chapter === 0) return [];
      if (chapter === 3 || chapter === 4) return ChapterLessons.serviceScenes(chapter, chapter === 3 ? this.data.nurse : this.data.shopkeeper);
      if (chapter === 1) {
        // Shuffle once per playback; live updates must never reorder the ceremony.
        const cast = [...this.data.cast];
        // Draw both lines once for each trainer. Repaints and live updates keep
        // their dialogue; each pool repeats only after all eleven lines are used.
        const curiosity = [], delight = [];
        for (let i = cast.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [cast[i], cast[j]] = [cast[j], cast[i]];
        }
        return [
          { kind: 'title', character: professor, title: 'Onze eerste partners', text: 'Welkom, bros! Een wereld vol Pokémon wacht op jullie.', duration: DIALOGUE_MS },
          { kind: 'professor', character: professor, text: 'Overal om ons heen leven Pokémon. In het hoge gras, diep in de zee en zelfs hoog boven de wolken!', duration: DIALOGUE_MS },
          { kind: 'professor', character: professor, text: 'We leven samen, helpen elkaar en worden samen sterker. Een Pokémon is meer dan een teamgenoot: het is een vriend voor het leven.', duration: DIALOGUE_MS },
          ...ChapterLessons.scenes(professor),
          { kind: 'professor', character: professor, text: 'Vandaag begint jullie eigen avontuur. Ik roep jullie één voor één. Pak dan een mysterieuze Pokébal en scan de QR-code met je telefoon!', duration: DIALOGUE_MS },
          ...cast.flatMap(trainer => [
            { kind: 'starter', character: trainer, speaker: professor, text: `${trainer.name}, jij bent aan de beurt! Kies een Pokébal en scan de QR-code. Wie wordt jouw eerste partner?` },
            { kind: 'trainer-reveal', character: trainer, speaker: trainer,
              text: drawLine(curiosity, STARTER_CURIOSITY), reaction: drawLine(delight, STARTER_DELIGHT), duration: DIALOGUE_MS },
          ]),
          { kind: 'professor', character: professor, text: 'Kijk eens naar al die nieuwe vrienden! Zorg goed voor elkaar. Jullie avontuur is nu echt begonnen.', duration: DIALOGUE_MS },
          { kind: 'professor', character: professor, text: `Hé, daar is ${rival.name} ook! Jij komt precies op tijd. Vertel eens, wat brengt jou hier?`, duration: DIALOGUE_MS },
        ];
      }
      return [
        { kind: 'title', title: 'Een rivaal verschijnt', text: 'In elk groot avontuur is er iemand die je uitdaagt om nóg verder te gaan.', duration: DIALOGUE_MS },
        { kind: 'rival', character: rival, text: 'Dus hier begint het. Mijn eigen Pokémon-avontuur!', duration: DIALOGUE_MS },
        { kind: 'rival', character: rival, text: 'Nieuwe steden. Pittige gevechten. Een team waar ik op kan rekenen. Ik wil het allemaal meemaken.', duration: DIALOGUE_MS },
        { kind: 'rival', character: rival, text: 'En na acht gymbadges ben ik nog lang niet klaar. Ik ga helemaal door naar de Pokémon League!', duration: DIALOGUE_MS },
        { kind: 'rival', character: rival, text: 'Kampioen worden, dát is mijn doel. Let maar op!', duration: DIALOGUE_MS },
        { kind: 'rival', character: rival, text: 'Elk geweldig team begint met één partner. Wie wacht er nog op een avontuur?', duration: DIALOGUE_MS },
        { kind: 'choose', character: rival },
        { kind: 'reveal', character: rival, duration: DIALOGUE_MS },
        { kind: 'partner', character: rival, text: 'Wij worden samen kampioen. Houd ons maar bij, bros. Ons verhaal begint nu!', duration: DIALOGUE_MS },
      ];
    }
    play(chapter) {
      if (!this.unlocked(chapter)) return;
      this.stopStory();
      this.openDialog(chapter === 0 ? 'Proloog' : `Hoofdstuk ${chapter}`, '<div class="story-root"></div>');
      const dialog = document.getElementById('dialog');
      dialog.classList.add('story-dialog');
      dialog.lang = 'nl';
      dialog.querySelector('.dialog-close').setAttribute('aria-label', 'Sluiten');
      this.story = { chapter, version: this.data.version, scenes: this.scenes(chapter), index: -1, dialog, root: dialog.querySelector('.story-root') };
      this.closed = () => { if (!dialog.open) this.stopStory(); };
      dialog.addEventListener('close', this.closed);
      this.storyClick = event => {
        const button = event.target.closest('button');
        if (button?.hasAttribute('data-story-music')) { this.musicWanted = this.musicBlocked || !this.musicWanted; this.playMusic(); this.updateMusicButton(); }
        if (button?.hasAttribute('data-story-retry')) void this.chooseStarter();
        if (button?.hasAttribute('data-story-save')) void this.saveCompletion();
        if (button?.dataset.storyPlay) void this.start(Number(button.dataset.storyPlay));
        this.advanceDialogue(event);
      };
      this.storyKey = event => this.advanceDialogue(event);
      dialog.addEventListener('click', this.storyClick);
      dialog.addEventListener('keydown', this.storyKey);
      dialog.querySelector('.dialog-close').focus({ preventScroll: true });
      this.prepareMusic(chapter);
      if (chapter === 0) { this.playPrologue(); return; }
      if (chapter === 1) this.connectCeremony();
      this.nextScene(performance.now());
      this.story.root.querySelector('[data-story-next]').focus({ preventScroll: true });
      this.tick();
    }
    canAdvanceDialogue() {
      const story = this.story;
      return !!story?.scene && !story.complete && !story.pending && Number.isFinite(story.duration)
        && (!['reveal', 'trainer-reveal'].includes(story.scene.kind) || !!story.scene.opened);
    }
    advanceDialogue(event) {
      if (!this.story || this.story.complete || this.story.chapter === 0) return false;
      const keyboard = event.type === 'keydown';
      if (keyboard && (!['Enter', ' '].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.isComposing)) return false;
      const control = event.target.closest('button, a, input, select, textarea, [role="button"], [contenteditable]:not([contenteditable="false"])');
      if (control && !control.hasAttribute('data-story-next')) return false;
      if (!keyboard && !event.target.closest('.story-dialogue')) return false;
      // Prevent Space scrolling and the button's synthetic click, even while
      // waiting. Holding a key must never rush through several story lines.
      if (keyboard) event.preventDefault();
      if (event.repeat || !this.canAdvanceDialogue()) return false;
      this.nextScene(performance.now());
      return true;
    }
    updateAdvanceButton() {
      const story = this.story, allowed = this.canAdvanceDialogue();
      const button = story?.root.querySelector('[data-story-next]');
      if (!button) return;
      button.setAttribute('aria-disabled', String(!allowed));
      button.title = allowed ? 'Klik of tik op de dialoog, of druk op Enter of spatie' : story.pending
        ? 'Wacht op de scan of het opslaan van de partner' : 'Wacht tot de Pokébal open is';
      story.root.querySelector('.story-dialogue').classList.toggle('story-can-advance', allowed);
    }
    nextScene(startAt) {
      clearTimeout(this.timer);
      clearTimeout(this.revealTimer);
      const story = this.story;
      if (!story) return;
      const scene = story.scenes[++story.index];
      if (!scene) { this.finish(); return; }
      if (scene.kind === 'choose') { void this.chooseStarter(); return; }
      if (scene.kind === 'starter') {
        story.scene = scene; story.pending = true;
        this.paintScene(scene);
        this.checkStarter();
        return;
      }
      if (scene.kind === 'reveal' || scene.kind === 'partner') scene.pokemon = this.data.rivalStarter;
      if (scene.kind === 'reveal') scene.text = 'Kom maar tevoorschijn, mijn nieuwe partner! Ons avontuur begint nu!';
      story.duration = scene.duration; story.deadline = startAt + scene.duration;
      story.scene = scene; story.pending = false;
      this.paintScene(scene);
      if (['reveal', 'trainer-reveal'].includes(scene.kind)) {
        // Name, caption and accessible sprite appear only as the ball opens.
        // Timing matches the trainer's own QR reveal (2.4s shake, then summon).
        this.revealTimer = setTimeout(() => this.openBall(story, scene), this.motion.matches ? 0 : 2400);
      }
      this.timer = setTimeout(() => { if (this.story === story && story.scene === scene) this.nextScene(story.deadline); }, Math.max(0, story.deadline - performance.now()));
    }
    playPrologue() {
      const story = this.story;
      story.root.classList.add('story-intro-root');
      story.root.innerHTML = `<div class="story-meta"><span>Proloog</span>${this.musicTrack !== 'none' ? '<button type="button" class="story-music" data-story-music></button>' : ''}</div><div class="story-prologue"><div class="story-intro-orbit" aria-hidden="true"></div><div class="story-intro-ball" aria-hidden="true"><div class="summon-ball"><span class="ball-upper"></span><span class="ball-lower"></span><span class="ball-band"></span><span class="ball-button"></span></div></div><span class="chapter-kicker">Een nieuw avontuur. Samen met je bros.</span><h2>Pokébros</h2><p>Een wereld vol Pokémon.<br>Een verhaal dat wij samen schrijven.</p><button class="button" data-story-play="1">Begin hoofdstuk 1 ${this.icon('arrow')}</button></div>`;
      this.updateMusicButton();
      story.root.querySelector('[data-story-play]').focus({ preventScroll: true });
    }
    connectCeremony() {
      const story = this.story;
      // Keep a short, ordinary request running independently of SSE. Some
      // HTTPS tunnels buffer an open stream forever without reporting an error.
      this.ceremonyResume = () => { if (!document.hidden) void this.pollCast(story); };
      window.addEventListener('online', this.ceremonyResume);
      document.addEventListener('visibilitychange', this.ceremonyResume);
      void this.pollCast(story);
      if (typeof EventSource !== 'function') return;
      const feed = new EventSource('/api/trainer-portal/chapters/events');
      this.feed = feed;
      feed.addEventListener('cast', event => {
        if (this.story !== story || story.complete) return;
        story.disconnected = false;
        this.acceptCast(JSON.parse(event.data));
      });
      feed.addEventListener('open', () => {
        if (this.story !== story) return;
        void this.pollCast(story);
      });
      feed.addEventListener('denied', () => this.ceremonyDenied(story));
      feed.onerror = () => { void this.pollCast(story); };
    }
    async pollCast(story) {
      if (this.story !== story || story.complete || story.polling) return;
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
      story.polling = true;
      const update = story.castUpdate || 0;
      try {
        const data = await this.api('chapters/cast');
        if (this.story !== story || story.complete || (story.castUpdate || 0) !== update) return;
        story.disconnected = false;
        this.acceptCast(data);
      } catch (error) {
        if (this.story !== story || story.complete) return;
        if (error.code === 'forbidden') { this.ceremonyDenied(story); return; }
        if ((story.castUpdate || 0) === update) { story.disconnected = true; this.waitingLabel(); }
      } finally {
        story.polling = false;
        if (this.story === story && !story.complete) this.pollTimer = setTimeout(() => this.pollCast(story), CAST_POLL_MS);
      }
    }
    ceremonyDenied(story) {
      if (this.story !== story) return;
      this.stopStory(); this.message = 'Your admin session ended. Sign in again to play the chapter.'; this.render();
    }
    acceptCast(data) {
      if (!this.story || this.story.complete) return;
      if (data.version !== this.data.version) {
        this.stopStory(); this.message = 'The adventure was reset. Refresh the cast to start a new chapter.'; this.render(); return;
      }
      this.story.castUpdate = (this.story.castUpdate || 0) + 1;
      this.data.cast = data.cast;
      this.data.remainingStarters = data.remainingStarters;
      this.checkStarter(); this.waitingLabel();
    }
    waitingLabel() {
      const story = this.story;
      if (story?.scene?.kind !== 'starter') return;
      story.root.querySelector('.story-timer-copy').textContent = story.disconnected
        ? 'Verbinding herstellen… Je keuze blijft bewaard.' : 'Wachten op de scan · Neem rustig de tijd';
    }
    checkStarter() {
      const story = this.story, scene = story?.scene;
      if (scene?.kind !== 'starter') return;
      const trainer = this.data.cast.find(bro => bro.id === scene.character.id);
      if (!trainer) {
        // A disabled/removed bro must not leave the ceremony stuck forever.
        scene.kind = 'starter-skip'; scene.text = `${scene.character.name} doet nu niet mee. We gaan door naar de volgende bro.`;
        story.index++; story.pending = false; story.duration = DIALOGUE_MS; story.deadline = performance.now() + DIALOGUE_MS;
        this.paintScene(scene);
        this.timer = setTimeout(() => { if (this.story === story) this.nextScene(performance.now()); }, DIALOGUE_MS);
      } else if (trainer.pokemon) {
        const reveal = story.scenes[story.index + 1];
        reveal.pokemon = trainer.pokemon; reveal.character = trainer; reveal.speaker = trainer;
        this.nextScene(performance.now());
      }
    }
    openBall(story, scene) {
      if (this.story !== story || story.scene !== scene || scene.opened) return;
      scene.opened = true;
      const partner = story.root.querySelector('.story-partner');
      partner.classList.add('story-opened');
      partner.querySelector('.story-reveal-ball')?.setAttribute('aria-hidden', 'true');
      partner.insertAdjacentHTML('beforeend', `${this.pokemonArt(scene.pokemon)}<div class="story-partner-caption"><span>Eerste partner</span><strong>${this.escape(scene.pokemon.name)}</strong></div>`);
      this.bindImages(partner);
      story.root.querySelector('.story-line').textContent = this.openedText(scene);
      this.updateAdvanceButton();
    }
    async chooseStarter() {
      const story = this.story;
      if (!story || story.requesting) return;
      story.requesting = true; story.pending = true;
      const scene = { kind: 'rival', character: this.data.rival, text: 'Een nieuwe partner. Een nieuw begin…' };
      story.scene = scene;
      this.paintScene(scene);
      try {
        const result = await this.api('chapters/rival-starter', 'POST', {});
        if (this.story !== story || !this.active || this.disposed) return;
        this.data.rivalStarter = result.pokemon;
        this.render();
        this.nextScene(performance.now());
      } catch (error) {
        if (this.story !== story) return;
        const line = story.root.querySelector('.story-line');
        line.textContent = this.storyError(error); line.setAttribute('role', 'alert');
        story.root.querySelector('.story-timer-copy').innerHTML = '<button class="button secondary" data-story-retry>Opnieuw proberen</button>';
      } finally { story.requesting = false; }
    }
    revealText(name) { return `${name}, ik kies jou! Dit is onze eerste stap op weg naar de Pokémon League!`; }
    openedText(scene) {
      return scene.kind === 'trainer-reveal' ? scene.reaction.replace('{pokemon}', scene.pokemon.name) : this.revealText(scene.pokemon.name);
    }
    storyError(error) {
      if (error.code === 'rival-no-starters') return 'Alle twaalf starters zijn al gekozen. Er is geen vrije starter meer voor de rivaal.';
      if (error.code === 'forbidden') return 'Je sessie is verlopen. Sluit het verhaal en meld je opnieuw aan.';
      if (error.network) return 'Geen verbinding. Controleer je internetverbinding en probeer het opnieuw. Een opgeslagen partner blijft bewaard.';
      return 'De partner kon niet worden opgehaald. Probeer het opnieuw. Een opgeslagen partner blijft bewaard.';
    }
    measureDialogue() {
      const story = this.story, dialogue = story?.root.querySelector('.story-dialogue');
      if (!dialogue || story.complete) return;
      // Reserve enough room for every line before playback so the stage never
      // moves just because the next sentence wraps onto another line.
      const sample = dialogue.cloneNode(true);
      sample.setAttribute('aria-hidden', 'true'); sample.inert = true;
      Object.assign(sample.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none',
        width: `${dialogue.getBoundingClientRect().width}px`, minHeight: '0', height: 'auto', animation: 'none' });
      story.root.append(sample);
      const lines = [...story.scenes.filter(scene => scene.kind !== 'choose')];
      for (const scene of story.scenes.filter(scene => scene.kind === 'trainer-reveal')) lines.push({ ...scene,
        text: this.openedText({ ...scene, pokemon: scene.pokemon || { name: 'Charmander' } }) });
      if (story.chapter === 2) lines.push({ character: this.data.rival, text: this.storyError({ network: true }), error: true });
      let height = 0;
      for (const scene of lines) {
        sample.querySelector('.story-speaker').textContent = (scene.speaker || scene.character)?.name || 'Ons verhaal';
        sample.querySelector('.story-line').textContent = scene.text || this.revealText('Charmander');
        sample.querySelector('.story-timer-copy').innerHTML = scene.error
          ? '<button class="button secondary">Opnieuw proberen</button>'
          : scene.kind === 'starter' ? 'Verbinding herstellen… Je keuze blijft bewaard.' : `Automatisch over ${DIALOGUE_MS / 1000} s`;
        sample.querySelector('.story-timer').hidden = !!scene.error;
        height = Math.max(height, sample.getBoundingClientRect().height);
      }
      sample.remove();
      story.root.style.setProperty('--story-dialogue-height', `${Math.ceil(height)}px`);
    }
    paintScene(scene) {
      const story = this.story;
      if (!story) return;
      const { escape } = this, { character, pokemon } = scene, speaker = scene.speaker || character;
      const numbered = String(story.chapter).padStart(2, '0');
      const firstPaint = !story.root.querySelector('.story-stage');
      if (firstPaint) {
        story.root.innerHTML = `<div class="story-meta"><span>Hoofdstuk ${numbered}</span><span>${({1:'Onze eerste partners',2:'Een rivaal verschijnt',3:'Even op adem komen',4:'Goed voorbereid op pad'})[story.chapter]}</span>${this.musicTrack && this.musicTrack !== 'none' ? '<button type="button" class="story-music" data-story-music></button>' : ''}</div>
          <div class="story-stage"><div class="story-spotlight"></div><div class="story-orbit" aria-hidden="true"></div><div class="story-motes" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i style="--mote:${i}"></i>`).join('')}</div><div class="story-visual"></div></div>
          <div class="story-dialogue"><div class="story-avatar"></div><div class="story-speech"><strong class="story-speaker"></strong><p class="story-line" aria-live="polite" aria-atomic="true"></p><div class="story-timer-label"><span class="story-timer-copy"></span><button type="button" class="story-advance" data-story-next aria-label="Volgende dialoog" aria-keyshortcuts="Enter Space">Verder ${this.icon('arrow')}</button></div><div class="story-timer" role="progressbar" aria-label="Tijd tot de volgende tekst" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><span></span></div></div></div>`;
      }
      this.updateMusicButton();
      const visualKey = JSON.stringify([scene.kind === 'title' ? 'title' : 'character',
        scene.kind === 'title' ? scene.title : null, character?.id, character?.name,
        character?.artwork?.front?.url, character?.artwork?.avatar?.url]);
      if (visualKey !== story.visualKey) {
        let stage;
        if (scene.kind === 'title') {
          stage = `<div class="story-title"><span class="story-title-number" aria-hidden="true">${numbered}</span><span class="chapter-kicker">Het Pokébros-verhaal</span><h3>${escape(scene.title)}</h3><span class="story-title-rule"></span></div>`;
        } else {
          stage = `<div class="story-duo">${this.characterArt(character)}<div class="story-companion"></div></div>`;
        }
        const visual = story.root.querySelector('.story-visual');
        visual.innerHTML = stage;
        this.bindImages(visual);
        story.visualKey = visualKey;
        story.partnerKey = null;
      }
      const summoning = ['reveal', 'trainer-reveal'].includes(scene.kind);
      const waiting = scene.kind.startsWith('starter');
      const partnerKey = JSON.stringify([pokemon ? 'partner' : waiting ? 'waiting' : scene.kind, scene.topic,
        pokemon?.id, pokemon?.species, pokemon?.gender, this.motion.matches]);
      const companion = story.root.querySelector('.story-companion');
      if (companion && partnerKey !== story.partnerKey) {
        const ball = '<div class="summon-ball"><span class="ball-upper"></span><span class="ball-lower"></span><span class="ball-band"></span><span class="ball-button"></span></div>';
        companion.innerHTML = scene.kind === 'lesson' ? ChapterLessons.html(scene.topic, this) : pokemon || waiting
          ? `<div class="story-partner ${summoning ? 'story-summoning' : ''} ${scene.opened ? 'story-opened' : ''} ${waiting ? 'story-waiting' : ''}"><div class="story-partner-halo"></div>${waiting || summoning && !scene.opened ? `<div class="story-reveal-ball" aria-label="Mysterieuze Pokébal">${ball}</div>` : ''}${pokemon && (!summoning || scene.opened) ? `${this.pokemonArt(pokemon)}<div class="story-partner-caption"><span>Eerste partner</span><strong>${escape(pokemon.name)}</strong></div>` : ''}${waiting ? `<div class="story-waiting-caption"><span>Jouw eerste partner</span><strong>${escape(character.name)}</strong></div>` : ''}</div>`
          : `<div class="story-rival-title"><span class="chapter-kicker">${scene.kind === 'professor' ? 'Welkom in de wereld van Pokémon' : 'Een toekomstige kampioen'}</span><h3>${escape(character.name)}</h3></div>`;
        this.bindImages(companion); story.partnerKey = partnerKey;
      }
      story.root.querySelector('.story-stage').dataset.scene = scene.kind;
      if (scene.topic) story.root.querySelector('.story-stage').dataset.topic = scene.topic;
      else delete story.root.querySelector('.story-stage').dataset.topic;
      const portraitKey = JSON.stringify([speaker?.id, speaker?.name, speaker?.artwork?.avatar?.url]);
      if (portraitKey !== story.portraitKey) {
        const avatar = story.root.querySelector('.story-avatar');
        avatar.innerHTML = this.portrait(speaker); this.bindImages(avatar);
        story.portraitKey = portraitKey;
      }
      story.root.querySelector('.story-speaker').textContent = speaker?.name || 'Ons verhaal';
      const line = story.root.querySelector('.story-line');
      line.textContent = scene.opened ? this.openedText(scene) : scene.text;
      line.removeAttribute('role');
      if (!this.motion.matches) {
        line.getAnimations().forEach(animation => animation.cancel());
        line.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 180 });
      }
      story.root.querySelector('.story-timer-copy').innerHTML = `${story.pending ? 'Partner wordt opgeslagen…' : 'Automatisch'}<span class="story-countdown"></span>`;
      const timer = story.root.querySelector('.story-timer');
      timer.hidden = !!story.pending;
      timer.firstElementChild.style.transform = 'scaleX(1)';
      story.lastSecond = null;
      this.waitingLabel();
      this.updateAdvanceButton();
      if (firstPaint) this.measureDialogue();
    }
    tick() {
      const story = this.story;
      if (!story || story.complete) return;
      if (!story.pending) {
        const remaining = Math.max(0, story.deadline - performance.now());
        const bar = story.root.querySelector('.story-timer');
        if (bar) {
          bar.firstElementChild.style.transform = `scaleX(${Math.min(1, remaining / story.duration)})`;
          const seconds = Math.ceil(remaining / 1000);
          if (seconds !== story.lastSecond) {
            story.lastSecond = seconds;
            story.root.querySelector('.story-countdown').textContent = ` over ${seconds} s`;
            bar.setAttribute('aria-valuenow', Math.round(remaining / story.duration * 100));
            bar.setAttribute('aria-valuetext', `${seconds} seconden resterend`);
          }
        }
      }
      this.frame = requestAnimationFrame(() => this.tick());
    }
    finish() {
      const story = this.story;
      story.complete = true;
      clearTimeout(this.timer); clearTimeout(this.revealTimer); cancelAnimationFrame(this.frame); this.disconnectCeremony();
      this.paintEnding();
      return this.saveCompletion();
    }
    paintEnding() {
      const story = this.story;
      const next = story.chapter + 1;
      const available = !story.saving && !story.saveError && next <= 4 && this.unlocked(next) && (next !== 2 || this.data.rivalStarter || this.data.remainingStarters);
      const reason = story.saving ? 'Voortgang wordt opgeslagen.' : story.chapter === 4 ? 'Er is nog geen volgend hoofdstuk.' : story.chapter === 2 ? 'Eerst moet elke actieve bro de eerste missie tegen de rivaal winnen.' : 'Het volgende hoofdstuk is nog niet beschikbaar.';
      const dialogue = story.root.querySelector('.story-dialogue');
      dialogue.classList.add('story-complete');
      dialogue.classList.remove('story-can-advance');
      dialogue.innerHTML = `<div class="story-ending-actions" aria-label="Hoofdstuk voltooid"><button class="button" ${story.saveError ? 'data-story-save' : available ? `data-story-play="${next}"` : `disabled title="${reason}" aria-label="Volgend hoofdstuk. ${reason}"`}>${story.saveError ? 'Opnieuw opslaan' : `Volgend hoofdstuk ${this.icon('arrow')}`}</button><button class="button secondary" data-action="close">Terug naar hoofdstukken</button></div>${story.saveError ? '<p class="story-navigation-error" role="alert">Je voortgang kon niet worden opgeslagen. Herstel de verbinding en probeer het opnieuw om verder te gaan.</p>' : !available && !story.saving && story.chapter === 2 ? `<p class="story-navigation-error">${reason}</p>` : ''}`;
    }
    async saveCompletion() {
      const story = this.story;
      if (!story?.complete || story.saving) return;
      story.saving = true; story.saveError = false; this.paintEnding();
      try {
        const result = await this.api('chapters/complete', 'POST', { chapter: story.chapter, version: story.version });
        if (this.disposed || this.data.version !== story.version) return;
        this.data.progress = result.progress; this.data.rivalChallenge = result.rivalChallenge; this.render();
      } catch {
        story.saveError = true;
      } finally {
        story.saving = false;
        if (this.story === story) {
          this.paintEnding();
          story.root.querySelector('.story-complete button:not(:disabled)').focus({ preventScroll: true });
        }
      }
    }
    prepareMusic(chapter) {
      const track = this.data?.music?.[chapter] || 'none';
      const source = this.data?.musicUrls?.[chapter] || `/portal/assets/battle/${encodeURIComponent(track)}.mp3`;
      if (!this.music) { this.music = new Audio(); this.music.volume = .3; this.music.loop = true; }
      if (track !== this.musicTrack || source !== this.musicSource) {
        this.music.pause(); this.musicTrack = track; this.musicSource = source;
        if (track === 'none') { this.music.removeAttribute('src'); this.music.load(); }
        else this.music.src = source;
      }
      this.music.currentTime = 0; this.playMusic();
    }
    playMusic() {
      if (!this.music || !this.musicTrack || this.musicTrack === 'none') return;
      if (!this.musicWanted || !this.active || document.hidden) { this.music.pause(); return; }
      this.music.play().then(() => { this.musicBlocked = false; this.updateMusicButton(); }).catch(() => { this.musicBlocked = true; this.updateMusicButton(); });
    }
    updateMusicButton() {
      const button = this.story?.root.querySelector('[data-story-music]');
      if (!button) return;
      button.textContent = this.musicBlocked ? 'Muziek afspelen' : this.musicWanted ? 'Muziek aan' : 'Muziek uit';
      button.setAttribute('aria-pressed', String(this.musicWanted && !this.musicBlocked));
    }
    stopStory() {
      this.music?.pause();
      clearTimeout(this.timer); clearTimeout(this.revealTimer); cancelAnimationFrame(this.frame); this.disconnectCeremony();
      const story = this.story;
      if (!story) return;
      this.story = null;
      story.dialog.removeEventListener('close', this.closed);
      story.dialog.removeEventListener('click', this.storyClick);
      story.dialog.removeEventListener('keydown', this.storyKey);
      story.dialog.removeAttribute('lang');
      if (story.dialog.open) story.dialog.close();
      if (this.active && this.root.isConnected) this.root.querySelector(`[data-chapter="${story.chapter}"]`)?.focus({ preventScroll: true });
    }
    disconnectCeremony() {
      this.feed?.close(); this.feed = null;
      clearTimeout(this.pollTimer); this.pollTimer = null;
      if (this.ceremonyResume) {
        window.removeEventListener('online', this.ceremonyResume);
        document.removeEventListener('visibilitychange', this.ceremonyResume);
        this.ceremonyResume = null;
      }
    }
    activate() { this.active = true; }
    deactivate() { this.active = false; this.operation++; this.stopStory(); }
    dispose() { this.disposed = true; clearInterval(this.progressTimer); this.deactivate(); this.motion.removeEventListener('change', this.motionChanged); window.removeEventListener('resize', this.resized); document.removeEventListener('visibilitychange', this.musicVisibility); if (this.music) { this.music.removeAttribute('src'); this.music.load(); } }
  };
})();
