'use strict';

(() => {
	const { document, location } = globalThis;
	const paths = {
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
	};
	const errorKeys = {
		login: 'Gamertag or sign-in details are incorrect, or access is disabled.',
		gamertag: 'Use 3–20 letters, numbers, spaces, underscores or hyphens. Start with a letter or number.',
		password: 'Use a password between 12 and 128 characters.',
		duplicate: 'That gamertag is already in use.',
		forbidden: 'Your session has expired or you do not have access. Please sign in again.',
		missing: 'This trainer could not be found or is already an administrator.',
		inactive: 'Enable this trainer’s access before making them an admin.',
		rate: 'Too many attempts. Please try again in 15 minutes.',
		request: 'Please check your details and try again.',
		server: 'The server is unavailable. Please try again.',
	};
	const state = { account: null, accounts: [], adminCode: false, admin: location.pathname.replace(/\/$/, '') === '/admin', message: null };
	const app = document.getElementById('app');
	const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const t = key => key;
	const text = key => escape(t(key));
	const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.shield}"/></svg>`;
	const button = (key, action, cls = 'text-button', symbol = '') => `<button type="button" class="${cls}" data-action="${action}">${symbol ? icon(symbol) : ''}${text(key)}</button>`;
	const notice = (message, type = 'error') => `<div class="notice ${type}" role="${type === 'error' ? 'alert' : 'status'}">${text(message)}</div>`;
	async function api(route, method = 'GET', body) {
		let response;
		try {
			response = await fetch(`/api/trainer-portal/${route}`, { method, signal: AbortSignal.timeout(15000), credentials: 'same-origin', cache: 'no-store', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Portal-Request': '1' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
			const result = await response.json();
			if (!response.ok) throw new Error(errorKeys[result.error] || errorKeys.server);
			return result;
		} catch (error) {
			if (Object.values(errorKeys).includes(error.message)) throw error;
			throw new Error(errorKeys.server);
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
	function render() {
		document.documentElement.lang = 'en';
		document.title = `Pokémon Showdown | ${t(state.admin ? 'Admin portal' : 'Trainer portal')}`;
		document.querySelector('meta[name="description"]').content = t('Familiar faces. New rivals. A whole world of possibility. Your journey begins with you.');
		app.innerHTML = `<div class="shell"><header class="topbar"><a href="/" class="brand" aria-label="Pokémon Showdown"><span class="pokeball-mark" aria-hidden="true"></span><span class="brand-name">POKÉBROS<span>SHOWDOWN</span></span></a><nav class="nav" aria-label="${text('Navigation')}">${button('Trainer guide', 'guide', 'nav-link guide-link', 'book')}<span class="nav-separator"></span>${state.account ? button('Sign out', 'logout', 'nav-link', 'logout') : `<a class="nav-link ${state.admin ? 'current' : ''}" href="${state.admin ? '/' : '/admin'}">${icon(state.admin ? 'user' : 'shield')}${text(state.admin ? 'Trainer' : 'Admin')}</a>`}</nav></header>${state.account ? state.admin && state.account.role === 'admin' ? dashboard() : home() : welcome()}<footer class="footer"><span class="footer-brand">${icon('shield')}${text('Broweekend 2027')}</span>${button('Trainer guide', 'guide')}</footer></div><dialog id="dialog" aria-labelledby="dialog-title"></dialog>`;
		if (state.account?.role === 'admin' && state.admin) renderRoster();
	}
	function welcome() {
		return `<main class="welcome"><section class="hero"><div class="eyebrow">${text('Your adventure awaits')}</div><h1>${text('Your next chapter.')}<br><em>${text('Starts here.')}</em></h1><p class="hero-description">${text('Familiar faces. New rivals. A whole world of possibility. Your journey begins with you.')}</p><div class="scene" aria-hidden="true"><div class="orbit"></div><div class="stage"></div><div class="ball"></div><img class="pokemon charizard" src="/portal/assets/charizard.png" alt="" width="300" height="300"><img class="pokemon pikachu" src="/portal/assets/pikachu.png" alt="" width="150" height="150"><span class="scene-label">POKÉMON SHOWDOWN</span></div><div class="hero-bottom"><span class="mini-balls" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>${text('Every great story starts with a bro.')}</div></section><section class="login-area" aria-labelledby="login-title"><div class="card"><div class="card-icon">${icon(state.admin ? 'shield' : 'user')}</div><h2 id="login-title">${text(state.admin ? 'Welcome, administrator.' : 'Welcome, bro.')}</h2><p class="card-intro">${text(state.admin ? 'Sign in to manage your bros.' : 'Sign in and take your next step into the adventure.')}</p><form id="login-form"><div class="form-message" aria-live="polite">${state.message ? notice(state.message) : ''}</div>${gamertagField()}<div id="sign-in-credential">${state.admin && !state.adminCode ? passwordField() : codeField()}</div><div class="form-helper ${state.admin ? 'admin-login-helper' : ''}">${state.admin ? button(state.adminCode ? 'Use a password' : 'Use an access code', 'credential') : ''}</div><button class="button full" type="submit">${icon(state.admin ? 'shield' : 'play')}${text(state.admin ? 'Enter admin portal' : 'Begin your adventure')}</button></form><div class="access-note">${icon('shield')}<span>${text(state.admin ? 'Administrator access only. Promoted trainers can sign in with their existing access code.' : 'Your admin provides your gamertag and six-character access code. Contact them to get started.')}</span></div></div></section></main>`;
	}
	function home() {
		return `<main class="dashboard"><section class="trainer-home"><div class="card"><div class="eyebrow">${text('Trainer verified')}</div><img src="/portal/assets/pikachu.png" alt="" width="160" height="160"><h1>${text('Welcome, trainer.')}<br><span style="color:var(--gold)">${escape(state.account.gamertag)}</span></h1><p>${text('You are all set. Your next adventure is waiting.')}</p>${button('Open battle client', 'play', 'button', 'play')}${state.account.role === 'admin' ? `<a class="button secondary" href="/admin">${icon('shield')}${text('Admin portal')}</a>` : ''}<p class="client-note">${text('The battle client uses a separate Pokémon Showdown account. Your portal sign-in details stay here.')}</p><div class="home-message" aria-live="polite"></div></div></section></main>`;
	}
	function dashboard() {
		return `<main class="dashboard"><div class="page-heading"><div><div class="eyebrow">${text('Admin portal')}</div><h1>${text('Your bros')}</h1><p>${text('Create accounts, manage access, and get your bros ready to play.')}</p></div><span class="session-tag">${icon('shield')}${escape(state.account.gamertag)}</span></div><div id="dashboard-message" aria-live="polite"></div><div class="admin-grid"><section class="card"><div class="card-icon">${icon('plus')}</div><h2>${text('Add a bro')}</h2><p class="card-intro">${text('Enter a gamertag. We generate a six-character access code for you.')}</p><form id="create-form"><div class="form-message" aria-live="polite"></div>${gamertagField(true)}<button class="button full" type="submit">${icon('plus')}${text('Create bro')}</button></form></section><section><div class="stats" id="stats"></div><div class="roster"><div class="roster-head"><h2>${text('Bro roster')}</h2><label class="input-wrap search">${icon('search')}<span class="sr-only">${text('Search bros')}</span><input id="search" type="search" placeholder="${text('Search bros')}" autocomplete="off"></label></div><div id="roster"></div></div></section></div></main>`;
	}
	function renderRoster() {
		const trainers = state.accounts.filter(a => a.role === 'trainer');
		document.getElementById('stats').innerHTML = [['Total trainers', trainers.length], ['Active', trainers.filter(a => a.active).length], ['Disabled', trainers.filter(a => !a.active).length]].map(([label, value]) => `<div class="stat"><strong>${value}</strong><span>${text(label)}</span></div>`).join('');
		const query = document.getElementById('search').value.trim().toLowerCase();
		const accounts = state.accounts.filter(a => a.gamertag.toLowerCase().includes(query));
		document.getElementById('roster').innerHTML = accounts.length ? `<div class="table-scroll"><table><thead><tr><th scope="col">${text('Gamertag')}</th><th scope="col" class="code-heading">${text('Access code')}</th><th scope="col">${text('Access')}</th><th scope="col" style="text-align:right">${text('Actions')}</th></tr></thead><tbody>${accounts.map(account => `<tr><td class="trainer-name-cell"><div class="trainer-cell"><span class="avatar" aria-hidden="true">${escape(account.gamertag.slice(0, 2).toUpperCase())}</span><span><strong>${escape(account.gamertag)}</strong><small>${text(account.role === 'admin' ? 'Administrator' : 'Trainer')}</small></span></div></td><td class="trainer-code-cell"><span class="mobile-code-label">Access code</span>${account.accessCode ? codeDisplay(account.accessCode) : '<span class="no-code">—</span>'}</td><td class="trainer-access-cell"><span class="badge ${account.active ? '' : 'disabled'}">${text(account.active ? 'Active' : 'Disabled')}</span></td><td class="trainer-actions-cell"><div class="row-actions">${account.role === 'trainer' ? `<button type="button" class="icon-button" data-reset="${escape(account.id)}" aria-label="${text('Generate new code')}: ${escape(account.gamertag)}" title="${text('Generate new code')}">${icon('key')}</button><button type="button" class="icon-button" data-toggle="${escape(account.id)}" aria-label="${text(account.active ? 'Disable access' : 'Enable access')}: ${escape(account.gamertag)}" title="${text(account.active ? 'Disable access' : 'Enable access')}">${icon(account.active ? 'power' : 'check')}</button>${account.active ? `<button type="button" class="icon-button promote-button" data-promote="${escape(account.id)}" aria-label="Make admin: ${escape(account.gamertag)}" title="Make admin">${icon('shield')}</button>` : ''}` : icon('shield')}</div></td></tr>`).join('')}</tbody></table></div>` : `<p class="empty">${text('No trainers found.')}</p>`;
	}
	function openDialog(title, content) {
		const dialog = document.getElementById('dialog');
		dialog.innerHTML = `<button type="button" class="icon-button dialog-close" data-action="close" aria-label="${text('Close')}">${icon('close')}</button><h2 id="dialog-title">${text(title)}</h2>${content}`;
		dialog.showModal();
	}
	function showGuide() {
		openDialog('Trainer guide', `<p><strong>${text('Getting started')}</strong></p><p>${text('Your admin provides your gamertag and six-character access code. Contact them to get started.')}</p><div class="dialog-actions">${button('Close', 'close', 'button secondary')}</div>`);
	}
	async function refreshAccounts() {
		state.accounts = (await api('accounts')).accounts;
		renderRoster();
	}
	function clientUrl() {
		const host = location.hostname.replace(/-/g, '=').replace(/\./g, '-').replace(/:/g, '--').replace(/=/g, '---');
		const port = location.port || (location.protocol === 'https:' ? '443' : '80');
		let suffix = port !== (location.protocol === 'https:' ? '443' : '8000') ? `--${port}` : '';
		let protocol = 'https:';
		if (location.protocol !== 'https:' && host !== 'localhost') { protocol = 'http:'; suffix += '.insecure'; }
		const route = /^\/[a-zA-Z0-9][a-zA-Z0-9-]*\/?$/.test(location.pathname) && !['/admin', '/admin/'].includes(location.pathname) ? location.pathname : '/';
		return `${protocol}//${host}${suffix}.psim.us${route}`;
	}
	app.addEventListener('click', async event => {
		const target = event.target.closest('button');
		if (!target) return;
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
		if (target.dataset.action === 'close') return document.getElementById('dialog').close();
		if (target.dataset.action === 'logout' || target.dataset.action === 'play') {
			target.disabled = true;
			try {
				if (target.dataset.action === 'logout') {
					await api('logout', 'POST', {});
					state.account = null;
					state.message = null;
					state.accounts = [];
					render();
				} else {
					if (!(await api('session')).account) {
						state.account = null;
						state.message = errorKeys.forbidden;
						render();
						return;
					}
					location.assign(clientUrl());
				}
			} catch (error) { openDialog('Please try again', notice(error.message)); } finally {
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
		const submit = form.querySelector('[type="submit"]');
		if (!submit || submit.disabled) return;
		const message = form.querySelector('.form-message');
		const data = Object.fromEntries(new FormData(form));
		submit.disabled = true;
		form.setAttribute('aria-busy', 'true');
		message.innerHTML = '';
		try {
			if (form.id === 'login-form') {
				// Login submissions are serialized by the disabled submit button above.
				/* eslint-disable ps/require-atomic-updates */
				state.account = (await api('login', 'POST', { ...data, admin: state.admin })).account;
				state.message = null;
				/* eslint-enable ps/require-atomic-updates */
				render();
				if (state.admin) await refreshAccounts();
			} else {
				const result = await api(form.id === 'create-form' ? 'accounts' : `accounts/${form.dataset.id}`, form.id === 'create-form' ? 'POST' : 'PATCH', form.id === 'toggle-form' ? { active: form.dataset.active === 'true' } : form.id === 'reset-form' ? { regenerateCode: true } : form.id === 'promote-form' ? { role: 'admin' } : data);
				if (form.id === 'create-form') {
					form.reset();
					message.innerHTML = `<div class="notice success" role="status">Trainer created: <strong>${escape(data.gamertag)}</strong><div class="issued-code">${codeDisplay(result.accessCode)}</div>Share this access code privately.</div>`;
					document.getElementById('search').value = '';
				} else {
					document.getElementById('dialog').close();
					if (result.accessCode) document.querySelector('#create-form .form-message').innerHTML = '';
					document.getElementById('dashboard-message').innerHTML = result.accessCode ? `<div class="notice success" role="status">New access code ${codeDisplay(result.accessCode)}. Share it privately.</div>` : notice(form.id === 'promote-form' ? 'Trainer promoted to admin. They can sign in again with their existing access code.' : 'Trainer updated.', 'success');
				}
				try { await refreshAccounts(); } catch (error) { document.getElementById('dashboard-message').innerHTML = notice(error.message); }
			}
		} catch (error) {
			const current = document.contains(message) ? message : document.getElementById('dashboard-message');
			if (current) current.innerHTML = notice(error.message);
		} finally { submit.disabled = false; form.removeAttribute('aria-busy'); }
	});
	app.addEventListener('input', event => { if (event.target.id === 'search')renderRoster(); });
	async function init() {
		try {
			state.account = (await api('session')).account;
			if (state.admin && state.account?.role !== 'admin')state.account = null;
		} catch (error) { state.message = error.message; }
		render();
		if (state.admin && state.account) {
			try { await refreshAccounts(); } catch (error) { document.getElementById('dashboard-message').innerHTML = notice(error.message); }
		}
	}
	void init();
})();
