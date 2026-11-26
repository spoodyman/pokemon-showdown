'use strict';

(() => {
	const { document, location, PokemonFinder } = globalThis;
	let route = location.pathname.replace(/\/$/, '') || '/';
	const paths = {
        heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
        music: 'M9 18V5l12-2v13M9 8l12-2M9 18a3 3 0 1 1-3-3c2 0 3 1 3 3M21 16a3 3 0 1 1-3-3c2 0 3 1 3 3',
        coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M10 17V7h3a3 3 0 0 1 0 6h-3',
        gift: 'M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8H8a3 3 0 1 1 3-3l1 3zM12 8h4a3 3 0 1 0-3-3l-1 3z',
		user: 'M20 21v-2a7 7 0 0 0-14 0v2M13 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
		lock: 'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
		shield: 'M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7zM8 12l3 3 5-6',
		eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
		book: 'M12 5v15M12 5C8 2 3 3 3 3v16s5-1 9 1c4-2 9-1 9-1V3s-5-1-9 2',
		plus: 'M12 5v14M5 12h14',
		key: 'M14 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 12l9 9M17 17l3-3M19 19l3-3',
		power: 'M12 2v9M7 5a9 9 0 1 0 10 0',
		search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0M15 15l6 6',
		close: 'M6 6l12 12M6 18 18 6',
		logout: 'M10 3H4v18h6M10 12h11M17 8l4 4-4 4',
		play: 'm8 4 12 8-12 8z',
		check: 'M5 12l4 4L19 6',
        scan: 'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h3v3h-3z',
        box: 'M3 7l9-4 9 4v13H3zM3 7l9 4 9-4M12 11v9',
        image: 'M3 3h18v18H3zM3 17l6-6 4 4 4-4 4 4M14 7h.01',
        arrow: 'M4 12h16M14 6l6 6-6 6',
        download: 'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5',
        impact: 'm12 2 2.5 6 6-2.5-2.5 6 4 3.5-6 1-1 6-4-5-6 3 2-6-5-3 6-2z',
        orb: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 11v2',
        modifiers: 'M5 3v8M5 15v6M12 3v3M12 10v11M19 3v12M19 19v2M2 11h6v4H2zM9 6h6v4H9zM16 15h6v4h-6z',
        charges: 'M3 6h15v12H3zM21 10v4M7 9v6M11 9v6M15 9v6',
        bolt: 'm13 2-9 12h7l-1 8 10-13h-8z',
        target: 'M20 12a8 8 0 1 1-8-8M16 12a4 4 0 1 1-4-4M12 12l9-9M17 3h4v4',
        bag: 'M7 8V6a5 5 0 0 1 10 0v2M5 8h14l2 13H3zM8 13h8v5H8z',
        potion: 'M9 2h6v4H9zM9 6v3L6 12v9h12v-9l-3-3V6M9 16h6M12 13v6',
        refresh: 'M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M18 18A8 8 0 0 1 4 12',
	};
	const errorKeys = {
        'music-request': 'Choose a song from the list for this mission or chapter.',
        'battle-request-conflict': 'This request belongs to another match. Refresh battles.',
        'battle-self': 'Choose another bro to battle.',
        'battle-opponent-unready': 'This bro needs a starter before battling.',
        'battle-challenge-pending': 'Cancel your pending challenge before inviting another bro.',
        'battle-challenge-missing': 'This challenge is unavailable. Refresh battles.',
        'battle-items-disabled': 'Bro battles allow held items only. Bag items cannot be used.',
        'shop-request': 'Choose an item and a whole quantity from 1 to 999.',
        'shop-conflict': 'This trade was already used for a different request. Refresh the shop.',
        'shop-locked': 'Complete Chapter 4 to unlock the Poké Mart.',
        'center-locked': 'Complete Chapter 3 to unlock the Pokémon Center.',
        'center-empty': 'Choose your first partner before visiting the Center.',
        'center-healthy': 'Your whole party is already fully rested. No coin was spent.',
        'center-coins': 'You need 1 Pokécoin to restore your whole party.',
        'shop-coins': 'You do not have enough Pokécoins for this purchase.',
        'shop-stock': 'You no longer have enough of this item in your bag. Refresh the shop.',
        'shop-capacity': 'Your bag or wallet is full.',
        'item-limit': 'Only one of each battle-benefit held item is allowed per trainer, including the bag, party and Pokébox.',
        'item-holder': 'This item cannot be held by this Pokémon.',
        'gift-request': 'Choose an item or Pokécoins with a whole amount from 1 to 999, or one Pokémon.',
        'gift-recipient': 'This bro could not be found. Refresh Your bros.',
        'gift-inactive': 'Enable this bro’s access before giving gifts.',
        'gift-starter': 'This bro needs one of the 12 starters as their first partner. Reopen Give to refresh their choices.',
        'gift-conflict': 'This gift request was already used for a different gift. Close and reopen Give.',
        'gift-bag-full': 'This bro’s bag cannot hold that many items.',
        'gift-wallet-full': 'This bro’s wallet cannot hold that many Pokécoins.',
		login: 'Gamertag or sign-in details are incorrect, or access is disabled.',
		gamertag: 'Use 3–20 letters, numbers, spaces, underscores or hyphens. Start with a letter or number.',
		password: 'Use a password between 12 and 128 characters.',
		duplicate: 'That gamertag is already in use.',
		forbidden: 'Your session has expired or you do not have access. Please sign in again.',
        'trainer-missing': 'This bro could not be found. Refresh Your bros and try again.',
		missing: 'This trainer could not be found or is already an administrator.',
		inactive: 'Enable this trainer’s access before making them an admin.',
		rate: 'Too many attempts. Please try again in 15 minutes.',
		request: 'Please check your details and try again.',
		server: 'The server is unavailable. Please try again.',
        'invalid-starter-code': 'That starter code is not valid. Scan a Pokébros mystery starter card.',
        'starter-code-used': 'This single-use code has already been claimed. Choose another mystery card.',
        'starter-already-chosen': 'You have already chosen your starter. Your partner is waiting in your collection.',
        'starter-code-request': 'Choose one of the 12 starters and a valid code type.',
        'gift-code-request': 'Choose a supported Pokémon and a valid gift code type.',
        'invalid-gift-code': 'That gift code is not valid. Scan a Pokébros gift QR card.',
        'gift-code-used': 'This single-use gift has already been claimed. Choose another gift card.',
        'last-party-member': 'Keep at least one Pokémon in your party.',
        'party-full': 'Your party already has six Pokémon. Send one to your Pokébox first.',
        'pokemon-missing': 'This Pokémon could not be found in your collection.',
        'pokemon-nature': 'Choose a valid nature for your Pokémon.',
        'pokemon-ability': 'Choose one of this Pokémon’s available abilities.',
        'pokemon-moves': 'Choose between one and four different moves.',
        'pokemon-move-level': 'This Pokémon cannot learn that move at its current level. Reopen the editor to refresh the available moves.',
        'starter-required': 'Choose one of the 12 starters first, then scan this gift again. Your gift code has not been used.',
        'artwork-invalid': 'This image could not be read. Choose another PNG, JPEG or WebP image.',
        'artwork-size': 'The image is too large. Choose a smaller image and try again.',
        'artwork-missing': 'This character or image could not be found. Refresh the list and try again.',
        'npc-name': 'Enter an NPC name between 1 and 40 characters, without line breaks.',
        'npc-missing': 'This NPC could not be found. Refresh the list and try again.',
        'chapter-locked': 'Finish the previous chapter to unlock this one.',
        'rival-no-starters': 'All 12 starters have been chosen. The rival needs an unchosen starter.',
        'mission-locked': 'The rival needs to choose a starter in Chapter 2 first.',
        'mission-completed': 'You already won this mission. It cannot be replayed.',
        'mission-starter': 'Choose your starter before battling the rival.',
        'battle-active': 'Finish or leave your rival battle in Missions before editing, moving or using items on Pokémon.',
        'battle-missing': 'This battle could not be found. Refresh Missions.',
        'battle-choice': 'That action is unavailable. Refresh the battle and choose again.',
        'potion-unavailable': 'A Potion needs an active Pokémon with missing HP. It cannot revive a fainted Pokémon.',
        'item-empty': 'You have none of this item left.',
        'item-request': 'Choose a compatible item from your bag.',
        'item-conflict': 'This request was already used for another item. Reopen Use item.',
        'evolution-unavailable': 'This item cannot evolve this Pokémon. Check its form and gender.', 'item-no-effect': 'This item would have no effect. It has not been spent.',
        'battle-unhealthy': 'Revive a party member before starting a battle.',
        'reset-confirmation': 'Type RESET exactly to confirm the adventure reset.',
        'adventure-reset': 'An admin reset the adventure. Your progress has been refreshed. Review the current screen before continuing.',
	};
	const state = { account: null, accounts: [], adminCode: false, admin: route === '/admin' || route.startsWith('/admin/'), message: null, offline: false };
	let adventure, activeView, sessionKey, authGeneration = 0, finderUrl = '/admin/pokemon', pokedexUrl = '/pokedex';
	const views = new Map();
	let artworkEditor, giftDialog, trainerOverview, rosterGeneration = 0;
    let initializing = false, authenticating = false;
    let progressVersion = PokeOffline.progressVersion(), progressRefresh;
	const app = document.getElementById('app');
	const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const t = key => key;
	const text = key => escape(t(key));
	const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.shield}"/></svg>`;
	const button = (key, action, cls = 'text-button', symbol = '') => `<button type="button" class="${cls}" data-action="${action}">${symbol ? icon(symbol) : ''}${text(key)}</button>`;
	const notice = (message, type = 'error') => `<div class="notice ${type}" role="${type === 'error' ? 'alert' : 'status'}">${text(message)}</div>`;
    function adoptProgressVersion(version) {
        if (!Number.isSafeInteger(version) || version < 0 || version === progressVersion) return false;
        if (progressVersion !== null && version < progressVersion) return false;
        const changed = progressVersion !== null || version > 0;
        progressVersion = version; PokeOffline.acceptProgressVersion(version);
        if (changed) {
            document.getElementById('dialog')?.close();
            clearViews();
        }
        return changed;
    }
    function refreshAfterReset() {
        clearTimeout(progressRefresh);
        progressRefresh = setTimeout(() => {
            render(); void loadPage({ refresh: true });
            const message = activeView?.root.querySelector('#dashboard-message');
            if (message) message.innerHTML = notice(errorKeys['adventure-reset'], 'success');
        }, 0);
    }
	async function api(route, method = 'GET', body) {
		const generation = authGeneration;
		const image = body instanceof Blob;
		let response;
		try {
			if (!navigator.onLine) throw new TypeError('Offline');
			response = await fetch(`/api/trainer-portal/${route}`, { method, signal: AbortSignal.timeout(image ? 60000 : 15000), credentials: 'same-origin', cache: 'no-store', headers: method === 'GET' ? {} : { 'Content-Type': image ? 'image/png' : 'application/json', 'X-Portal-Request': '1', ...(progressVersion === null ? {} : { 'X-Pokebros-Adventure-Version': String(progressVersion) }) }, ...(body === undefined ? {} : { body: image ? body : JSON.stringify(body) }) });
			const result = await response.json();
            const header = response.headers.get('X-Pokebros-Adventure-Version');
            if (header !== null) {
                const version = Number(header), previous = progressVersion;
                const changed = adoptProgressVersion(version);
                if (previous !== null && version < previous || changed && !['session', 'login', 'logout', 'adventure/reset'].includes(route)) {
                    if (changed) refreshAfterReset();
                    throw Object.assign(new Error(errorKeys['adventure-reset']), { code: 'adventure-reset' });
                }
            }
			if (!response.ok) {
				if (result.error === 'forbidden' && generation === authGeneration && state.account && route !== 'login') expireSession();
				throw Object.assign(new Error(errorKeys[result.error] || errorKeys.server), { code: result.error, status: response.status });
			}
			return result;
		} catch (error) {
			if (typeof error.code === 'string') throw error;
			throw Object.assign(new Error('Could not connect. Check your connection and try again.'), { network: true });
		}
	}
	function passwordField() {
		return `<div class="field"><label class="field-label" for="password">Password</label><div class="input-wrap">${icon('lock')}<input id="password" name="password" type="password" autocomplete="current-password" required maxlength="128" placeholder="Enter your password"><button class="visibility" type="button" data-reveal="password" aria-label="Show password" aria-pressed="false">${icon('eye')}</button></div></div>`;
	}
	function codeField() {
		return `<div class="field"><label class="field-label" for="access-code">Access code</label><div class="input-wrap">${icon('key')}<input id="access-code" name="password" class="code-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required minlength="6" maxlength="6" pattern="[A-Za-z2-9]{6}" placeholder="6-character code"></div></div>`;
	}
	function codeDisplay(code) {
		return `<code class="access-code">${escape(code)}</code>`;
	}
	function gamertagField(fresh = false) {
		return `<div class="field"><label class="field-label" for="gamertag">${text('Gamertag')}</label><div class="input-wrap">${icon('user')}<input id="gamertag" name="gamertag" type="text" autocomplete="${fresh ? 'off' : 'username'}" autocapitalize="none" spellcheck="false" required maxlength="20" ${fresh ? 'minlength="3"' : ''} placeholder="${text('Enter gamertag')}"></div></div>`;
	}
	function signedIn() { return state.account && (!state.admin || state.account.role === 'admin'); }
	function renderTopNavigation() {
		const nav = app.querySelector('.topbar .nav');
		if (state.account) {
			const { gamertag, artwork } = state.account;
			nav.innerHTML = `<div class="player-menu-wrap"><button type="button" id="player-menu-toggle" class="avatar player-avatar" data-action="player-menu" aria-label="Player menu: ${escape(gamertag)}" aria-haspopup="menu" aria-expanded="false" aria-controls="player-menu" title="${escape(gamertag)}"><span aria-hidden="true">${escape(gamertag.slice(0, 2).toUpperCase())}</span></button><div id="player-menu" class="player-menu" role="menu" aria-labelledby="player-menu-toggle" hidden><p class="player-menu-name" role="presentation">${escape(gamertag)}</p><button type="button" role="menuitem" tabindex="-1" data-action="guide">${icon('book')}Trainer guide</button>${state.account.role === 'admin' ? `<a href="/admin" role="menuitem" tabindex="-1">${icon('shield')}Admin panel</a>` : ''}<button type="button" role="menuitem" tabindex="-1" data-action="logout" class="player-menu-logout">${icon('logout')}Sign out</button></div></div>`;
			if (artwork?.avatar) {
				const image = new Image();
				image.alt = '';
				image.addEventListener('error', () => image.remove(), { once: true });
				image.src = artwork.avatar.url;
				nav.querySelector('.player-avatar').append(image);
			}
		} else {
			nav.innerHTML = `<a class="nav-link ${state.admin ? 'current' : ''}" href="${state.admin ? '/' : '/admin'}">${icon(state.admin ? 'user' : 'shield')}${text(state.admin ? 'Trainer' : 'Admin')}</a>`;
		}
	}
	function closePlayerMenu(restoreFocus = false) {
		const menu = document.getElementById('player-menu');
		if (!menu || menu.hidden) return;
		menu.hidden = true;
		const toggle = document.getElementById('player-menu-toggle');
		toggle.setAttribute('aria-expanded', 'false');
		if (restoreFocus) toggle.focus({ preventScroll: true });
	}
	function openPlayerMenu(last = false) {
		const menu = document.getElementById('player-menu');
		if (!menu) return;
		menu.hidden = false;
		document.getElementById('player-menu-toggle').setAttribute('aria-expanded', 'true');
		const items = menu.querySelectorAll('[role="menuitem"]');
		items[last ? items.length - 1 : 0]?.focus({ preventScroll: true });
	}
	document.addEventListener('pointerdown', event => {
		if (!event.target.closest('.player-menu-wrap')) closePlayerMenu();
	});
	document.addEventListener('focusin', event => {
		if (!event.target.closest('.player-menu-wrap')) closePlayerMenu();
	});
	document.addEventListener('keydown', event => {
		const menu = document.getElementById('player-menu');
		if (!menu) return;
		if (event.target.id === 'player-menu-toggle' && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
			event.preventDefault(); openPlayerMenu(event.key === 'ArrowUp'); return;
		}
		if (menu.hidden || !event.target.closest('.player-menu-wrap')) return;
		if (event.key === 'Escape') { event.preventDefault(); closePlayerMenu(true); return; }
		if (event.key === 'Tab') { closePlayerMenu(true); return; }
		const items = [...menu.querySelectorAll('[role="menuitem"]')];
		const current = items.indexOf(document.activeElement);
		const index = { ArrowDown: (current + 1) % items.length, ArrowUp: (current - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
		if (index !== undefined) { event.preventDefault(); items[index].focus(); }
	});
	function renderFooter() {
		const footer = app.querySelector('.footer');
		if (state.account) { footer?.remove(); return; }
		if (!footer) app.querySelector('.shell').insertAdjacentHTML('beforeend', `<footer class="footer"><span class="footer-brand">${icon('shield')}Broweekend 2027</span><div class="footer-actions">${button('Trainer guide', 'guide')}</div></footer>`);
		else footer.querySelector('.footer-actions').innerHTML = button('Trainer guide', 'guide');
	}
	function clearViews() {
        trainerOverview?.dispose(); trainerOverview = null;
        giftDialog?.dispose(); giftDialog = null;
		for (const view of views.values()) { view.disposed = true; view.controller?.dispose?.(); }
		views.clear(); adventure = activeView = null;
		document.getElementById('dialog')?.replaceChildren();
		document.querySelectorAll('.print-frame').forEach(frame => frame.remove());
		state.accounts = []; finderUrl = '/admin/pokemon'; pokedexUrl = '/pokedex';
	}
	function expireSession() {
		authGeneration++; PokeOffline.clear(); state.account = null; state.message = errorKeys.forbidden;
		render();
	}
	function render() {
        trainerOverview?.dispose(); trainerOverview = null;
        giftDialog?.dispose(); giftDialog = null;
		artworkEditor?.dispose(); artworkEditor = null;
		activeView?.controller?.deactivate?.();
		const dialog = document.getElementById('dialog');
		if (dialog?.open) dialog.close();
		const nextSession = state.account ? `${state.account.id}:${state.account.role}` : '';
		if (nextSession !== sessionKey) { clearViews(); sessionKey = nextSession; }
		document.documentElement.lang = 'en';
		document.title = `Pokébros | ${route === '/admin/bros' ? 'Your bros' : ['/admin/pokemon', '/pokedex'].includes(route) ? 'Pokédex' : route === '/admin/npcs' ? 'NPCs' : route === '/admin/chapters' ? 'Chapters' : state.admin ? 'Admin portal' : route === '/bag' ? 'Your bag' : route === '/shop' ? 'Shop' : route === '/battle' ? 'Battle' : route === '/admin/music' ? 'Music' : route === '/missions' ? 'Missions' : route === '/box' ? 'Pokébox' : signedIn() ? 'Your party' : 'Trainer portal'}`;
		document.querySelector('meta[name="description"]').content = t('Familiar faces. New rivals. A whole world of possibility. Your journey begins with you.');
		if (!document.getElementById('page-content')) app.innerHTML = `<div class="shell"><header class="topbar"><a class="brand" aria-label="Pokébros"><span class="pokeball-mark" aria-hidden="true"></span><span class="brand-name">POKÉBROS<span>BROWEEKEND 2027</span></span></a><nav class="nav" aria-label="Navigation"></nav></header><div id="admin-navigation"></div><div id="page-content"></div><footer class="footer"><span class="footer-brand">${icon('shield')}Broweekend 2027</span><div class="footer-actions"></div></footer></div><dialog id="dialog" aria-labelledby="dialog-title"></dialog>`;
		app.querySelector('.brand').href = state.admin && state.account?.role === 'admin' ? '/admin' : '/';
		app.querySelector('.shell').classList.toggle('trainer-shell', !!signedIn() && !state.admin);
		renderTopNavigation();
		renderFooter();
		document.getElementById('admin-navigation').innerHTML = state.account?.role === 'admin' && state.admin ? adminNavigation() : '';
		const key = signedIn() ? state.admin || ['/pokedex', '/bag', '/shop', '/missions', '/battle'].includes(route) ? route : 'adventure' : 'welcome';
		let view = views.get(key);
		if (!view) {
			const template = document.createElement('template');
			template.innerHTML = signedIn() ? state.admin ? adminPage() : route === '/pokedex' ? pokedexPage() : ['/bag', '/shop', '/missions', '/battle'].includes(route) ? '<main class="journey-page"><div class="loading-state" role="status">Opening your adventure…</div></main>' : home() : welcome();
			view = { key, root: template.content.firstElementChild, disposed: false };
			if (signedIn()) views.set(key, view);
		}
		activeView = view;
		document.getElementById('page-content').replaceChildren(view.root);
		adventure = key === 'adventure' ? view.controller : null;
		if (adventure && state.offline) adventure.offline = true;
		view.controller?.activate?.(route);
		if (view.controller instanceof PokemonFinder) view.controller.syncFilters(location.search);
		if (route === '/admin/bros' && signedIn()) renderRoster(view);
		if (!matchMedia('(prefers-reduced-motion: reduce)').matches) view.root.animate([{ opacity: .65 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
	}
	function welcome() {
		return `<main class="welcome"><section class="hero"><div class="eyebrow">${text('Your adventure awaits')}</div><h1>${text('Your weekend')}<br><em>${text('Starts here')}</em></h1><p class="hero-description">${text('Familiar faces. New rivals. A whole world of possibility. Your journey begins with you.')}</p><div class="scene" aria-hidden="true"><div class="orbit"></div><div class="stage"></div><div class="ball"></div><img class="pokemon charizard" src="/portal/assets/charizard.png" alt="" width="300" height="300"><img class="pokemon pikachu" src="/portal/assets/pikachu.png" alt="" width="150" height="150"><span class="scene-label">POKÉBROS</span></div><div class="hero-bottom"><span class="mini-balls" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>${text('Every great story starts with a bro.')}</div></section><section class="login-area" aria-labelledby="login-title"><div class="card"><div class="card-icon">${icon(state.admin ? 'shield' : 'user')}</div><h2 id="login-title">${text(state.admin ? 'Welcome, administrator.' : 'Welcome, bro.')}</h2><p class="card-intro">${text(state.admin ? 'Sign in to your admin portal.' : 'Sign in and take your next step into the adventure.')}</p><form id="login-form"><div class="form-message" aria-live="polite">${state.message ? notice(state.message) : ''}</div>${gamertagField()}<div id="sign-in-credential">${state.admin && !state.adminCode ? passwordField() : codeField()}</div><div class="form-helper ${state.admin ? 'admin-login-helper' : ''}">${state.admin ? button(state.adminCode ? 'Use a password' : 'Use an access code', 'credential') : ''}</div><button class="button full" type="submit">${icon(state.admin ? 'shield' : 'play')}${text(state.admin ? 'Enter admin portal' : 'Begin your adventure')}</button></form><div class="access-note">${icon('shield')}<span>${text(state.admin ? 'Administrator access only. Promoted trainers can sign in with their existing access code.' : 'Your admin provides your gamertag and six-character access code. Contact them to get started.')}</span></div></div></section></main>`;
	}
	function home() {
        return '<main class="trainer-space" id="trainer-adventure"><div class="loading-state" role="status">Opening your adventure…</div></main>';
    }
	function adminNavigation() {
		return `<nav class="admin-nav" aria-label="Admin navigation">${[['/admin', 'Admin home', 'shield'], ['/admin/bros', 'Your bros', 'user'], [finderUrl, 'Pokédex', 'book'], ['/admin/npcs', 'NPCs', 'user'], ['/admin/chapters', 'Chapters', 'book'], ['/admin/music', 'Music', 'music'], ['/party', 'My party', 'user']].map(([href, label, symbol]) => `<a href="${escape(href)}" class="admin-nav-link ${route === href.split('?')[0] ? 'current' : ''}" ${route === href.split('?')[0] ? 'aria-current="page"' : ''}>${icon(symbol)}${text(label)}</a>`).join('')}</nav>`;
	}
	function pokedexPage() {
		const canManageQr = route === '/admin/pokemon' && state.account.role === 'admin';
		const heading = state.admin
			? `<div class="page-heading"><div><div class="eyebrow">Kanto · Johto · Hoenn · Sinnoh</div><h1>Pokédex</h1><p>The original 493. Explore Pokémon from Generations 1–4.</p></div><span class="session-tag">${icon('shield')}${escape(state.account.gamertag)}</span></div>`
			: '<div class="team-heading"><div><h1>Pokédex</h1><p>Tap a Pokémon for details.</p></div><span class="party-count">Gen 1–4</span></div>';
		return `<main class="dashboard finder-page ${state.admin ? '' : 'trainer-pokedex'}">${heading}<div id="dashboard-message" aria-live="polite"></div>${canManageQr ? `<section class="starter-admin-banner"><div><h2>Twelve mystery starters.</h2><p>Open a Pokémon and choose Create gift QR, or print all 12 starter cards.</p></div><button type="button" class="button secondary" id="print-starter-set">${icon('scan')}Print starter cards</button></section>` : ''}<section id="pokemon-finder" aria-label="Pokédex"><div class="loading-state" role="status">Opening the Pokédex…</div></section>${state.admin ? '' : TrainerAdventure.navigation({ route, icon })}</main>`;
	}
	function adminPage() {
		if (route === '/admin/music') return '<main class="dashboard"><div class="page-heading"><div><h1>Music</h1><p>Choose the soundtrack for missions, chapters and evolutions.</p></div></div><section id="music-settings"><p>Loading music settings...</p></section></main>';
		if (route === '/admin/chapters') return '<main class="dashboard chapters-page"><div class="page-heading"><div><div class="eyebrow">The Pokébros story</div><h1>Chapters</h1><p>Reveal the story, one chapter at a time.</p></div></div><section id="chapter-manager" aria-label="Story chapters"><div class="loading-state" role="status">Opening the story…</div></section></main>';
		if (route === '/admin/bros') return dashboard();
        if (route === '/admin/npcs') return `<main class="dashboard npc-page"><div class="page-heading"><div><div class="eyebrow">The people of your adventure</div><h1>NPCs</h1><p>Give your professor, rival and the rest of the cast a name and a face.</p></div><span class="session-tag">13 characters</span></div><section id="npc-manager" aria-label="NPC roster"><div class="loading-state" role="status">Loading your NPCs…</div></section></main>`;
		if (route === '/admin/pokemon') return pokedexPage();
		return `<main class="dashboard admin-home"><div class="page-heading"><div><div class="eyebrow">Admin portal</div><h1>Welcome back, ${escape(state.account.gamertag)}.</h1><p>Your bros. Your Pokémon. Your cast of characters.</p></div></div><div id="dashboard-message" aria-live="polite"></div><div class="admin-destinations"><a class="admin-destination bros-destination" href="/admin/bros" aria-label="Your bros"><div class="destination-copy"><span class="destination-label">${icon('user')}Community</span><h2>Your bros</h2><p>Bring everyone together. Create accounts, share access codes and manage your roster.</p><span class="button secondary">Manage your bros</span></div><img src="/portal/assets/pikachu.png" width="220" height="220" alt="" class="destination-art"></a><a class="admin-destination pokemon-destination" href="${escape(finderUrl)}" aria-label="Pokédex"><div class="destination-copy"><span class="destination-label">${icon('book')}Pokédex</span><h2>Pokédex</h2><p>Explore the 493 Pokémon from Kanto, Johto, Hoenn and Sinnoh.</p><span class="button secondary">Open Pokédex</span></div><img src="/portal/assets/charizard.png" width="260" height="260" alt="" class="destination-art"></a><a class="admin-destination npc-destination" href="/admin/npcs" aria-label="NPCs"><div class="destination-copy"><span class="destination-label">${icon('user')}Characters</span><h2>NPCs</h2><p>Meet the cast. Configure your professor, nurse, shopkeeper, rival, Team Rocket grunt and eight gym leaders.</p><span class="button secondary">Configure NPCs</span></div><div class="npc-destination-art" aria-hidden="true"><span>${icon('user')}</span><span>${icon('shield')}</span><span>${icon('user')}</span></div></a><a class="admin-destination chapters-destination" href="/admin/chapters"><div class="destination-copy"><span class="destination-label">${icon('book')}The story</span><h2>Chapters</h2><p>Start the prologue, learn the game with the professor and choose your first partners together.</p><span class="button secondary">Open Chapters</span></div><span class="chapter-destination-number" aria-hidden="true">00 / 01 / 02</span></a></div><a class="button secondary admin-music-link" href="/admin/music">${icon('music')}Music settings</a><section class="admin-reset" aria-labelledby="reset-adventure-title"><div><h2 id="reset-adventure-title">Start a new adventure</h2><p>Reset game progress for all bros. Keep the bro roster, access codes, artwork and NPC configurations.</p></div>${button('Reset adventure', 'adventure-reset', 'button danger', 'refresh')}</section></main>`;
	}
	async function loadPage({ refresh = false } = {}) {
		const view = activeView;
		if (!signedIn() || !view || view.disposed) return;
		if (view.loading) return view.loading;
		view.loading = (async () => {
			try {
				if (view.key === 'adventure') {
					if (!view.controller) {
						view.controller = adventure = new TrainerAdventure(view.root, { api, escape, icon, openDialog, account: state.account, route, offline: state.offline, pokedexHref: () => pokedexUrl, navigate: href => router.navigate(href), onAuthFailure: expireSession });
						await adventure.load();
					} else if (refresh && !view.controller.busy) await view.controller.load();
				} else if (['/bag', '/shop', '/missions', '/battle'].includes(view.key)) {
                    if (!view.controller) view.controller = view.key === '/shop' ? new TrainerShop(view.root, { api, escape, icon, openDialog, account: state.account }) : view.key === '/battle' ? new TrainerBattles(view.root, { api, escape, icon, account: state.account }) : new TrainerJourney(view.root, { api, escape, icon, account: state.account, page: view.key.slice(1) });
                    await view.controller.load();
                } else if (view.key === '/admin/bros') await refreshAccounts(view);
				else if (view.key === '/admin/music') {
                    if (!view.controller) view.controller = new MusicSettingsPanel(view.root.querySelector('#music-settings'), { api, escape, icon, account: state.account });
                    view.controller.activate(); await view.controller.load();
                }
                else if (view.key === '/admin/chapters') {
					if (!view.controller) view.controller = new ChapterManager(view.root.querySelector('#chapter-manager'), { api, escape, icon, openDialog });
					await view.controller.load();
				}
				else if (view.key === '/admin/npcs') {
                    if (!view.controller) view.controller = new NpcManager(view.root.querySelector('#npc-manager'), { api, escape, icon, openDialog });
                    await view.controller.load();
                } else if (['/admin/pokemon', '/pokedex'].includes(view.key)) {
					if (!view.controller) {
						view.root.querySelector('#print-starter-set')?.addEventListener('click', () => StarterPrint.open('all', { api, escape, openDialog }));
						view.controller = new PokemonFinder(view.root.querySelector('#pokemon-finder'), { api, escape, icon, openDialog, canManageQr: view.key === '/admin/pokemon' && state.account.role === 'admin', replaceUrl: url => {
							if (view !== activeView || view.disposed) return;
							router.replace(url);
							if (view.key !== '/admin/pokemon') {
								pokedexUrl = url.pathname + url.search;
								view.root.querySelector('.trainer-tabs a[aria-current="page"]').href = pokedexUrl;
								return;
							}
							finderUrl = url.pathname + url.search;
							const link = app.querySelector('.admin-nav-link[aria-current="page"]');
							if (link) link.href = finderUrl;
						} });
						await view.controller.load();
					} else if (refresh && view.controller.offline) await view.controller.load();
				}
			} catch (error) {
				const message = view.root.querySelector('#dashboard-message');
				if (message && !view.disposed) message.innerHTML = notice(error.message);
			}
		})();
		try { await view.loading; } finally { view.loading = null; view.loaded = true; }
	}
	function dashboard() {
		return `<main class="dashboard"><div class="page-heading"><div><div class="eyebrow">${text('Admin portal')}</div><h1>${text('Your bros')}</h1><p>${text('Create accounts, manage access, and get your bros ready to play.')}</p></div><span class="session-tag">${icon('shield')}${escape(state.account.gamertag)}</span></div><div id="dashboard-message" aria-live="polite"></div><div class="admin-grid"><section class="card"><div class="card-icon">${icon('plus')}</div><h2>${text('Add a bro')}</h2><p class="card-intro">${text('Enter a gamertag. We generate a six-character access code for you.')}</p><form id="create-form"><div class="form-message" aria-live="polite"></div>${gamertagField(true)}<button class="button full" type="submit">${icon('plus')}${text('Create bro')}</button></form></section><section><div class="stats" id="stats"></div><div class="roster"><div class="roster-head"><h2>${text('Bro roster')}</h2><label class="input-wrap search">${icon('search')}<span class="sr-only">${text('Search bros')}</span><input id="search" type="search" placeholder="${text('Search bros')}" autocomplete="off"></label></div><div id="roster"></div></div></section></div></main>`;
	}
	function renderRoster(view = activeView) {
		if (!view || view.disposed || view.key !== '/admin/bros') return;
		const root = view.root;
		const trainers = state.accounts.filter(a => a.role === 'trainer');
		root.querySelector('#stats').innerHTML = [['Total trainers', trainers.length], ['Active', trainers.filter(a => a.active).length], ['Disabled', trainers.filter(a => !a.active).length]].map(([label, value]) => `<div class="stat"><strong>${value}</strong><span>${text(label)}</span></div>`).join('');
		const query = root.querySelector('#search').value.trim().toLowerCase();
		const accounts = state.accounts.filter(a => a.gamertag.toLowerCase().includes(query));
		root.querySelector('#roster').innerHTML = accounts.length ? `<div class="table-scroll"><table><thead><tr><th scope="col">${text('Gamertag')}</th><th scope="col" class="code-heading">${text('Access code')}</th><th scope="col">${text('Access')}</th><th scope="col" style="text-align:right">${text('Actions')}</th></tr></thead><tbody>${accounts.map(account => `<tr><td class="trainer-name-cell"><div class="trainer-cell"><button type="button" class="avatar trainer-avatar-button" data-artwork="${escape(account.id)}" aria-label="Edit artwork: ${escape(account.gamertag)}">${account.artwork?.avatar ? `<img src="${escape(account.artwork.avatar.url)}" alt="">` : escape(account.gamertag.slice(0, 2).toUpperCase())}</button><span><strong>${escape(account.gamertag)}</strong><small>${text(account.role === 'admin' ? 'Administrator' : 'Trainer')}</small><button type="button" class="artwork-link" data-artwork="${escape(account.id)}" aria-label="Trainer artwork: ${escape(account.gamertag)}">Artwork <span>${Object.keys(account.artwork || {}).length}/3</span></button></span></div></td><td class="trainer-code-cell"><span class="mobile-code-label">Access code</span>${account.accessCode ? codeDisplay(account.accessCode) : '<span class="no-code">—</span>'}</td><td class="trainer-access-cell"><span class="badge ${account.active ? '' : 'disabled'}">${text(account.active ? 'Active' : 'Disabled')}</span></td><td class="trainer-actions-cell"><div class="row-actions"><button type="button" class="icon-button view-button" data-overview="${escape(account.id)}" aria-label="View party, Pokébox and bag: ${escape(account.gamertag)}" title="View party, Pokébox and bag">${icon('eye')}View</button><button type="button" class="icon-button give-button" data-give="${escape(account.id)}" aria-label="Give items, Pokémon or Pokécoins: ${escape(account.gamertag)}" title="${account.active ? 'Give items, Pokémon or Pokécoins' : 'Enable access before giving gifts'}" ${account.active ? '' : 'disabled'}>${icon('gift')}Give</button>${account.role === 'trainer' ? `<button type="button" class="icon-button" data-reset="${escape(account.id)}" aria-label="${text('Generate new code')}: ${escape(account.gamertag)}" title="${text('Generate new code')}">${icon('key')}</button><button type="button" class="icon-button" data-toggle="${escape(account.id)}" aria-label="${text(account.active ? 'Disable access' : 'Enable access')}: ${escape(account.gamertag)}" title="${text(account.active ? 'Disable access' : 'Enable access')}">${icon(account.active ? 'power' : 'check')}</button>${account.active ? `<button type="button" class="icon-button promote-button" data-promote="${escape(account.id)}" aria-label="Make admin: ${escape(account.gamertag)}" title="Make admin">${icon('shield')}</button>` : ''}` : icon('shield')}</div></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${text('No trainers found.')}</p>`;
	}
	function openDialog(title, content) {
        trainerOverview?.dispose(); trainerOverview = null;
        giftDialog?.dispose(); giftDialog = null;
		artworkEditor?.dispose(); artworkEditor = null;
		const dialog = document.getElementById('dialog');
        if (dialog.open) dialog.close();
		dialog.className = '';
		dialog.innerHTML = `<button type="button" class="icon-button dialog-close" data-action="close" aria-label="${text('Close')}">${icon('close')}</button><h2 id="dialog-title">${text(title)}</h2>${content}`;
		dialog.showModal();
	}
	function showGuide() {
		openDialog('Trainer guide', `<p><strong>${text('Getting started')}</strong></p><p>${text('Your admin provides your gamertag and six-character access code. Contact them to get started.')}</p><div class="help-step"><p><strong>Your first partner</strong></p><p>Choose one of the 12 mystery starter cards in real life. Use Scan QR in the bottom bar to scan it with your camera, or scan a photo. Once confirmed, your starter is saved and joins your party. Each bro chooses only one starter per adventure, and the first confirmed choice is final until an admin resets the adventure.</p></div><div class="help-step"><p><strong>Pokémon gifts</strong></p><p>After choosing your starter, use Scan QR in the bottom bar from any trainer page. Each gift code gives each bro one Pokémon; scanning it again never adds a duplicate. You can receive more gifts from different codes. A gift QR for one of the 12 starters can also be your first partner. Choose your starter before claiming gifts for other Pokémon.</p></div><div class="help-step"><p><strong>Party and Pokébox</strong></p><p>Your six party slots fit on one screen. Each partner shows level, gender, HP, held item and status. Party and Pokébox cards and their details panels play pixel-art idle animations where available. Fainted Pokémon and reduced-motion settings use still sprites. With live updates off, viewed animations are saved for offline use; uncached animations fall back to a still icon. Tap a Pokémon for its stats, nature, ability and moves with PP. Ability and move explanations are always shown. Move categories have distinct icon pills: Physical in coral, Special in blue and Status in purple. Battery, lightning and target pills label PP, power and accuracy. PP shows current / maximum in your move details and base PP in the move picker. Choose Edit Pokémon to change nature, switch abilities when the species has more than one, or choose 1–4 different moves. The larger editor has separate sections for Nature, Ability, your four move slots and available moves. Choose Nature from the dropdown and Ability from cards with explanations. A single available ability stays fixed. Tap Move 1, 2, 3 or 4, then choose a move card below to fill that slot. Move cards show their effects, type, category, PP, power, accuracy and required level. Generation 4 level-up moves available at the current level are listed, alongside moves your partner still knows from an earlier form. Once you replace a retained move, it is only teachable again if the current form can learn it at that level. Moves already in another slot are marked and cannot be selected twice. Empty slot clears the selected slot; keep at least one move. Save and Cancel remain available while scrolling. Save changes applies your choices together; Cancel or closing the panel discards unsaved edits. Kept moves retain their PP, and newly taught moves start with full PP. Nature changes recalculate stats without healing HP or clearing status. Use Send to Pokébox or Add to party inside that panel. The Pokébox shows 20 compact slots per page. Use Previous and Next to browse. Each stored Pokémon shows its name, level, gender and HP bar; dots mark status conditions and an item icon marks a held item. Tap one for full details and Add to party. Keep between one and six Pokémon in your party; new arrivals go to the box when the party is full. Moves between party and box preserve your partner’s details. Your team starts at level 5 with full HP, no item and no status condition. All your Pokémon share a level, including those in the Pokébox. New gifts join at your current level. Winning the rival mission raises that shared level by one, up to level 100. Stats update and newly eligible moves become available in Edit Pokémon. Gender is assigned once and saved. All six IVs are always 31, including for existing Pokémon; upgrading IVs preserves missing HP and leaves fainted partners fainted. Moves and stats follow Generation 4 data. An older saved party needs one online refresh to load these details. QR scan saved · Review opens the controls for a pending QR scan.</p></div><div class="help-step"><p><strong>Getting around</strong></p><p>Switch between My party, Pokébox, Pokédex, Bag, Missions and Battle using the tabs at the bottom. Scan QR is at the far right and opens the scanner for starter and gift codes. Only the current page is highlighted. Confirm or discard a saved scan before scanning another. On mobile, the bar spans the screen and stays at the bottom edge. Phones play in portrait. If your browser cannot lock the orientation, turn your phone upright when prompted; your current screen stays in place. Screens open inside the app, and your browser’s Back and Forward buttons return to previous screens. Direct links and bookmarks work too. Tap your avatar in the top-right corner for Trainer guide and Sign out. Admins also have Admin panel in this menu. Your initials appear when an avatar is unavailable. The footer appears only before signing in; signed-in screens keep these actions in the avatar menu.</p></div><div class="help-step"><p><strong>Battle a bro or NPC</strong></p><p>Open Battle beside Missions in the bottom bar. Choose Bros for a CPU battle against a copy of a bro’s current party, or send a Live challenge. Both players open Battle; the invited bro accepts or declines there. Invitations expire after 5 minutes and can be cancelled. The accepted match saves both current parties. A bro without a starter cannot battle. Finish any active battle or mission before starting another.</p><p>Both teams use the higher trainer level for the match, with full HP and PP and no status conditions. Saved levels, health, status, PP and held items remain unchanged afterward. Bro battles allow held items but no bag items, including Potions. NPC battles allow Potions; they use your turn and stay spent. The rival uses the starter chosen in Chapter 2. The professor hosts the story and is not a battle opponent. Other NPCs have themed default teams and use their configured names and artwork.</p><p>Every win gives 1 Pokécoin; every loss, forfeit or timeout costs 1, with a minimum balance of 0. Draws change no coins. Repeat matches have the same rewards. CPU matches never change the borrowed bro’s party or wallet. Live matches settle both wallets. No levels or mission progress are awarded.</p><p>Live choices stay private until the simulator resolves the turn. Each side has 3 minutes per decision. A missing choice forfeits, or draws if neither player chooses. Refresh or reconnect to resume before the deadline. Battle needs a connection. Finish the result dialogue to return to the opponent list.</p></div><div class="help-step"><p><strong>Battle and story music</strong></p><p>Battle-page matches choose one of four Generation 4 themes once per match; both live players hear the same song. Mission 1 keeps its Diamond/Pearl Rival theme by default. Admins can choose a fixed song per mission and chapter, plus separate Evolution transformation and congratulations songs, in Admin panel → Music. The song picker includes audio files from assets/battle and assets/battle/fx. Add MP3, OGG, WAV, M4A, AAC or FLAC files there, then choose Refresh songs. Filenames become song labels; no server restart is needed. Preview a song, then Save song. If a file is removed or renamed, the scene uses its default until it returns or you save another song. Changes apply at the next start; ongoing attempts keep their song. Chapters can use No music. Chapter music continues through the dialogue and ending actions, and stops when you return to Chapters or close the player. The prologue has its own song setting and waits for Begin hoofdstuk 1. Use its music button to mute or enable it. Reset adventure keeps music settings while clearing all matches and challenges.</p></div><div class="help-step"><p><strong>Pokémon Center</strong></p><p>After every active bro (including admins) wins the first rival mission and your admin finishes Chapter 3, open My party and tap Pokémon Center. The configured nurse restores your whole active party for 1 Pokécoin total: full HP and PP, cleared status conditions, and revived fainted partners. You cannot select individual Pokémon; the Pokébox is unchanged. Move a boxed partner into your party first if it needs care. A fully rested party is not charged. Visits need a connection, one coin and no active battle. If a visit is unconfirmed, Check and retry visit confirms the same payment without charging or healing again. Reset adventure locks the Center and Poké Mart again.</p></div><div class="help-step"><p><strong>Your bag</strong></p><p>Open Bag from the bottom bar to see your saved items. Every bro starts with 5 Potions, 10 Poké Balls and 10 Pokécoins, once per adventure. Your coin balance is at the top of Bag. A Potion restores up to 20 HP to your active Pokémon in battle and uses your turn. It cannot revive a fainted partner or be used at full HP. Poké Balls are kept for future wild encounters; you cannot catch another trainer’s Pokémon. Reloading or signing in again does not refill items or coins. Outside battle, open any Pokémon in My party or Pokébox and tap Use item. Choose an owned medicine to heal HP, cure its status or revive it. The app disables items that would have no effect. Potions cannot revive a fainted partner. Revive restores half HP; Max Revive restores full HP. Full Restore heals and cures status, but cannot revive. Admins can give medicines from Your bros. If a use is unconfirmed, Check and retry resolves the same use without spending another item.</p></div><div class="help-step"><p><strong>Shop and held items</strong></p><p>After your admin finishes Chapter 4, open Bag and tap Poké Mart. The shop and its buy/sell actions stay locked until then. Buy medicines, Balls and all 210 Gen 1–4 items, including berries and held items. Search by name or effect, or filter by category. Choose Buy items or Sell items, select an item, choose a quantity and confirm the total. A Potion or Poké Ball costs 2 coins, a Great Ball 4 and an Ultra Ball 6. Sale prices are half the buying price. Battle-benefit held items are limited to one of each per trainer, across the bag, party and Pokébox, including admin gifts. Leftovers, Metal Coat and berries with battle effects count. Balls, medicines, evolution-only items such as Thunder Stones, fossils and berries without a held battle effect have no ownership limit. After selling or consuming your copy, you can obtain another. Extra copies gained in battle are not kept when the battle ends. Only your bag stock can be sold; take a held item back first. Trading needs a connection and pauses during battles. Viewed stock remains available offline. If confirmation is lost, Check and retry completes the same trade without spending or paying twice.</p><p>Open a Pokémon in My party or Pokébox and tap Use item. Use the Evolution section for a compatible stone or trade-evolution item, or give it a held item or take its current item back below. Swapping items returns the old item to your bag. Held items use the Gen 4 battle rules; berries and other single-use items stay consumed after battle. Balls are for future wild encounters. Fossil revival and breeding are not implemented yet; their items can be collected and held. Reset adventure clears purchases, sales, coins and held items along with other progress.</p><p><strong>Evolving your partner:</strong> Open Use item in My party or Pokébox, then choose a compatible item in Evolution. A Thunder Stone evolves Pikachu into Raichu; a Metal Coat evolves Onix into Steelix without trading. One item is consumed from your bag, or from this Pokémon if it already holds the item and your bag has none. Gender restrictions still apply: Gallade requires a male Kirlia and Froslass a female Snorunt. Disabled items explain why they cannot be used. Evolution keeps your partner’s identity, level, nature, max IVs, moves and remaining PP, status, damage and party or box position; stats and ability update for its new form. It never revives a fainted partner.</p><p>The evolution scene plays after the change is saved. Your partner turns white, alternates between forms and emerges in a bright reveal. A separate congratulations tune follows. Continue returns to the same Pokémon panel and box page. Skip animation goes straight to the result; it does not cancel the saved evolution. Reduced motion uses a brief, non-flashing reveal. The Music button controls playback, which pauses while the app is hidden. Admin panel → Music lets admins preview and save both evolution songs, or select No music. Evolution requires a connection and no active battle. Check and retry safely resolves a lost response without consuming another item. Stone and trade-with-item evolutions are available now; automatic level-up, friendship, location and held-level evolutions are not yet enabled.</p><p>Admins configure the Shopkeeper in Admin panel → NPCs. Set their name, front view, back view and avatar. The shop displays the saved name, front view and avatar. NPC configuration survives Reset adventure.</p></div><div class="help-step"><p><strong>Missions and your rival</strong></p><p>Open Missions from the bottom bar. Your first rival unlocks after the rival chooses a starter in Chapter 2. Choose your own starter too, then tap Battle. Compact mission cards keep more of your adventure in view; expand Battle rules for details. The screen updates while open; Refresh checks immediately. Tap a move to attack, tap another healthy partner to switch, or use a Potion. Select a replacement if your active partner faints. Move effects, abilities, speed, accuracy, PP and type matchups follow Generation 4. Open Battle log to review the action. After losing, the opponent returns and the battle chatbox shows the exact Pokécoins lost, your balance before and after, and party recovery after a wipe. At zero coins it shows that no coins were lost. Leaving without a wipe shows no coin penalty and confirms that remaining HP and status were saved. Back to missions closes the summary so you can retry. An unacknowledged summary returns after refreshing; viewing it never charges coins again. Both sides have six team indicators around the battlefield: a Poké Ball for a partner not yet summoned, a full-color animated partner with a gold outline when active, a slightly gray animated partner when resting on the bench, and a dark still icon when fainted. Dashed circles fill empty slots. Indicators change with the battle animations and keep their order and revealed partners after refreshing. Each new attempt starts fresh. Reduced motion uses still icons. Use the partner buttons below the moves to switch. Each new attempt shows the rival’s front artwork and your trainer’s back artwork, configured in NPCs and Your bros. Both trainers stay on screen while the rival speaks in Dutch, with their avatar beside the dialogue. Press Continue to move the trainers aside and throw Poké Balls to summon their first partners. Missing artwork uses a placeholder. Attacks, damage, healing, stat/status changes, switches and fainting play one by one in the simulator’s order. Wait until the sequence finishes before choosing another action; the result screen follows the final animation. The battlefield uses front and back animations with a Generation 4 rival theme. Each Pokémon cries when summoned or fainting. Throws, ball openings, attacks and impacts have timed sound effects. Resisted hits sound softer, normal hits sharper, and super-effective hits heavier. Stat increases show teal rising arrows and an ascending sound; decreases show purple falling arrows and a descending sound. The label names the stat and how many stages it changed. A stat already at its limit only shows a message. HP numbers count down with the bar, and battle messages stay visible longer so you can follow each action. Reduced motion keeps static stat labels and the same reading time. Moves use locally stored Diamond/Pearl sound sequences, including separate charging sounds where available. Voice-based moves use the attacking partner’s cry. Sounds are cached as you encounter them; if a sound cannot load, a short fallback effect keeps the battle moving. Each medicine has a distinct cue after successful use, both in battle and in party/box care panels. Pokémon cries, effects, medicine cues and reward chimes play louder so they stand out over the music. Tap Sound on to mute the music, cries, effects and reward chime, or Sound off to enable them; your device remembers the setting. If your browser blocks autoplay, press Continue or choose your next battle action to activate sound. Cries stop when you mute or leave the scene, and reduced motion still plays them. Music pauses when you hide the app, leave the battle, lose your connection or close its result. After the final faint animation, a win switches to the Diamond/Pearl trainer victory theme. It loops through the defeat dialogue and rewards, and stops when you press Back to missions. Continue and muting do not restart it. Returning to an unacknowledged victory resumes its victory music; refreshing the page starts the track again. Losses and leaving an attempt do not play victory music. Each new attempt starts the music from the beginning; returning to the same encounter resumes it. Reduced-motion settings use still sprites and short transitions. Leaving the screen or hiding the app during playback skips to the saved turn result. Unacknowledged dialogue resumes after refreshing or returning. After victory, the rival comes back with a mission-specific Dutch defeat message. Press Continue to see your rewards in the chatbox: the shared level visibly increases with a short chime. This mission gives one level, up to level 100, and 5 Pokécoins. Both rewards appear in the chatbox. At the maximum level, the reward panel shows MAX. Press Back to missions to see the mission checked off with an animation (a static checkmark with reduced motion). Dialogue progress is remembered on this browser; another device may show the story again, but cannot grant another reward.</p><p>Your party starts with its saved HP and status conditions; the first healthy partner leads. PP refills each attempt. When a battle ends, including when you leave it, remaining HP and status are saved back to your Pokémon. Heal them in My party or Pokébox. A level increase preserves damage, adding only any increase in maximum HP; fainted partners stay fainted. Used Potions stay spent. Each turn saves automatically; return to Missions after navigating away, reloading or reconnecting to resume. Finish the battle or confirm Leave battle before editing, moving or using bag items on Pokémon outside the battle. If all battle partners faint, your party is fully healed and cured, and you lose 1 Pokécoin (your balance never goes below zero). The Pokébox is not healed by a wipe. Leaving or reaching the turn limit does not heal your party or charge a coin unless every battle partner has fainted. You may retry after a loss. Winning completes the mission permanently and gives every Pokémon in your party and Pokébox one shared level, plus 5 Pokécoins. You cannot replay a completed mission or earn its reward twice within the same adventure. An admin can reset the whole adventure for everyone.</p><p>Viewed bag and mission information is saved for offline viewing. Battles and item use need a connection. If a response is lost, reconnect or refresh to recover the saved turn; this does not repeat an item use or reward.</p></div><div class="help-step"><p><strong>On the go</strong></p>${globalThis.POKEBROS_LIVE_RELOAD ? '<p>Live updates are on while the app is being worked on. Keep a connection: saved changes automatically refresh this page. Installation and offline browsing are available when your admin turns live updates off. Your account, Pokémon and saved scans stay safe.</p>' : ''}<p>Open the HTTPS link shared by your admin to use the phone camera, then allow camera access when asked. When live updates are off, install Pokébros from your browser’s install menu, or in Safari use Share, then Add to Home Screen. If your admin shares a new address, open that link and sign in again; your Pokémon stay with your account. Open your party online once to save it for offline viewing. You can save one gift or starter scan offline; reconnect to confirm it and reveal your Pokémon. A saved scan does not reserve a single-use code. Editing or moving Pokémon and signing in need a connection. Signing out clears saved account data on this device.</p></div><div class="help-step"><p><strong>The Pokébros Pokédex</strong></p><p>Our world covers Kanto, Johto, Hoenn and Sinnoh: the original 493 Pokémon from Generations 1–4. Open Pokédex from the bottom bar to browse animated cards. Tap a card for abilities, base stats, evolutions and Level-up moves. Moves are listed by their required level using Generation 4 data, with effects, type, category, base PP, power and accuracy. These are the same level-up moves offered in Edit Pokémon once your partner reaches that level. Move details are saved with the Pokédex for offline browsing; older saved catalogues need one online refresh. Still sprites appear when animations are unavailable or reduced motion is enabled. Open the Pokédex online once to save it for offline browsing when live updates are off. Viewed animations are saved too; uncached ones use still sprites. The player Pokédex has no gift QR or starter printing controls, including for admins. Admins can create and print codes in Admin panel &gt; Pokédex.</p></div><div class="help-step"><p><strong>Searching the Pokédex</strong></p><p>Search by name or Pokédex number, then filter by type and generation. Turn on Include forms to see alternate forms such as Rotom’s appliances, Giratina-Origin and Shaymin-Sky. Select a Pokémon to see its abilities, base stats and evolution links. Filters stay in the URL so you can bookmark a search. BST is the sum of the six base stats. Generation refers to when a species or form was introduced. Stats, types and abilities use Generation 4 data.</p></div>${state.account?.role === 'admin' ? '<div class="help-step"><p><strong>Admin home</strong></p><p>Choose Your bros to create accounts and manage codes, access and admin roles. Choose Pokédex to browse Pokémon and manage gift codes, NPCs to configure your characters, or Chapters to play the story on your admin screen. Use the admin navigation to switch screens instantly. Browser Back and Forward work too; your Pokédex filters and unfinished roster entry stay in place while you browse.</p><p>Open a Pokémon card and choose Create gift QR in its details. Choose single-use (one bro) or reusable (one claim per bro for that code), then Create gift card. The QR preview and Print gift card button appear in the modal. Each creation makes a new code; previously printed codes still work. The gift goes to the party, or the Pokébox when the party is full. For the first-partner activity, choose Print starter cards for all 12 starters. Printed copies of one single-use code share its one claim; create a new code for another claim. Printed cards hide the Pokémon, and batches are shuffled.</p></div><div class="help-step"><p><strong>Reset adventure</strong></p><p>On Admin home, scroll to Start a new adventure and choose Reset adventure. Review the counts, type RESET, then choose Reset adventure for everyone. Cancel or closing the panel changes nothing. This permanently clears every bro’s party, Pokébox, starter choice, battles, mission completion and rewards, shared level, bag usage and chapter progress, including the rival’s starter. Everyone begins again at level 5 with 5 Potions, 10 Poké Balls and 10 Pokécoins. The bro roster, access codes, passwords, roles, enabled/disabled access, trainer artwork, NPC names and all NPC artwork stay unchanged. Printed QR cards remain valid and their claims reset, so even single-use cards can be used again. Open online screens refresh within 15 seconds; offline screens refresh on reconnection. Unconfirmed QR scans from the previous adventure are discarded. You stay signed in. This requires a connection and cannot be undone.</p></div><div class="help-step"><p><strong>Chapters</strong></p><p>Open Chapters from the admin navigation or Admin home. Stories play only on this admin screen. Chapters unlock in order for the whole adventure: Prologue, Chapters 1 and 2, then Chapters 3 and 4. Chapter 3 also requires every active bro, including admins, to win the first rival mission once. Disabled bros do not block it; casual rival battles do not count. The Chapters page checks progress automatically, and earned unlocks stay unlocked if a new bro joins. Finishing the nurse’s Chapter 3 unlocks the Pokémon Center on My party for everyone and reveals Chapter 4. Finishing the shopkeeper’s Chapter 4 unlocks the Poké Mart from Bag. Closing a story early does not open either service. Locked cards hide their titles, artwork and story details. In the prologue, choose Begin hoofdstuk 1 to unlock Chapter 1. Chapter 1 unlocks Chapter 2 only after its final dialogue finishes; closing early does not unlock it. Completion is saved on the server and shared by admins. If saving fails, use Opnieuw opslaan in the ending panel. Unlocked chapters can be replayed. Reset adventure clears chapter unlocks as well as partner choices. Story dialogue, titles, captions and playback controls are in Dutch; the rest of the app stays in English. Start with the Prologue for a full-screen title and looping music. Choose its song in Admin panel → Music; the default is the Diamond/Pearl Trainer theme. Begin hoofdstuk 1 continues when everyone is ready. Chapter 1 starts with the professor introducing the world of Pokémon, then explains your team, natures, abilities, moves, types, items and Poké Balls. Read-only examples use the real party cards, move pills, type badges and game item artwork with actual Generation 4 data. These examples never change your team or bag. The game currently gives partners through QR codes; wild catching is still a future feature. Every active bro, including admins, is called once in a newly shuffled order. The selected bro’s front image appears with a mystery Pokéball on the right; the professor’s avatar stays beside the dialogue. When your gamertag is called, choose a printed starter card and scan its QR using your own phone. The chapter waits as long as needed. A confirmed scan starts the shake and opening animation live on the chapter screen. The chapter also checks saved choices every second, so a missed live update starts the reveal automatically without scanning again or restarting the chapter. Both screens need a connection; an offline scan reveals after reconnecting and being confirmed. As the ball shakes, that trainer speaks a curious Dutch line. When it opens, they greet their chosen Pokémon happily and look forward to the adventure. Their name and avatar appear beside both lines, with initials if no avatar is uploaded. Each phase has 11 random variants; none repeats until all 11 have been used. The pair is chosen once per player for that playback and stays the same during live updates or resizing. A saved starter reveals immediately on that bro’s turn, including on replays and if it is in the box. Early scans wait for that bro’s turn in the ceremony. The order stays fixed during playback. Inactive bros are skipped; refresh or replay to include newly added bros. Trainer artwork comes from Your bros and the professor from NPCs. After the final reveal, the professor notices the rival arriving. After the last dialogue, the scene stays in place and the music keeps playing. Two buttons replace the dialogue: Volgend hoofdstuk and Terug naar hoofdstukken. The next-chapter button is disabled when there is no available chapter. Replay chapters from their overview cards.</p><p>Chapter 2 introduces the rival configured in NPCs, using their name, front image and avatar. Dialogue advances automatically after 10 seconds; the shrinking bar shows the time remaining. Click or tap the dialogue or Verder, or press Enter or Space, to advance sooner with a fresh countdown for the next line. Starter scans, partner saves and the Pokéball opening animation must finish before you can continue. Advancing the final line completes the chapter and saves its unlock. When only the dialogue changes, the stage and artwork stay in place and their animations keep playing. Use Sluiten (the cross) or Escape to leave a chapter. Reduced motion keeps the dialogue and timer while simplifying the effects.</p><p>The rival’s Pokémon name and sprite stay hidden until the ball opens. At the starter reveal, the server randomly chooses one of the 12 starter species no bro has selected as their first partner, including inactive bros. That choice is saved for the rival at level 5 with full HP and max IVs. A connection is needed to start chapters and save the choice. If all 12 species were chosen and the rival has no partner yet, Chapter 2 cannot start. Replays show the full story and the same saved partner; they never reroll or add another Pokémon. Leaving after the choice is saved keeps it. Later gifts and printed QR codes are unchanged.</p></div><div class="help-step"><p><strong>NPCs</strong></p><p>Open NPCs from Admin home or the admin navigation. The roster contains a professor, nurse, shopkeeper, Team Rocket grunt, rival and gym leaders 1–8. The professor hosts Chapter 1, the nurse Chapter 3 and the shopkeeper Chapter 4; configure their front images and avatars for the story. Choose Configure NPC to edit a character. Enter a name of up to 40 characters and choose Save name. The role and gym number stay the same. Upload front, back and avatar images separately; each image saves automatically. The artwork editor also supports replacing, removing and previewing purple-background removal. Names and images need a connection and are saved with the app.</p></div><div class="help-step"><p><strong>Give items and Pokémon</strong></p><p>In Your bros, choose Give beside an active bro, including admins who play. Choose Items to browse the same game item sprites as the bag and shop. Search by name or effect, or filter by Medicine, Balls, Held items or Berries. Use Previous and Next to browse 12 items per page. Choose an item and enter a whole quantity from 1 to 999. Changing filters clears a selected item if it no longer matches; the selected gift and Give button stay visible below the list. Give items adds to their current bag. Battle-benefit held items have a limit of one per item across their bag, party and Pokébox. The form shows their ownership and limits the quantity accordingly. New bags still receive the initial 5 Potions and 10 Poké Balls.</p><p>Choose Pokécoins to add 1–999 coins to the bro’s wallet. Check the current balance and balance after the gift, then choose Give Pokécoins. This grants coins without spending the admin’s balance. A new wallet still receives its initial 10 coins. Unconfirmed coin gifts use the same Retry gift protection and are never given twice. Reset adventure clears gifted coins and restores the starting balance.</p><p>Choose Pokémon and search by name or Pokédex number. Give one at a time from Generations 1–4, including supported forms. A bro without a first partner must receive one of the 12 starters first; this saves their starter choice for chapters and missions. Later gifts can be any supported Pokémon. Gifts arrive at their shared level with full HP, max IVs and level-appropriate moves. They join the party, or the Pokébox when all six party slots are full. New Pokémon can join the next battle; the current battle team stays the same.</p><p>Gifts need a connection. If confirmation is lost, use Retry gift to confirm the same gift safely without duplicating it. Closing and reopening Give in this browser tab keeps an unconfirmed gift ready to retry. Players can reopen their party or Pokébox to see new Pokémon; an open bag refreshes within 15 seconds. Reset adventure clears gifted Pokémon, item balances and gift receipts too.</p></div><div class="help-step"><p><strong>View a bro’s collection</strong></p><p>In Your bros, choose View beside any bro, including disabled accounts. Switch between Party, Pokébox and Bag. Party shows up to six partners; Pokébox shows 20 slots per page. Tap a Pokémon for its saved HP, status, held item, stats, nature, ability and moves. These details are view only. Bag shows the bro’s Pokécoins and items currently in their bag, with game sprites, quantities, search and category filters. Items held by Pokémon appear in their details instead. Use Refresh to load changes. During battle, HP and items reflect the last saved state until the battle ends. Viewing needs a connection and does not change the bro’s progress or your own party and bag. Close View and choose Give to send a gift.</p></div><div class="help-step"><p><strong>Trainer artwork</strong></p><p>In Your bros, choose Artwork beside a bro to upload their front view, back view and profile avatar. Each view saves separately and can be replaced or removed. Upload a separate PNG, JPEG or WebP image for each view, up to 10 MB per file. Transparent backgrounds are kept; front and back images keep their proportions. Use a square portrait for the avatar, which appears in the roster and opens the player menu at the top right. Uploads need a connection and are saved with the account. Admins can manage artwork for every bro, including other admins.</p><p>For a purple backdrop, choose Remove purple background on a saved image. Adjust Removal strength and use Show original to compare, then Save cutout to replace that image with a transparent PNG. Cancel or closing the editor keeps the saved original. Check hair and clothing before saving; purple enclosed by the trainer may need manual cleanup. Processing happens in your browser. Loading and saving need a connection. Keep the original file if you want to restore it after saving.</p></div>' : ''}<div class="dialog-actions">${button('Close', 'close', 'button secondary')}</div>`);
	}
	async function refreshAccounts(view = activeView) {
		const generation = authGeneration;
		const request = ++rosterGeneration;
		const { accounts } = await api('accounts');
		if (generation !== authGeneration || view?.disposed || request !== rosterGeneration) return;
		state.accounts = accounts;
		renderRoster(view);
	}
    async function showAdventureReset() {
        const view = activeView, generation = authGeneration;
        try {
            const preview = await api('adventure');
            if (view?.disposed || generation !== authGeneration || view !== activeView) return;
            openDialog('Reset the adventure?', `<form id="adventure-reset-form" data-version="${preview.version}"><div class="reset-body"><p>This resets adventure progress for <strong>all ${preview.trainers} bros</strong>, including admins and disabled accounts.</p><div class="reset-summary"><div><strong>${preview.pokemon}</strong><span>Party &amp; box Pokémon</span></div><div><strong>${preview.completedMissions}</strong><span>Completed missions</span></div><div><strong>${preview.battles}</strong><span>Active battles</span></div><div><strong>${preview.rivalChosen ? 'Chosen' : 'Not chosen'}</strong><span>Rival’s starter</span></div></div><p>Clears party and Pokébox Pokémon, starter choices, mission and Battle-page matches, live challenges, mission rewards and chapter progress. Everyone starts again at level 5 with 5 Potions, 10 Poké Balls and 10 Pokécoins. The rival must choose a starter again.</p><p><strong>Kept:</strong> the bro roster, access codes, passwords, roles, access settings, trainer artwork and all NPC names and artwork, and mission/chapter music settings. Printed QR cards remain valid and can be claimed again, including single-use cards.</p><p class="reset-warning">This cannot be undone. Open screens refresh when they reconnect. Saved, unconfirmed QR scans are discarded.</p><div class="field"><label class="field-label" for="adventure-reset-confirmation">Type RESET to confirm</label><input id="adventure-reset-confirmation" name="confirmation" autocomplete="off" autocapitalize="characters" spellcheck="false" required pattern="RESET" maxlength="5" aria-describedby="reset-confirmation-note"><small id="reset-confirmation-note">No changes happen until you confirm below.</small></div><div class="form-message" aria-live="polite"></div></div><div class="dialog-actions">${button('Cancel', 'close', 'button secondary')}<button class="button danger" type="submit" disabled>Reset adventure for everyone</button></div></form>`);
            document.getElementById('dialog').classList.add('adventure-reset-dialog');
        } catch (error) {
            if (!view?.disposed) view.root.querySelector('#dashboard-message').innerHTML = notice(error.message);
        }
    }
    async function resetAdventure(form) {
        const submit = form.querySelector('[type="submit"]');
        if (submit.disabled || form.elements.confirmation.value !== 'RESET') return;
        const account = state.account, generation = authGeneration;
        submit.disabled = true; form.setAttribute('aria-busy', 'true');
        form.querySelector('.form-message').innerHTML = '';
        try {
            await api('adventure/reset', 'POST', { confirmation: 'RESET', version: Number(form.dataset.version), expectedAccount: account.id });
            if (generation !== authGeneration) return;
            clearViews(); render(); await loadPage({ refresh: true });
            const message = activeView?.root.querySelector('#dashboard-message');
            if (message) {
                message.innerHTML = notice('Adventure reset. Your bro roster and NPC configurations are unchanged. Everyone can choose a starter again.', 'success');
                message.scrollIntoView({ block: 'center' });
            }
        } catch (error) {
            if (generation !== authGeneration) return;
            if (form.isConnected) form.querySelector('.form-message').innerHTML = notice(error.message);
            else refreshAfterReset();
        } finally { submit.disabled = false; form.removeAttribute('aria-busy'); }
    }
	app.addEventListener('click', async event => {
		if (event.target.closest('#player-menu [role="menuitem"]')) closePlayerMenu(true);
		const target = event.target.closest('button');
		if (!target) return;
		if (target.dataset.action === 'player-menu') {
			if (document.getElementById('player-menu').hidden) openPlayerMenu();
			else closePlayerMenu(true);
			return;
		}
		if (['/pokedex', '/bag', '/shop', '/missions', '/battle'].includes(route) && target.dataset.game === 'scan') {
			await router.navigate('/party');
			await loadPage();
			if (activeView?.key !== 'adventure' || !adventure) return;
			if (adventure.pending()) adventure.reviewPending();
			else await adventure.openScanner();
			return;
		}
		if (target.dataset.reveal) {
			const input = document.getElementById(target.dataset.reveal);
			input.type = input.type === 'password' ? 'text' : 'password';
			target.setAttribute('aria-pressed', String(input.type === 'text'));
			target.setAttribute('aria-label', t(input.type === 'text' ? 'Hide password' : 'Show password'));
			return;
		}
		if (target.dataset.action === 'credential') {
			state.adminCode = !state.adminCode;
			document.getElementById('sign-in-credential').innerHTML = state.adminCode ? codeField() : passwordField();
			target.textContent = state.adminCode ? 'Use a password' : 'Use an access code';
			document.querySelector('#sign-in-credential input').focus();
			return;
		}
		if (target.dataset.action === 'guide') return showGuide();
        if (target.dataset.action === 'adventure-reset') return showAdventureReset();
        if (target.dataset.overview) {
            const account = state.accounts.find(account => account.id === target.dataset.overview);
            if (!account || state.account?.role !== 'admin') return;
            const view = activeView;
            openDialog(account.gamertag, '<div id="trainer-overview"></div>');
            trainerOverview = new TrainerOverview(document.getElementById('dialog'), { account, api, escape, icon,
                onClosed: () => { if (activeView === view && !view.disposed) view.root.querySelector(`[data-overview="${account.id}"]`)?.focus({ preventScroll: true }); } });
            return;
        }
        if (target.dataset.give) {
            const account = state.accounts.find(account => account.id === target.dataset.give);
            if (!account?.active || state.account?.role !== 'admin') return;
            const view = activeView;
            openDialog('Give a gift', '<div id="trainer-gifts"></div>');
            giftDialog = new TrainerGiftDialog(document.getElementById('dialog'), { account, actor: state.account, api, escape, icon,
                onClosed: () => { if (activeView === view && !view.disposed) view.root.querySelector(`[data-give="${account.id}"]`)?.focus({ preventScroll: true }); } });
            return;
        }
		if (target.dataset.artwork) {
			const account = state.accounts.find(account => account.id === target.dataset.artwork);
			if (!account) return;
			const view = activeView, generation = authGeneration;
			openDialog(`${account.gamertag} · Trainer artwork`, '<div id="artwork-editor"></div>');
			artworkEditor = new TrainerArtworkEditor(document.getElementById('dialog'), { account, api, escape, icon, onUpdated: (slot, image) => {
				if (generation !== authGeneration || view.disposed) return;
				rosterGeneration++;
				const current = state.accounts.find(entry => entry.id === account.id);
				if (!current) return;
				current.artwork ||= {};
				if (image) current.artwork[slot] = image; else delete current.artwork[slot];
				if (state.account?.id === current.id) {
					state.account.artwork = { ...current.artwork };
					renderTopNavigation();
				}
				renderRoster(view);
			}, onClosed: () => {
				if (activeView === view && !view.disposed) view.root.querySelector(`[data-artwork="${account.id}"]`)?.focus({ preventScroll: true });
			} });
			return;
		}
		if (target.dataset.action === 'close') return document.getElementById('dialog').close();
		if (target.dataset.action === 'logout') {
			if (authenticating) return;
			authenticating = true; authGeneration++;
			target.disabled = true;
			try {
				try { await api('logout', 'POST', {}); PokeOffline.finishLogout(); } catch (error) { if (!error.network) throw error; PokeOffline.deferLogout(); }
				state.account = null;
				authGeneration++;
				state.message = null;
				state.accounts = [];
				render();
			} catch (error) { openDialog('Please try again', notice(error.message)); } finally {
				authenticating = false;
				// This handler owns the button's disabled state for the duration of its request.
				// eslint-disable-next-line ps/require-atomic-updates
				target.disabled = false;
			}
		}
		const account = state.accounts.find(a => a.id === (target.dataset.reset || target.dataset.toggle || target.dataset.promote));
		if (!account) return;
		if (target.dataset.promote) openDialog('Make admin', `<p>Give <strong>${escape(account.gamertag)}</strong> administrator access?</p><p>They will be able to manage the roster, view access codes and promote other trainers. Their current sessions will end. They can sign in again using this same code.</p><p class="current-code">Access code ${codeDisplay(account.accessCode)}</p><form id="promote-form" data-id="${escape(account.id)}"><div class="form-message" aria-live="polite"></div><div class="dialog-actions">${button('Cancel', 'close', 'button secondary')}<button type="submit" class="button">${icon('shield')}Make admin</button></div></form>`);
		if (target.dataset.reset) openDialog('Generate new code', `<p>${escape(account.gamertag)}</p><form id="reset-form" data-id="${escape(account.id)}"><div class="form-message" aria-live="polite"></div><p class="current-code">Current code ${codeDisplay(account.accessCode)}</p><p>A new six-character code will replace this one and end existing sessions. Share the new code privately.</p><div class="dialog-actions">${button('Cancel', 'close', 'button secondary')}<button type="submit" class="button">${text('Generate new code')}</button></div></form>`);
		if (target.dataset.toggle) openDialog(account.active ? 'Disable access' : 'Enable access', `<p>${escape(account.gamertag)}</p><p>${text(account.active ? 'This trainer will be signed out and unable to sign in until access is enabled again.' : 'This trainer will be able to sign in with their existing access code.')}</p><form id="toggle-form" data-id="${escape(account.id)}" data-active="${!account.active}"><div class="form-message" aria-live="polite"></div><div class="dialog-actions">${button('Cancel', 'close', 'button secondary')}<button type="submit" class="button ${account.active ? 'danger' : ''}">${text(account.active ? 'Disable access' : 'Enable access')}</button></div></form>`);
	});
	app.addEventListener('submit', async event => {
		event.preventDefault();
		const form = event.target;
        if (form.id === 'adventure-reset-form') { await resetAdventure(form); return; }
		if (!['login-form', 'create-form', 'promote-form', 'reset-form', 'toggle-form'].includes(form.id)) return;
		if (form.id === 'login-form' && authenticating) return;
		const view = activeView, generation = authGeneration;
		const submit = form.querySelector('[type="submit"]');
		if (!submit || submit.disabled) return;
		const message = form.querySelector('.form-message');
		const data = Object.fromEntries(new FormData(form));
		submit.disabled = true;
		form.setAttribute('aria-busy', 'true');
		message.innerHTML = '';
		try {
			if (form.id === 'login-form') {
				authenticating = true; authGeneration++;
				// Login submissions are serialized by the disabled submit button above.
				/* eslint-disable ps/require-atomic-updates */
				if (PokeOffline.needsLogout()) { await api('logout', 'POST', {}); PokeOffline.finishLogout(); }
                state.account = (await api('login', 'POST', { ...data, admin: state.admin })).account;
                authGeneration++;
                state.offline = false; PokeOffline.save(state.account);
				state.message = null;
				/* eslint-enable ps/require-atomic-updates */
				render();
				await loadPage();
			} else {
				const result = await api(form.id === 'create-form' ? 'accounts' : `accounts/${form.dataset.id}`, form.id === 'create-form' ? 'POST' : 'PATCH', form.id === 'toggle-form' ? { active: form.dataset.active === 'true' } : form.id === 'reset-form' ? { regenerateCode: true } : form.id === 'promote-form' ? { role: 'admin' } : data);
				if (generation !== authGeneration || view.disposed) return;
				if (form.id === 'create-form') {
					form.reset();
					message.innerHTML = `<div class="notice success" role="status">Trainer created: <strong>${escape(data.gamertag)}</strong><div class="issued-code">${codeDisplay(result.accessCode)}</div>Share this access code privately.</div>`;
					view.root.querySelector('#search').value = '';
				} else {
					if (form.isConnected && form.closest('dialog')?.open) document.getElementById('dialog').close();
					if (result.accessCode) view.root.querySelector('#create-form .form-message').innerHTML = '';
					view.root.querySelector('#dashboard-message').innerHTML = result.accessCode ? `<div class="notice success" role="status">New access code ${codeDisplay(result.accessCode)}. Share it privately.</div>` : notice(form.id === 'promote-form' ? 'Trainer promoted to admin. They can sign in again with their existing access code.' : 'Trainer updated.', 'success');
				}
				try { await refreshAccounts(view); } catch (error) { if (!view.disposed) view.root.querySelector('#dashboard-message').innerHTML = notice(error.message); }
			}
		} catch (error) {
			const current = !view.disposed && (form.isConnected ? message : view.root.querySelector('#dashboard-message'));
			if (current) current.innerHTML = notice(error.message);
		} finally { if (form.id === 'login-form') authenticating = false; submit.disabled = false; form.removeAttribute('aria-busy'); }
	});
	app.addEventListener('input', event => {
        if (event.target.id === 'search') renderRoster();
        if (event.target.id === 'adventure-reset-confirmation') {
            const form = event.target.form;
            form.querySelector('[type="submit"]').disabled = form.hasAttribute('aria-busy') || event.target.value !== 'RESET';
        }
    });
    async function init() {
        if (initializing || authenticating) return;
        initializing = true;
        const generation = authGeneration;
        try {
        state.message = null;
        try {
            if (PokeOffline.needsLogout()) { await api('logout', 'POST', {}); PokeOffline.finishLogout(); }
            const account = (await api('session')).account;
            if (generation !== authGeneration) return;
            if (account?.id !== state.account?.id || account?.role !== state.account?.role) authGeneration++;
            state.account = account;
            state.offline = false;
            if (state.account) PokeOffline.save(state.account); else PokeOffline.clear();
        } catch (error) {
            if (generation !== authGeneration) return;
            state.offline = !!error.network;
            const saved = PokeOffline.profile();
            state.account = error.network && !state.admin && !PokeOffline.needsLogout() ? saved?.account || null : null;
            state.message = state.account ? null : error.network ? 'Connect to sign in. Your saved party is available on this device after your first visit.' : error.message;
        }
        const currentEditor = artworkEditor || activeView?.controller?.editor;
        const sameSession = state.account && sessionKey === `${state.account.id}:${state.account.role}`;
        const keepArtworkEditor = currentEditor && !currentEditor.disposed && sameSession;
        const keepCenterVisit = sameSession && !adventure?.disposed && adventure?.center?.dialog?.open;
        const keepPokemonSummary = sameSession && !adventure?.disposed && adventure?.summarySession && adventure.summaryDialog?.open;
        const keepChapterStory = sameSession && activeView?.key === '/admin/chapters' && activeView.controller?.story?.dialog.open;
        const keepBattleScene = sameSession && ['/missions','/battle'].includes(activeView?.key) && (activeView.controller?.playing || activeView.controller?.busy);
        const keepGiftDialog = sameSession && giftDialog && !giftDialog.disposed && giftDialog.dialog.open;
        const keepTrainerOverview = sameSession && trainerOverview && !trainerOverview.disposed && trainerOverview.dialog.open;
        if (!keepCenterVisit && !keepTrainerOverview && !keepArtworkEditor && !keepPokemonSummary && !keepChapterStory && !keepBattleScene && !keepGiftDialog) render(); else renderTopNavigation();
        await loadPage({ refresh: true });
        } finally { initializing = false; }
    }
    window.addEventListener('offline', () => { state.offline = true; adventure?.setOffline(true); });
	const router = new PokeRouter({
		routes: ['/', '/party', '/box', '/pokedex', '/bag', '/shop', '/missions', '/battle', '/starter', '/admin', '/admin/bros', '/admin/pokemon', '/admin/npcs', '/admin/chapters', '/admin/music'],
		onChange: url => {
			const previousView = activeView?.key;
			route = url.pathname.replace(/\/$/, '') || '/';
			state.admin = route === '/admin' || route.startsWith('/admin/');
			if (route === '/admin/pokemon') finderUrl = url.pathname + url.search;
			state.message = null;
			render();
			const loaded = activeView.loaded;
			const loading = loadPage({ refresh: previousView !== 'adventure' });
			return loaded ? undefined : loading;
		},
	});
    const reconnect = () => {
        if (navigator.onLine && !document.hidden && !adventure?.busy &&
            (state.offline || adventure?.offline || PokeOffline.pending() || PokeOffline.needsLogout())) void init();
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    document.addEventListener('visibilitychange', reconnect);
    // A reachable server can return without an online event (for example after Wi-Fi or server outages).
    setInterval(reconnect, 5000);
    // Observe resets from other devices; writes also reject old adventure versions.
    setInterval(() => {
        if (state.account && navigator.onLine && !document.hidden) {
            const generation = authGeneration;
            void api('adventure/version').then(result => { if (generation === authGeneration) adventure?.updateServices(result.services); }).catch(() => {});
        }
    }, 15000);
    window.addEventListener('storage', event => {
        if (event.key === 'pokebros.adventure-version.v1' && event.newValue !== null && adoptProgressVersion(Number(event.newValue))) refreshAfterReset();
    });
    void init();
})();
