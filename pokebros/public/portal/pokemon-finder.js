'use strict';

(() => {
	const { document, location } = globalThis;
	const PAGE_SIZE = 24;
	const normalize = value => value.toLowerCase().replace(/♀/g, 'f').replace(/♂/g, 'm').replace(/[^a-z0-9]/g, '');
	const statLabels = { hp: 'HP', atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed' };

	globalThis.PokemonFinder = class PokemonFinder {
		constructor(root, helpers) {
			this.root = root;
			Object.assign(this, helpers);
			this.pokemon = [];
			this.moves = {};
            this.starters = new Set();
			this.icons = {};
			this.idleSprites = {};
			this.canManageQr = helpers.canManageQr === true;
			this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
			this.refreshMotion = () => {
				for (const root of [this.root, this.detailDialog].filter(Boolean)) {
					const animate = this.active && !this.disposed && !document.hidden && !this.reducedMotion.matches && (root === this.root || root.open);
					for (const art of root.querySelectorAll('[data-idle-file]')) {
						const existing = art.querySelector('.pokemon-idle-image');
						if (!animate) {
							existing?.remove(); art.classList.remove('idle-ready');
						} else if (!existing) {
							const image = new Image();
							image.className = 'pokemon-idle-image'; image.alt = ''; image.decoding = 'async';
							image.addEventListener('load', () => { if (image.parentElement === art) art.classList.toggle('idle-ready', image.naturalWidth > 0); });
							image.addEventListener('error', () => { if (image.parentElement === art) art.classList.remove('idle-ready'); });
							image.src = `/portal/assets/pokemon-idle/${art.dataset.idleFile}`;
							art.append(image);
						}
					}
				}
			};
			this.reducedMotion.addEventListener('change', this.refreshMotion);
			document.addEventListener('visibilitychange', this.refreshMotion);
			this.cacheSprites = () => {
				if (!this.active) return;
				for (const root of [this.root, this.detailDialog].filter(Boolean)) {
					root.querySelectorAll('.pokemon-idle-image').forEach(image => { image.parentElement.classList.remove('idle-ready'); image.remove(); });
				}
				this.refreshMotion();
			};
			navigator.serviceWorker?.addEventListener('controllerchange', this.cacheSprites);
			this.active = true;
			this.syncFilters(location.search);
			root.addEventListener('input', event => {
				if (event.target.id !== 'pokemon-search') return;
				this.filters.q = event.target.value;
				this.page = 1;
				this.renderResults();
			});
			root.addEventListener('change', event => {
				const field = event.target.dataset.filter;
				if (!field) return;
				this.filters[field] = field === 'forms' ? event.target.checked : event.target.value;
				this.page = 1;
				this.renderResults();
			});
			root.addEventListener('click', event => {
				const target = event.target.closest('button');
				if (!target || target.disabled) return;
				if (target.dataset.pokemon) this.showDetails(target.dataset.pokemon);
				const action = target.dataset.finderAction;
				if (action === 'retry') void this.load();
				if (action === 'reset') {
					this.filters = { q: '', type: '', gen: '', forms: false, sort: 'number' };
					this.page = 1;
					this.render();
					this.root.querySelector('#pokemon-search').focus();
				}
				if (action === 'previous' || action === 'next') {
					this.page += action === 'next' ? 1 : -1;
					this.renderResults();
					this.root.querySelector('#pokemon-results-title').focus({ preventScroll: true });
					this.root.querySelector('.finder-summary').scrollIntoView({ block: 'start' });
				}
			});
		}
		syncFilters(search) {
			if (search === this.search) return;
			this.search = search;
			const params = new URLSearchParams(search);
			this.filters = {
				q: (params.get('q') || '').slice(0, 100), type: params.get('type') || '', gen: params.get('gen') || '',
				forms: params.get('forms') === '1', sort: params.get('sort') || 'number',
			};
			this.page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
			if (this.pokemon.length) this.render();
		}
		activate() { this.active = true; this.refreshMotion(); }
		deactivate() { this.active = false; this.refreshMotion(); this.releaseDialog(); }
		releaseDialog() {
			this.detailDialog?.removeEventListener('close', this.refreshMotion);
			this.detailDialog = null;
		}
		dispose() {
			this.disposed = true; this.deactivate();
			this.reducedMotion.removeEventListener('change', this.refreshMotion);
			document.removeEventListener('visibilitychange', this.refreshMotion);
			navigator.serviceWorker?.removeEventListener('controllerchange', this.cacheSprites);
		}
		async load() {
			this.root.innerHTML = '<div class="loading-state" role="status">Opening the Pokédex…</div>';
			try {
				const [catalog, icons, idleSprites] = await Promise.all([
					this.api('pokemon').then(catalog => {
						if (!this.disposed) PokeOffline.savePokedex(catalog);
						this.offline = false;
						return catalog;
					}).catch(error => {
						const saved = error.network && PokeOffline.pokedex();
						if (!saved?.pokemon?.length) throw error;
						this.offline = true;
						return saved;
					}),
					fetch('/portal/assets/pokemon-icons.json').then(response => {
						if (!response.ok) throw new Error('Icons unavailable');
						return response.json();
					}).catch(() => ({})),
					fetch('/portal/assets/pokemon-idle.json').then(response => response.ok ? response.json() : {}).catch(() => ({})),
				]);
				if (this.disposed) return;
				this.pokemon = catalog.pokemon;
				this.moves = catalog.moves || {};
                this.starters = new Set(catalog.starters || []);
				this.icons = icons;
				this.idleSprites = idleSprites;
				this.types = [...new Set(this.pokemon.flatMap(pokemon => pokemon.types))].sort();
				this.generations = [...new Set(this.pokemon.map(pokemon => pokemon.gen))].sort((a, b) => a - b);
				if (!this.types.includes(this.filters.type)) this.filters.type = '';
				if (!this.generations.includes(Number(this.filters.gen))) this.filters.gen = '';
				if (!['number', 'name', 'stats'].includes(this.filters.sort)) this.filters.sort = 'number';
				this.render();
			} catch (error) {
				if (this.disposed) return;
				this.root.innerHTML = `<div class="finder-error"><div class="notice error" role="alert">${this.escape(error.message)}</div><button type="button" class="button secondary" data-finder-action="retry">Try again</button></div>`;
			}
		}
		render() {
			const option = (value, label, selected) => `<option value="${this.escape(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${this.escape(label)}</option>`;
			this.root.innerHTML = `${this.offline ? '<div class="offline-banner" role="status"><span></span>Offline · showing the saved Pokédex</div>' : ''}<div class="finder-controls"><label class="field finder-search"><span class="field-label">Find a Pokémon</span><span class="input-wrap">${this.icon('search')}<input id="pokemon-search" type="search" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Name or Pokédex number…" value="${this.escape(this.filters.q)}"></span></label><label class="field"><span class="field-label" id="pokemon-type-label">Type</span><select data-filter="type" aria-labelledby="pokemon-type-label">${option('', 'All types', this.filters.type)}${this.types.map(type => option(type, type, this.filters.type)).join('')}</select></label><label class="field"><span class="field-label" id="pokemon-gen-label">Generation</span><select data-filter="gen" aria-labelledby="pokemon-gen-label">${option('', 'All generations', this.filters.gen)}${this.generations.map(gen => option(gen, `Gen ${gen} · ${{ 1: 'Kanto', 2: 'Johto', 3: 'Hoenn', 4: 'Sinnoh' }[gen]}`, this.filters.gen)).join('')}</select></label><label class="field"><span class="field-label" id="pokemon-sort-label">Sort by</span><select data-filter="sort" aria-labelledby="pokemon-sort-label">${[['number', 'Pokédex number'], ['name', 'Name A–Z'], ['stats', 'Base stat total']].map(([value, label]) => option(value, label, this.filters.sort)).join('')}</select></label><div class="finder-options"><label class="checkbox-field"><input type="checkbox" data-filter="forms" ${this.filters.forms ? 'checked' : ''}>Include forms</label><button type="button" class="text-button" data-finder-action="reset">Reset filters</button></div></div><div class="finder-summary"><h2 id="pokemon-results-title" tabindex="-1">Explore the Pokédex</h2><span id="pokemon-result-count" role="status" aria-live="polite"></span></div><div id="pokemon-results" class="pokemon-grid"></div><nav class="finder-pagination" aria-label="Pokémon results pages"><button type="button" class="button secondary" data-finder-action="previous">Previous</button><span id="pokemon-page-count"></span><button type="button" class="button secondary" data-finder-action="next">Next</button></nav>`;
			this.renderResults();
		}
		renderResults() {
			const query = normalize(this.filters.q.trim());
			const numericQuery = /^#?\d+$/.test(this.filters.q.trim()) ? Number(this.filters.q.trim().replace('#', '')) : null;
			const matches = this.pokemon.filter(pokemon =>
				(this.filters.forms || !pokemon.forme) &&
				(!this.filters.type || pokemon.types.includes(this.filters.type)) &&
				(!this.filters.gen || pokemon.gen === Number(this.filters.gen)) &&
				(!query || (numericQuery !== null ? pokemon.num === numericQuery : normalize(pokemon.name).includes(query)))
			);
			if (this.filters.sort === 'name') matches.sort((a, b) => a.name.localeCompare(b.name));
			if (this.filters.sort === 'stats') matches.sort((a, b) => b.bst - a.bst || a.num - b.num);
			const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
			this.page = Math.min(Math.max(1, this.page), pages);
			const offset = (this.page - 1) * PAGE_SIZE;
			this.root.querySelector('#pokemon-result-count').textContent = `${matches.length.toLocaleString('en-US')} Pokémon found`;
			const visible = matches.slice(offset, offset + PAGE_SIZE);
			this.root.querySelector('#pokemon-results').innerHTML = matches.length ? visible.map(pokemon => `<article class="pokemon-card" aria-label="${this.escape(pokemon.name)}"><button type="button" class="pokemon-card-detail" data-pokemon="${this.escape(pokemon.id)}" aria-label="View ${this.escape(pokemon.name)}" aria-haspopup="dialog"><span class="pokemon-card-top"><span>#${String(pokemon.num).padStart(3, '0')}</span><span>Gen ${pokemon.gen}</span></span>${this.sprite(pokemon)}<strong class="pokemon-name">${this.escape(pokemon.name)}</strong><span class="pokemon-types">${this.typeBadges(pokemon)}</span><span class="pokemon-card-bottom"><span>${this.starters.has(pokemon.id) ? '<span class="starter-card-marker">Starter</span>' : this.escape(pokemon.forme || 'Base form')}</span><span>BST <strong>${pokemon.bst}</strong></span></span></button></article>`).join('') : '<div class="finder-empty"><span class="pokeball-mark" aria-hidden="true"></span><h3>No Pokémon found</h3><p>Try another name, clear a filter, or turn on Include forms.</p><button type="button" class="button secondary" data-finder-action="reset">Reset filters</button></div>';
			this.root.querySelector('#pokemon-page-count').textContent = `Page ${this.page} of ${pages}`;
			this.root.querySelector('[data-finder-action="previous"]').disabled = this.page === 1;
			this.root.querySelector('[data-finder-action="next"]').disabled = this.page === pages;
			this.root.querySelector('.finder-pagination').hidden = pages === 1;
			this.saveFilters();
			this.refreshMotion();
		}
		saveFilters() {
			if (!this.active || this.disposed) return;
			const url = new URL(location.href);
			for (const key of ['q', 'type', 'gen', 'forms', 'sort', 'page']) url.searchParams.delete(key);
			for (const [key, value] of Object.entries(this.filters)) {
				if (value && !(key === 'sort' && value === 'number')) url.searchParams.set(key, value === true ? '1' : value);
			}
			if (this.page > 1) url.searchParams.set('page', this.page);
			this.search = url.search;
			this.replaceUrl(url);
		}
		typeBadges(pokemon) {
			return pokemon.types.map(type => `<span class="type-badge type-${normalize(type)}">${this.escape(type)}</span>`).join('');
		}
		sprite(pokemon) {
			const index = this.icons[pokemon.id] ?? 0;
			const file = this.idleSprites[pokemon.id]?.file;
			return `<span class="dex-art" aria-hidden="true" ${file ? `data-idle-file="${this.escape(file)}"` : ''}><span class="dex-sprite" style="background-position:-${(index % 12) * 40}px -${Math.floor(index / 12) * 30}px"></span></span>`;
		}
		learnableMoves(pokemon) {
			const available = Array.isArray(pokemon.learnset) && pokemon.learnset.every(move => this.moves[move.id]);
			const moves = available ? pokemon.learnset.map(move => ({ ...this.moves[move.id], level: move.level }))
				.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)) : [];
			return `<section class="pokemon-detail-section pokedex-learnset" aria-labelledby="pokedex-moves-title"><h3 id="pokedex-moves-title">Level-up moves${available ? `<span>${moves.length} moves</span>` : ''}</h3>
				${available ? `<p class="pokedex-moves-intro">Generation 4 · Listed by required level. These are the level-up moves available in Edit Pokémon once your partner reaches that level.</p>
				<div class="summary-moves">${moves.map(move => `<article class="summary-move" data-learnset-move="${this.escape(move.id)}"><div class="summary-move-heading"><h4>${this.escape(move.name)}</h4><span class="pokedex-move-level" title="Required level">Level ${move.level}</span></div>${PokemonSummary.movePills(move, this)}<div class="summary-move-description"><p>${this.escape(move.description)}</p></div></article>`).join('')}</div>${moves.length ? '' : '<p>No level-up moves are listed for this Pokémon.</p>'}`
				: '<p>Connect and reopen the Pokédex to save move details for offline browsing.</p>'}</section>`;
		}
		showDetails(id) {
			const pokemon = this.pokemon.find(pokemon => pokemon.id === id);
			if (!pokemon) return;
			const relatives = [pokemon.prevo, ...pokemon.evos].filter(Boolean);
			const forms = this.pokemon.filter(other => other.baseSpecies === pokemon.baseSpecies && other.id !== pokemon.id);
			const related = (name, label) => {
				const entry = this.pokemon.find(entry => entry.name === name);
				return entry ? `<button type="button" class="related-pokemon" data-pokedex-related="${this.escape(entry.id)}">${this.sprite(entry)}<span><small>${label}</small>${this.escape(name)}</span></button>` : '';
			};
			this.openDialog(pokemon.name, `<div class="pokemon-detail-hero">${this.sprite(pokemon)}<div><p class="dex-number">#${String(pokemon.num).padStart(3, '0')} · Generation ${pokemon.gen}</p><div class="pokemon-types">${this.typeBadges(pokemon)}</div><p>${this.escape(pokemon.forme || 'Base form')} · ${pokemon.heightm} m · ${pokemon.weightkg} kg</p></div></div><section class="pokemon-detail-section"><h3>Base stats <span>Total ${pokemon.bst}</span></h3><dl class="pokemon-stats">${Object.entries(statLabels).map(([key, label]) => `<div class="pokemon-stat"><dt>${label}</dt><dd><span class="stat-track" aria-hidden="true"><span style="width:${Math.min(100, pokemon.baseStats[key] / 255 * 100)}%"></span></span><strong>${pokemon.baseStats[key]}</strong></dd></div>`).join('')}</dl></section><section class="pokemon-detail-section"><h3>Abilities</h3><div class="pokemon-abilities">${pokemon.abilities.map(ability => `<div><h4>${this.escape(ability.name)}</h4><p>${this.escape(ability.description || 'No description available.')}</p></div>`).join('')}</div></section><section class="pokemon-detail-section"><h3>Evolution</h3>${relatives.length ? `<div class="related-list">${relatives.map(name => related(name, name === pokemon.prevo ? 'Evolves from' : 'Evolves into')).join('')}</div>` : '<p>No direct evolutions for this form.</p>'}</section>${forms.length ? `<section class="pokemon-detail-section"><h3>Other forms</h3><div class="related-list">${forms.map(form => related(form.name, form.forme || 'Base form')).join('')}</div></section>` : ''}${this.learnableMoves(pokemon)}${this.canManageQr ? `<section class="starter-qr-section"><h3>A Pokémon gift</h3><p>Create a single-use or reusable gift QR for this Pokémon. Printed cards keep the Pokémon a surprise.</p><button type="button" class="button" data-gift-qr="${pokemon.id}">Create gift QR</button></section>` : ''}<div class="dialog-actions"><button type="button" class="button secondary" data-action="close">Close</button></div>`);
			const dialog = document.getElementById('dialog');
			this.releaseDialog();
			this.detailDialog = dialog;
			dialog.addEventListener('close', this.refreshMotion);
			this.refreshMotion();
			dialog.classList.add('pokemon-dialog');
			dialog.querySelector('[data-gift-qr]')?.addEventListener('click', () => StarterPrint.open(pokemon.id, { api: this.api, escape: this.escape, openDialog: this.openDialog }));
			dialog.scrollTop = 0;
			for (const button of dialog.querySelectorAll('[data-pokedex-related]')) {
				button.addEventListener('click', () => {
					const id = button.dataset.pokedexRelated;
					this.showDetails(id);
					dialog.querySelector('.dialog-close').focus({ preventScroll: true });
				});
			}
		}
	};
})();
