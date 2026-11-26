'use strict';

(() => {
  const statNames = { hp: 'HP', atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed' };
  const conditions = { psn: ['poison', 'Poisoned'], tox: ['poison', 'Badly poisoned'], par: ['paralysis', 'Paralyzed'], brn: ['burn', 'Burned'], slp: ['sleep', 'Asleep'], frz: ['freeze', 'Frozen'] };
  function condition(pokemon) {
    if (!pokemon.level) return ['unknown', 'Not synced'];
    if (pokemon.hp === 0) return ['fainted', 'Fainted'];
    return conditions[pokemon.status] || ['healthy', 'Healthy'];
  }
  function gender(pokemon) {
    return ({ M: ['♂', 'Male'], F: ['♀', 'Female'], N: ['—', 'Genderless'] })[pokemon.gender] || ['?', 'Gender not saved'];
  }
  function hp(pokemon) { return pokemon.maxHp ? Math.round(pokemon.hp / pokemon.maxHp * 100) : 0; }
  function card(pokemon, index, helpers) {
    const { escape, icon, text = value => value } = helpers, [status, statusName] = condition(pokemon), [symbol, genderName] = gender(pokemon);
    const health = hp(pokemon), item = pokemon.level ? pokemon.item || text('No item') : text('Not synced');
    const tag = helpers.readOnly ? 'article' : 'button';
    return `<${tag} ${helpers.readOnly ? '' : `type="button" data-pokemon="${escape(pokemon.id)}" aria-haspopup="dialog" aria-controls="dialog"`} class="team-card" aria-label="${escape(pokemon.name)}${pokemon.level ? `, level ${pokemon.level}` : ''}${helpers.readOnly ? '' : ', view details'}">
      <span class="team-card-name"><strong>${escape(pokemon.name)}</strong><span class="team-gender gender-${pokemon.gender || 'N'}" role="img" aria-label="${text(genderName)}">${symbol}</span></span>
      <span class="team-card-body"><span class="team-art">${helpers.partyArt(pokemon)}</span><span class="team-vitals"><span class="team-level">Lv. <strong>${pokemon.level ?? '—'}</strong></span><span class="team-hp-numbers">HP <strong>${pokemon.hp ?? '—'}</strong><span> / ${pokemon.maxHp ?? '—'}</span></span></span></span>
      <span class="team-hp-track ${health <= 20 ? 'hp-low' : health <= 50 ? 'hp-mid' : ''}" role="meter" aria-label="${escape(pokemon.name)} HP" aria-valuemin="0" aria-valuemax="${pokemon.maxHp || 1}" aria-valuenow="${pokemon.hp || 0}" aria-valuetext="${pokemon.maxHp ? `${pokemon.hp} ${text('of')} ${pokemon.maxHp} HP` : text('HP not saved')}"><span style="width:${health}%"></span></span>
      <span class="team-card-footer"><span class="condition condition-${status}" title="${text(statusName)}">${text(status === 'poison' && pokemon.status === 'tox' ? 'Toxic' : statusName)}</span><span class="team-item" title="${text('Held item')}: ${escape(item)}">${icon('box')}<span>${escape(item)}</span></span></span>
    </${tag}>`;
  }
  function moveRule(pokemon, { data, offline, busy }) {
    const party = pokemon.location === 'party';
    const reason = offline ? 'Connect to move Pokémon.' : busy ? 'Updating your collection…' : party && data.party.length <= 1 ? 'Keep at least one Pokémon in your party.' : !party && data.party.length >= 6 ? 'Your party is full. Send a partner to the Pokébox first.' : '';
    return { disabled: !!reason, reason, location: party ? 'box' : 'party', label: party ? 'Send to Pokébox' : 'Add to party' };
  }
  function boxCard(pokemon, helpers) {
    const { escape, icon } = helpers, [status, statusName] = condition(pokemon), [symbol, genderName] = gender(pokemon);
    const health = hp(pokemon);
    return `<button type="button" class="box-card" data-pokemon="${escape(pokemon.id)}" aria-haspopup="dialog" aria-controls="dialog" aria-label="${escape(pokemon.name)}, level ${pokemon.level ?? 'not synced'}, ${genderName}, ${statusName}, view details">
      ${status !== 'healthy' ? `<span class="box-condition condition-${status}" role="img" aria-label="${statusName}" title="${statusName}"></span>` : ''}
      ${pokemon.item ? `<span class="box-held-item" role="img" aria-label="Held item: ${escape(pokemon.item)}" title="${escape(pokemon.item)}">${icon('box')}</span>` : ''}
      <span class="box-artwork">${helpers.partyArt(pokemon)}</span>
      <strong class="box-name" title="${escape(pokemon.name)}">${escape(pokemon.name)}</strong>
      <span class="box-meta"><span>Lv. ${pokemon.level ?? '—'}</span><span class="gender-${pokemon.gender || 'N'}" aria-label="${genderName}">${symbol}</span></span>
      <span class="team-hp-track ${health <= 20 ? 'hp-low' : health <= 50 ? 'hp-mid' : ''}" role="meter" aria-label="${escape(pokemon.name)} HP" aria-valuemin="0" aria-valuemax="${pokemon.maxHp || 1}" aria-valuenow="${pokemon.hp || 0}" aria-valuetext="${pokemon.maxHp ? `${pokemon.hp} of ${pokemon.maxHp} HP` : 'HP not saved'}"><span style="width:${health}%"></span></span>
    </button>`;
  }
  function natureEffect(nature) {
    return nature?.plus ? `${statNames[nature.plus]} ↑ · ${statNames[nature.minus]} ↓` : 'No stat changes';
  }
  function movePills(move, { escape, icon, text = value => value }) {
    const category = move.category.toLowerCase();
    const categoryIcon = { physical: 'impact', special: 'orb', status: 'modifiers' }[category];
    const pp = move.maxPp === undefined ? `${move.pp}` : `${move.pp} / ${move.maxPp}`;
    const metric = (kind, symbol, label, value, explanation) => `<span class="move-pill move-pill-${kind}" title="${escape(text(explanation))}">${icon(symbol)}<span>${text(label)} <span class="move-pill-value">${escape(value)}</span></span></span>`;
    return `<span class="move-tags"><span class="type-badge type-${move.type.toLowerCase()}">${escape(text(move.type))}</span><span class="move-pill move-pill-${category}">${icon(categoryIcon)}<span>${escape(text(move.category))}</span></span></span>
      <span class="move-metrics">${metric('pp', 'charges', 'PP', pp, move.maxPp === undefined ? 'Base Power Points for this move.' : 'Current / maximum Power Points.')}${metric('power', 'bolt', 'Power', move.power || '—', move.power ? 'Base power.' : 'No fixed base power. See the move description.')}${metric('accuracy', 'target', 'Accuracy', move.accuracy === null ? '—' : `${move.accuracy}%`, move.accuracy === null ? 'No accuracy percentage is listed for this move.' : 'Accuracy percentage.')}</span>`;
  }
  function editor(pokemon, options, helpers) {
    const { escape } = helpers;
    return `<form id="pokemon-edit-form"><fieldset class="summary-edit-fields"><legend class="sr-only">Edit ${escape(pokemon.name)}</legend>
      <section class="summary-edit-section summary-nature-section"><label class="summary-edit-heading" for="pokemon-nature">Nature</label><select id="pokemon-nature" name="nature">${options.natures.map(nature => `<option value="${escape(nature.id)}" ${nature.id === pokemon.nature.id ? 'selected' : ''}>${escape(nature.name)} · ${natureEffect(nature)}</option>`).join('')}</select></section>
      <fieldset class="summary-edit-section"><legend>Ability</legend>${options.abilities.length === 1 ? '<p class="summary-edit-hint">This Pokémon has one available ability.</p>' : ''}<div class="summary-ability-choices">${options.abilities.map((ability, index) => `<label class="summary-choice-card ${options.abilities.length === 1 ? 'summary-only-ability' : ''}" for="pokemon-ability-${index}"><input type="radio" id="pokemon-ability-${index}" name="ability" value="${escape(ability.name)}" ${ability.name === pokemon.ability.name ? 'checked' : ''} ${options.abilities.length === 1 ? 'disabled' : ''}><span class="summary-choice-content"><strong>${escape(ability.name)}</strong><span class="summary-choice-description">${escape(ability.description)}</span></span></label>`).join('')}</div></fieldset>
      <section class="summary-edit-section" aria-labelledby="summary-slots-title"><h3 class="summary-edit-heading" id="summary-slots-title">Moves <span>Level ${options.level}</span></h3><p class="summary-edit-hint" id="move-slot-help">Tap a slot, then choose its move below. Keep 1–4 different moves.</p><div class="summary-move-slots" role="group" aria-label="Move slots">${Array.from({ length: 4 }, (_, index) => `<button type="button" class="summary-move-slot" data-move-slot="${index}" aria-pressed="${index === 0}" aria-controls="summary-move-choices" aria-describedby="move-slot-help"><span>Move ${index + 1}</span><strong data-slot-name>${escape(pokemon.moves[index]?.name || 'Empty slot')}</strong></button>`).join('')}</div></section>
      <fieldset class="summary-edit-section summary-move-picker" id="summary-move-choices"><legend id="summary-move-picker-title">Choose Move 1</legend><p class="summary-edit-hint">Level-up moves available at level ${options.level}, plus retained moves from earlier forms. Moves assigned to another slot are marked below.</p><div class="summary-move-choices">
      <label class="summary-choice-card summary-empty-choice" for="pokemon-move-empty"><input type="radio" id="pokemon-move-empty" name="selectedMove" value="" data-move-choice><span class="summary-choice-content"><strong>Empty slot</strong><span class="summary-choice-description">Remove the move from this slot.</span></span></label>
      ${options.moves.map(move => `<label class="summary-choice-card" for="pokemon-move-${escape(move.id)}"><input type="radio" id="pokemon-move-${escape(move.id)}" name="selectedMove" value="${escape(move.id)}" data-move-choice><span class="summary-choice-content"><span class="summary-choice-title"><strong>${escape(move.name)}</strong><span>${move.retained ? 'Known move' : `Lv. ${move.level}`}</span></span>${movePills(move, helpers)}<span class="summary-choice-description">${escape(move.description)}</span><span class="summary-choice-assigned" data-move-assigned hidden></span></span></label>`).join('')}</div></fieldset>
      </fieldset><div class="summary-edit-footer"><p class="summary-edit-hint">All IVs: 31 / 31 · Changes save when you confirm.</p>
      <p class="summary-feedback" data-summary-message role="status" aria-live="polite" hidden></p><p class="summary-edit-hint" data-edit-connection hidden>Connect to save changes.</p>
      <div class="summary-edit-actions"><button type="button" class="button secondary" data-summary-cancel>Cancel</button><button type="submit" class="button" data-summary-save>Save changes</button></div></div></form>`;
  }
  function details(pokemon, helpers, session = {}) {
    const { escape } = helpers, [status, statusName] = condition(pokemon), [symbol, genderName] = gender(pokemon);
    const rule = session.readOnly ? null : moveRule(pokemon, helpers), nature = pokemon.nature;
    const hero = `<div class="summary-hero"><div class="summary-sprite">${helpers.partyArt(pokemon)}</div><div><p class="summary-origin">#${String(pokemon.num).padStart(3, '0')} · ${pokemon.isStarter ? 'First partner' : pokemon.location === 'party' ? (session.readOnly ? 'In party' : 'In your party') : (session.readOnly ? 'In Pokébox' : 'In your Pokébox')}</p><p class="summary-level">Lv. ${pokemon.level ?? '—'} <span class="gender-${pokemon.gender || 'N'}" aria-label="${genderName}">${symbol} ${genderName}</span></p><div class="pokemon-types">${pokemon.types.map(type => `<span class="type-badge type-${type.toLowerCase()}">${escape(type)}</span>`).join('')}</div><p class="summary-health">HP <strong>${pokemon.hp ?? '—'} / ${pokemon.maxHp ?? '—'}</strong> <span class="condition condition-${status}">${statusName}</span></p><p class="summary-item">Held item: ${escape(pokemon.item || 'None')}</p></div></div>`;
    if (!session.readOnly && session.editing) return hero + editor(pokemon, session.options, helpers);
    if (!session.readOnly && session.caring) return `${hero}<section class="summary-care" aria-label="Use an item"><div class="summary-care-heading"><h3>Use an item</h3><button type="button" class="text-button" data-care-back>Back to details</button></div>
      <p class="summary-care-note">Use medicine, evolve with an item, or give a held item from your bag. Visit the Shop for more supplies.</p>
      ${session.care.battling ? '<p class="notice">Finish or leave your battle before using items here.</p>' : ''}
      ${session.pendingMedicine ? `<p class="notice">An item use is unconfirmed. Check it before using another item.</p><button class="button secondary" type="button" data-care-retry ${helpers.busy ? 'disabled' : ''}>Check and retry</button>` : ''}
      <div class="summary-care-items">${session.care.items.map(item => `<button type="button" class="summary-care-item" data-care-item="${escape(item.id)}" data-available="${item.canUse}" ${!item.canUse || helpers.busy || session.pendingMedicine ? 'disabled' : ''}><span>${PokeItemArt.html(item.id)}<strong>${escape(item.name)}</strong><b>×${item.quantity}</b></span><small>${escape(item.description)}</small>${item.reason ? `<small class="care-reason">${escape(item.reason)}</small>` : ''}</button>`).join('') || '<p class="summary-care-note">No medicine in your bag.</p>'}</div>
      <div class="summary-care-held"><h4>Evolution</h4><p class="summary-care-note">Use a compatible stone or trade-evolution item. One item is consumed; trading is not required. Your partner keeps its level, moves and place in your team.</p><div class="summary-care-items">${(session.care.evolutions || []).map(item => `<button type="button" class="summary-care-item" data-care-item="${escape(item.id)}" data-available="${item.canUse}" ${!item.canUse || helpers.busy || session.pendingMedicine ? 'disabled' : ''}><span>${PokeItemArt.html(item.id)}<strong>${item.fromHeld ? 'Use held ' : ''}${escape(item.name)}</strong><b>${item.fromHeld ? 'Held' : `×${item.quantity}`}</b></span><small>${item.target ? `Evolve into ${escape(item.target)}. Consumes this item.` : 'Not compatible with this form.'}</small>${item.reason ? `<small class="care-reason">${escape(item.reason)}</small>` : ''}</button>`).join('') || '<p class="summary-care-note">No evolution stones or trade-evolution items available. Find them in the Shop.</p>'}</div></div>
      <div class="summary-care-held"><h4>Held item</h4><p class="summary-care-note">One item per Pokémon. Replacing it returns the previous item to your bag. Single-use items stay consumed after battle.</p>
      ${pokemon.item ? `<button class="button secondary" type="button" data-care-hold="" ${session.care.battling || helpers.busy || session.pendingMedicine ? 'disabled' : ''}>Take back ${escape(pokemon.item)}</button>` : ''}
      <div class="summary-care-items">${(session.care.heldItems || []).map(item => `<button type="button" class="summary-care-item" data-care-hold="${escape(item.id)}" ${!item.canHold || helpers.busy || session.pendingMedicine ? 'disabled' : ''}><span>${PokeItemArt.html(item.id)}<strong>Give ${escape(item.name)}</strong><b>×${item.quantity}</b></span><small>${escape(item.description)}</small>${!item.canHold && !session.care.battling ? '<small class="care-reason">Already held or not compatible with this Pokémon.</small>' : ''}</button>`).join('') || '<p class="summary-care-note">No held items in your bag.</p>'}</div></div>
      <p class="summary-feedback" data-summary-message role="status" aria-live="polite" hidden></p></section>`;
    return `${hero}${pokemon.level && !session.readOnly ? `<button type="button" class="button secondary summary-care-open" data-summary-care ${helpers.offline || helpers.busy ? 'disabled' : ''}>${helpers.icon('potion')}Use item</button>` : ''}${pokemon.level ? `<dl class="summary-facts"><div><dt>Nature</dt><dd>${escape(nature.name)}<small>${natureEffect(nature)}</small></dd></div><div class="summary-ability"><dt>Ability</dt><dd>${escape(pokemon.ability?.name || '—')}<p>${escape(pokemon.ability?.description || '')}</p></dd></div></dl>
      <section class="summary-section" aria-labelledby="summary-stats-title"><h3 id="summary-stats-title">Stats <span>${Object.keys(statNames).every(stat => pokemon.ivs?.[stat] === 31) ? 'All IVs: 31 / 31' : 'Connect to upgrade IVs'}</span></h3><dl class="summary-stats">${Object.entries(statNames).map(([key, label]) => `<div class="${nature.plus === key ? 'stat-boosted' : nature.minus === key ? 'stat-reduced' : ''}"><dt>${label}${nature.plus === key ? ' ↑' : nature.minus === key ? ' ↓' : ''}</dt><dd>${pokemon.stats[key]}</dd></div>`).join('')}</dl></section>
      <section class="summary-section" aria-labelledby="summary-moves-title"><h3 id="summary-moves-title">Moves <span>${pokemon.moves.length} / 4</span></h3><div class="summary-moves">${pokemon.moves.map(move => `<article class="summary-move"><div class="summary-move-heading"><h4>${escape(move.name)}</h4></div>${movePills(move, helpers)}<div class="summary-move-description"><p>${escape(move.description)}</p></div></article>`).join('')}</div></section>` : '<p class="notice">Connect once to save this Pokémon’s stats and moves for offline viewing.</p>'}
      ${session.readOnly ? '' : `<p class="summary-feedback" data-summary-message role="status" aria-live="polite" hidden></p><div class="summary-transfer"><div class="summary-actions">${pokemon.level ? `<button type="button" class="button" data-summary-edit ${helpers.offline || helpers.busy ? 'disabled' : ''}>Edit Pokémon</button>` : ''}<button type="button" class="button secondary" data-transfer="${escape(pokemon.id)}" data-location="${rule.location}" ${rule.disabled ? 'disabled' : ''}>${rule.label}</button></div><p data-transfer-help>${helpers.offline ? 'Connect to edit or move Pokémon.' : rule.reason || 'Stats, moves and HP stay with your Pokémon.'}</p></div>`}`;
  }
  globalThis.PokemonSummary = { card, boxCard, details, moveRule, movePills, condition };
})();
