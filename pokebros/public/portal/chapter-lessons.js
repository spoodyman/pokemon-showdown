'use strict';
(() => {
  const labels = {
    Healthy: 'Gezond', Male: 'Mannelijk', Female: 'Vrouwelijk', Genderless: 'Geslachtloos',
    'No item': 'Geen voorwerp', 'Held item': 'Gedragen voorwerp', of: 'van',
    Grass: 'Gras', Poison: 'Gif', Normal: 'Normaal', Fire: 'Vuur', Water: 'Water',
    Physical: 'Fysiek', Special: 'Speciaal', Status: 'Status', Power: 'Kracht', Accuracy: 'Precisie',
    'Base Power Points for this move.': 'Het maximale aantal keren dat je deze aanval kunt gebruiken.',
    'Current / maximum Power Points.': 'Resterende / maximale aanvalspunten.',
    'Base power.': 'De basiskracht van deze aanval.', 'Accuracy percentage.': 'De kans dat de aanval raakt.',
    'No fixed base power. See the move description.': 'Geen vaste kracht. Bekijk het effect van de aanval.',
    'No accuracy percentage is listed for this move.': 'Voor deze aanval is geen precisiepercentage vermeld.',
  };
  const text = value => labels[value] || value;
  const topics = [
    ['party', 'Jouw eerste team', 'In je team zie je meteen level, geslacht, HP en status. Tik straks op een Pokémon voor meer details. Je team heeft één tot zes partners; de rest kan naar je Pokébox.'],
    ['nature', 'Een eigen karakter', 'Elke Pokémon heeft een karakter: een nature. Adamant verhoogt Aanval en verlaagt Speciale aanval. Via Pokémon bewerken kies je wat bij je team past. Alle IVs zijn altijd maximaal.'],
    ['ability', 'Een bijzondere eigenschap', 'Een ability werkt vanzelf in een gevecht. Pidgey kan bijvoorbeeld kiezen tussen Keen Eye en Tangled Feet. Wisselen kan alleen als die Pokémon meerdere abilities heeft.'],
    ['moves', 'Kies je aanvallen', 'Je Pokémon kent maximaal vier verschillende aanvallen. Fysiek, speciaal of status: elk heeft een doel. Let op kracht, precisie en PP. Je kunt een aanval pas leren vanaf het vereiste level.'],
    ['types', 'Ken je tegenstander', 'Elk type heeft sterke en zwakke kanten. Gras is sterk tegen Water, Water tegen Vuur en Vuur tegen Gras. Dat geeft dubbele schade. In de omgekeerde richting is de schade maar half zo groot.'],
    ['items', 'Goed voorbereid op pad', 'Een Potion herstelt HP; een Antidote geneest vergiftiging. Een gedragen voorwerp zoals Leftovers werkt automatisch in het gevecht. Je mag één exemplaar van elk gevechtsvoorwerp bezitten.'],
    ['pokeballs', 'Een wereld in een Pokébal', 'Poké Balls zijn er voor wilde Pokémon. Vangen komt later; nu krijg je partners via QR-codes. Je begint met tien Poké Balls en vijf Potions. Je kunt geen Pokémon van een andere trainer vangen.'],
  ];
  const services = {
    3: [
      ['center-welcome', 'Even op adem komen', 'Welkom in het Pokémon Center, bros! Jullie hebben allemaal jullie eerste gevecht met de rivaal gewonnen. Wat een mooie start! Nu verdienen jullie partners wat rust.'],
      ['center-party', 'Weer helemaal fit', 'Hier verzorg ik je hele team in één keer. Alle HP en aanvalspunten, de PP, komen terug. Statusproblemen verdwijnen en ook uitgeschakelde Pokémon worden weer wakker.'],
      ['center-cost', 'Eén muntje, het hele team', 'Een bezoek kost één Pokécoin in totaal. Of je nu één partner bij je hebt of een team van zes: de prijs blijft gelijk. Is iedereen al helemaal fit? Dan hoef je niets te betalen.'],
      ['center-box', 'Wie neem je mee?', 'Ik verzorg alleen de Pokémon in je actieve team, niet die in je Pokébox. Wil je een andere partner laten herstellen? Zet die dan eerst in je team. Tijdens een gevecht kun je hier niet terecht.'],
      ['center-ready', 'Je bent altijd welkom', 'Na dit hoofdstuk vind je het Pokémon Center op de pagina van je team. Zorg dat je online bent en één Pokécoin bij je hebt. Kom gerust terug wanneer je partners rust nodig hebben!'],
    ],
    4: [
      ['mart-welcome', 'Goed voorbereid op pad', 'Welkom in mijn Poké Mart! Met een goed gevulde tas ben je klaar voor de volgende uitdaging. Na dit hoofdstuk kun je mijn winkel openen vanuit je tas.'],
      ['mart-medicine', 'Een steuntje onderweg', 'Een Potion herstelt HP en een Antidote helpt tegen vergiftiging. Open een Pokémon in je team of Pokébox en kies Use item om een voorwerp te gebruiken. Handig voor onderweg!'],
      ['mart-balls', 'Voor toekomstige ontmoetingen', 'Ik verkoop Poké Balls, Great Balls en Ultra Balls. Bewaar ze voor wilde ontmoetingen: vangen komt later. Je kunt natuurlijk geen Pokémon van een andere trainer vangen!'],
      ['mart-held', 'Geef je partner iets mee', 'Sommige voorwerpen kan je Pokémon dragen. Leftovers herstelt bijvoorbeeld elke beurt een beetje HP. Van elk voorwerp dat voordeel geeft in gevechten mag je er maar één bezitten, samen in je tas, team en Pokébox.'],
      ['mart-evolve', 'Klaar voor de volgende stap', 'Evolutiestenen en speciale ruilvoorwerpen kun je via Use item gebruiken op geschikte Pokémon om ze te laten evolueren. Voor Poké Balls, medicijnen en voorwerpen die alleen voor evolutie dienen geldt die limiet van één niet.'],
      ['mart-sell', 'Ruimte in je tas', 'Heb je iets over? Dan koop ik het van je terug voor de helft van de koopprijs. Je kunt alleen verkopen wat in je tas zit. Laat een Pokémon een gedragen voorwerp dus eerst teruggeven.'],
      ['mart-ready', 'Tot in de winkel!', 'Kijk altijd naar je saldo en de prijs voordat je bevestigt. Kopen en verkopen kan alleen online en buiten een gevecht. Je bent er klaar voor, bro! De Poké Mart is vanaf nu bereikbaar vanuit je tas.'],
    ],
  };
  globalThis.ChapterLessons = {
    scenes(professor) { return topics.map(([topic, title, line]) => ({ kind: 'lesson', topic, title, character: professor, text: line, duration: 10000 })); },
    serviceScenes(chapter, character) { return services[chapter].map(([topic, title, line]) => ({ kind: 'lesson', topic, title, character, text: line, duration: 10000 })); },
    html(topic, manager) {
      const { escape, icon } = manager, data = manager.data.lessons, pokemon = data.pokemon;
      const helpers = { escape, icon, text, readOnly: true, partyArt: mon => manager.pokemonArt(mon) };
      const badge = type => `<span class="type-badge type-${type.toLowerCase()}">${escape(text(type))}</span>`;
      const item = id => data.items.find(item => item.id === id);
      const itemCard = (id, description, count = '') => `<article class="summary-care-item story-item-example"><span>${PokeItemArt.html(id)}<strong>${escape(item(id).name)}</strong>${count ? `<b>${count}</b>` : ''}</span><small>${description}</small></article>`;
      let content;
      if (topic === 'party') content = `${PokemonSummary.card(pokemon, 0, helpers)}<div class="story-team-slots" aria-label="Een team van maximaal zes Pokémon">${Array.from({ length: 6 }, (_, i) => `<span class="${i === 0 ? 'occupied' : ''}">${i + 1}</span>`).join('')}</div><p class="story-demo-note">1–6 in je team · Meer ruimte in je Pokébox</p>`;
      if (topic === 'nature') content = `<section class="summary-edit-fields summary-edit-section summary-nature-section"><label class="summary-edit-heading" for="story-nature">Karakter (nature)</label><select id="story-nature" disabled><option>${escape(pokemon.nature.name)} · Aanval ↑ · Speciale aanval ↓</option></select></section><dl class="summary-stats story-nature-stats"><div class="stat-boosted"><dt>Aanval ↑</dt><dd>${pokemon.stats.atk}</dd></div><div class="stat-reduced"><dt>Speciale aanval ↓</dt><dd>${pokemon.stats.spa}</dd></div></dl><p class="story-demo-note">Bulbasaur · Level ${pokemon.level} · Alle IVs: 31 / 31</p>`;
      if (topic === 'ability') content = `<p class="story-demo-note">Pidgey · Twee mogelijke abilities</p><div class="summary-ability-choices">${data.abilities.map((ability, i) => `<label class="summary-choice-card"><input type="radio" name="story-ability" ${i ? '' : 'checked'} disabled><span class="summary-choice-content"><strong>${escape(ability.name)}</strong><span class="summary-choice-description">${ability.name === 'Keen Eye' ? 'Tegenstanders kunnen je precisie niet verlagen.' : 'Wanneer je verward bent, raken aanvallen je minder vaak.'}</span></span></label>`).join('')}</div>`;
      if (topic === 'moves') {
        const move = pokemon.moves.find(move => move.id === 'tackle');
        content = `<div class="summary-move-slots story-demo-move-slots">${Array.from({ length: 4 }, (_, i) => `<span class="summary-move-slot" ${i === 0 ? 'aria-current="true"' : ''}><span>Aanval ${i + 1}</span><strong>${escape(pokemon.moves[i]?.name || 'Leeg')}</strong></span>`).join('')}</div><article class="summary-move"><div class="summary-move-heading"><h4>${escape(move.name)}</h4><span class="pokedex-move-level">Level ${move.level}</span></div>${PokemonSummary.movePills(move, helpers)}</article><div class="story-move-categories">${[['physical', 'impact', 'Fysiek'], ['special', 'orb', 'Speciaal'], ['status', 'modifiers', 'Status']].map(([kind, symbol, label]) => `<span class="move-pill move-pill-${kind}">${icon(symbol)}${label}</span>`).join('')}</div><p class="story-demo-note">Volgende aanval: ${escape(data.nextMove.name)} · Vanaf level ${data.nextMove.level}</p>`;
      }
      if (topic === 'types') content = `<div class="story-type-matchups">${[['Grass', 'Water'], ['Water', 'Fire'], ['Fire', 'Grass']].map(([from, to]) => `<div>${badge(from)}<span class="story-type-arrow" aria-label="Dubbele schade">→ <strong>2×</strong></span>${badge(to)}</div>`).join('')}</div><div class="story-type-example"><span>Bulbasaur heeft twee types</span><div class="pokemon-types">${pokemon.types.map(badge).join('')}</div></div><p class="story-demo-note">Omgekeerde richting: ½× schade</p>`;
      if (topic === 'items') content = `<div class="summary-care-items">${itemCard('potion', `Herstelt maximaal ${item('potion').heal} HP.`, `×${item('potion').initial}`)}${itemCard('antidote', 'Geneest vergiftiging.')}${itemCard('leftovers', 'Herstelt elke beurt een beetje HP.', 'Max. 1')}</div>`;
      if (topic === 'pokeballs') content = `<div class="story-ball-examples">${['pokeball', 'greatball', 'ultraball'].map(id => `<article>${PokeItemArt.html(id)}<strong>${escape(item(id).name)}</strong>${id === 'pokeball' ? `<span>Je begint met ${item(id).initial}</span>` : '<span>In de winkel</span>'}</article>`).join('')}</div><div class="story-qr-example">${icon('scan')}<div><strong>Scan een QR-code</strong><span>Ontvang nu je eerste partner.<br>Wilde Pokémon vangen komt later.</span></div></div>`;
      if (topic.startsWith('center-')) content = `${PokemonSummary.card(pokemon, 0, helpers)}<div class="story-team-slots" aria-label="Het hele team herstelt">${Array.from({ length: 6 }, (_, i) => `<span class="occupied">${i + 1}</span>`).join('')}</div><div class="story-center-cost">${icon('coin')}<strong>1 Pokécoin</strong><span>Je hele team · Per bezoek</span></div><p class="story-demo-note">Volledige HP & PP · Geen statusproblemen<br>Alleen je team · Niet je Pokébox</p>`;
      if (['mart-welcome', 'mart-medicine', 'mart-sell', 'mart-ready'].includes(topic)) content = `<div class="summary-care-items">${itemCard('potion', `Herstelt maximaal ${item('potion').heal} HP.`)}${itemCard('antidote', 'Geneest vergiftiging.')}</div><div class="story-center-cost">${icon('bag')}<strong>Tas → Poké Mart</strong><span>Kopen & verkopen · Online</span></div><p class="story-demo-note">Verkoopprijs: de helft van de koopprijs</p>`;
      if (topic === 'mart-balls') content = `<div class="story-ball-examples">${['pokeball', 'greatball', 'ultraball'].map(id => `<article>${PokeItemArt.html(id)}<strong>${escape(item(id).name)}</strong></article>`).join('')}</div><p class="story-demo-note">Wilde Pokémon vangen komt later</p>`;
      if (['mart-held', 'mart-evolve'].includes(topic)) content = `<div class="summary-care-items">${itemCard('leftovers', 'Herstelt elke beurt een beetje HP.', 'Max. 1')}</div><div class="story-center-cost">${PokeItemArt.html('thunderstone')}<strong>Evolutievoorwerpen</strong><span>Use item · Op een geschikte Pokémon</span></div><p class="story-demo-note">Gevechtsvoorwerp: één in totaal<br>Voorwerpen voor alleen evolutie: geen limiet</p>`;
      const title = [...topics, ...Object.values(services).flat()].find(entry => entry[0] === topic)[1];
      return `<section class="story-lesson-panel" aria-label="${escape(title)}"><header><span class="chapter-kicker">Zo werkt Pokébros · Voorbeeld</span><h3>${escape(title)}</h3></header><div class="story-lesson-content">${content}</div></section>`;
    },
  };
})();
