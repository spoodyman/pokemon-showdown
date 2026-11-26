import { randomUUID } from 'node:crypto';
import engine from '../vendor/battle-engine.cjs';
import { PortalError } from './errors.mjs';
import { BattlePlayback, battlePokemonView, battleTeamView, protocolLines } from './battle-playback.mjs';
import { Inventory } from './inventory.mjs';
import { itemId } from './items.mjs';
export { ITEMS } from './inventory.mjs';

const { Battle, Dex } = engine;
Dex.includeFormats();
const MISSION = 'rival-1';
function validate(body, allowed) {
  if (!body || Array.isArray(body) || Object.keys(body).some(key => ![...allowed, 'expectedAccount'].includes(key))) throw new PortalError(400, 'request');
}
export function teamSet(pokemon) {
  return { name: pokemon.name, species: pokemon.species, level: pokemon.level, gender: pokemon.gender === 'N' ? '' : pokemon.gender,
    nature: pokemon.nature.name, ability: pokemon.ability.name, item: itemId(pokemon.item),
    moves: pokemon.moves.map(move => move.id), ivs: pokemon.ivs, evs: pokemon.evs };
}
function missionStory(mission, cast) {
  if (mission === MISSION) return {
    intro: `Dit is pas het begin van mijn avontuur! Samen met ${cast.rival.name} word ik de kampioen van de Pokémon League. Maar eerst wil ik zien wat jij en je Pokémon kunnen. Klaar voor ons eerste gevecht?`,
    defeat: 'Wauw, jullie zijn nu al een sterk team! Deze overwinning is voor jou. Maar ik geef mijn droom niet op: de volgende keer ben ik nog sterker. Op naar de Pokémon League!',
  };
  return { intro: 'Laat zien wat jij en je Pokémon kunnen!', defeat: 'Goed gevochten! Jullie hebben deze overwinning verdiend.' };
}

export class Missions {
  constructor(db, collection, chapters, npcs) {
    Object.assign(this, { db, collection, chapters, npcs });
    db.exec(`CREATE TABLE IF NOT EXISTS trainer_items (
      owner TEXT NOT NULL REFERENCES accounts(id), item TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>=0), PRIMARY KEY(owner,item)
    );
    CREATE TABLE IF NOT EXISTS mission_completions (
      owner TEXT NOT NULL REFERENCES accounts(id), mission TEXT NOT NULL, completed INTEGER NOT NULL,
      battle TEXT NOT NULL UNIQUE, level INTEGER NOT NULL, PRIMARY KEY(owner,mission)
    );
    CREATE TABLE IF NOT EXISTS mission_battles (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), mission TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','won','lost')), revision INTEGER NOT NULL,
      state TEXT NOT NULL, cast TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_mission_battle ON mission_battles(owner) WHERE status='active';`);
    if (!db.prepare('PRAGMA table_info(mission_battles)').all().some(column => column.name === 'playback')) {
      db.exec('ALTER TABLE mission_battles ADD COLUMN playback TEXT');
    }
    collection.assertNotBattling = owner => {
      if (this.active(owner)) throw new PortalError(409, 'battle-active');
    };
    this.inventory = new Inventory(db, collection, owner => this.active(owner));
  }
  active(owner) { return this.db.prepare("SELECT * FROM mission_battles WHERE owner=? AND status='active'").get(owner); }
  bag(owner) {
    return this.inventory.bag(owner);
  }
  overview(owner) {
    this.collection.requireOwner(owner);
    const completion = this.db.prepare('SELECT completed,level FROM mission_completions WHERE owner=? AND mission=?').get(owner, MISSION);
    const rival = this.npcs.get('rival'), partner = this.chapters.rivalStarter();
    const latest = this.db.prepare('SELECT * FROM mission_battles WHERE owner=? AND mission=? ORDER BY created DESC,rowid DESC LIMIT 1').get(owner, MISSION);
    const collection = this.collection.get(owner);
    return { level: collection.level, mission: { id: MISSION, title: 'Your first rival',
      status: completion ? 'completed' : !partner ? 'locked' : latest?.status === 'active' ? 'active' : 'available',
      rival: { name: rival.name, artwork: rival.artwork }, partner, completion: completion || null,
      canStart: !!partner && collection.starterChosen && collection.party.some(pokemon => pokemon.hp > 0) && !completion,
      needsHealing: collection.starterChosen && collection.party.every(pokemon => !pokemon.hp), needsStarter: !collection.starterChosen },
      battle: latest ? this.viewBattle(latest) : null, bag: this.bag(owner), collection };
  }
  start(owner, body) {
    validate(body, []);
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      if (this.db.prepare('SELECT 1 FROM mission_completions WHERE owner=? AND mission=?').get(owner, MISSION)) throw new PortalError(409, 'mission-completed');
      if (this.active(owner)) return this.overview(owner);
      this.collection.assertNotBattling(owner);
      const rival = this.chapters.rivalStarter();
      if (!rival) throw new PortalError(409, 'mission-locked');
      const collection = this.collection.get(owner);
      if (!collection.starterChosen || !collection.party.length) throw new PortalError(409, 'mission-starter');
      if (!collection.party.some(pokemon => pokemon.hp > 0)) throw new PortalError(409, 'battle-unhealthy');
      this.bag(owner);
      // Lead with the first healthy partner. Stable saved IDs remain paired with engine sets.
      const party = [...collection.party.filter(pokemon => pokemon.hp > 0), ...collection.party.filter(pokemon => !pokemon.hp)];
      const battle = new Battle({ formatid: 'pokebrosrival', p1: { name: 'You', team: party.map(teamSet) } });
      for (const [index, pokemon] of battle.p1.pokemon.entries()) {
        const saved = party[index];
        pokemon.hp = saved.hp; pokemon.fainted = saved.hp === 0;
        if (saved.hp && saved.status) {
          pokemon.status = saved.status;
          pokemon.statusState = battle.initEffectState({ id: saved.status, target: pokemon });
          battle.singleEvent('Start', battle.dex.conditions.get(saved.status), pokemon.statusState, pokemon);
        }
      }
      battle.setPlayer('p2', { name: 'Rival', team: [teamSet(rival)] });
      // Showdown's start action resets this count to the team size.
      battle.p1.pokemonLeft = party.filter(pokemon => pokemon.hp > 0).length;
      // PP refills for each encounter; persistent HP/status are restored before send-out.
      for (const side of battle.sides) for (const pokemon of side.pokemon) {
        for (const move of pokemon.moveSlots) move.pp = move.maxpp = battle.dex.moves.get(move.id).pp;
        pokemon.baseMoveSlots = pokemon.moveSlots.map(move => ({ ...move }));
      }
      battle.makeRequest('move');
      const id = randomUUID(), cast = { party, rival, name: this.npcs.get('rival').name, music: this.music?.track('mission:rival-1') || 'dpp-rival' };
      const playback = new BattlePlayback(battle, cast, -1, true).finish(log => this.messages(log));
      this.db.prepare("INSERT INTO mission_battles (id,owner,mission,status,revision,state,cast,created,playback) VALUES (?,?,?,'active',0,?,?,?,?)")
        .run(id, owner, MISSION, JSON.stringify(battle.toJSON()), JSON.stringify(cast), Date.now(), JSON.stringify(playback));
      battle.destroy();
      return this.overview(owner);
    });
  }
  turn(owner, body) {
    validate(body, ['battleId', 'revision', 'type', 'index']);
    if (typeof body.battleId !== 'string' || !Number.isSafeInteger(body.revision) || body.revision < 0 ||
      !['move', 'switch', 'potion', 'forfeit'].includes(body.type) ||
      (['move','switch'].includes(body.type) && (!Number.isInteger(body.index) || body.index < 1 || body.index > 6))) throw new PortalError(400, 'request');
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      const row = this.db.prepare('SELECT * FROM mission_battles WHERE id=? AND owner=?').get(body.battleId, owner);
      if (!row) throw new PortalError(404, 'battle-missing');
      // Retried or concurrent commands return the committed state, never a second turn/reward.
      if (row.status !== 'active' || row.revision !== body.revision) return this.overview(owner);
      const battle = Battle.fromJSON(row.state);
      const cast = JSON.parse(row.cast);
      const recording = new BattlePlayback(battle, cast, row.revision);
      try {
        if (body.type === 'forfeit') battle.win('p2');
        else {
          if (body.type === 'potion') {
            const pokemon = battle.p1.active[0];
            if (battle.p1.activeRequest?.forceSwitch || !pokemon.hp || pokemon.hp === pokemon.maxhp) throw new PortalError(409, 'potion-unavailable');
            const spent = this.db.prepare("UPDATE trainer_items SET quantity=quantity-1 WHERE owner=? AND item='potion' AND quantity>0").run(owner);
            if (!spent.changes) throw new PortalError(409, 'item-empty');
            battle.heal(20, pokemon, pokemon, { id: 'potion', name: 'Potion', fullname: 'item: Potion', effectType: 'Item' });
            battle.p1.choice.actions.push({ choice: 'pass' });
          } else if (!battle.choose('p1', `${body.type} ${body.index}`)) throw new PortalError(400, 'battle-choice');
          if (!battle.ended && !battle.p2.isChoiceDone()) {
            const request = battle.p2.activeRequest;
            if (request?.forceSwitch) battle.choose('p2', 'default');
            else if (request?.active) {
              const options = request.active[0].moves.map((move, index) => ({ ...move, index: index + 1 })).filter(move => !move.disabled && move.pp !== 0);
              const attacks = options.filter(move => battle.dex.moves.get(move.id).category !== 'Status');
              const pool = attacks.length && battle.random(4) !== 0 ? attacks : options;
              battle.choose('p2', pool.length ? `move ${battle.sample(pool).index}` : 'default');
            }
          }
          // A forced player switch can resolve with the opponent waiting.
          if (!battle.ended && battle.p1.isChoiceDone() && battle.p2.isChoiceDone()) battle.commitChoices();
          if (!battle.ended && battle.turn > 200) battle.win('p2');
        }
        const status = battle.ended ? battle.winner === 'You' ? 'won' : 'lost' : 'active';
        let outcome = null;
        if (battle.ended) {
          const heldItems = [];
          for (const pokemon of battle.p1.pokemon) {
            const saved = cast.party[battle.p1.team.indexOf(pokemon.set)];
            this.db.prepare('UPDATE pokemon_details SET hp=?, status=? WHERE pokemon=? AND pokemon IN (SELECT id FROM owned_pokemon WHERE owner=?)')
              .run(Math.min(saved.maxHp, pokemon.hp), pokemon.hp > 0 ? pokemon.status : '', saved.id, owner);
            heldItems.push({ id: saved.id, before: saved.item, item: pokemon.item });
          }
          for (const name of this.inventory.saveBattleHeldItems(owner, heldItems)) {
            battle.add('message', `You already own ${name}. The extra copy was not kept (limit: 1 per trainer).`);
          }
          const wiped = battle.p1.pokemon.every(pokemon => pokemon.hp === 0);
          outcome = { wiped };
          if (wiped) {
            outcome.coins = this.inventory.changeCoins(owner, -1);
            for (const pokemon of this.collection.get(owner).party) {
              this.db.prepare("UPDATE pokemon_details SET hp=?,status='' WHERE pokemon=?").run(pokemon.maxHp, pokemon.id);
            }
          }
        }
        let rewards = null;
        if (status === 'won') {
          const from = this.collection.get(owner).level;
          const level = this.collection.levelUp(owner);
          this.db.prepare('INSERT INTO mission_completions VALUES (?,?,?,?,?)').run(owner, MISSION, Date.now(), row.id, level);
          this.chapters.progress();
          rewards = { level: { from, to: level }, coins: this.inventory.changeCoins(owner, 5), items: [] };
        }
        const playback = recording.finish(log => this.messages(log));
        // A durable receipt for presentation; viewing/acknowledging it never grants rewards.
        if (rewards) playback.rewards = rewards;
        if (outcome) playback.outcome = outcome;
        this.db.prepare('UPDATE mission_battles SET status=?, revision=revision+1, state=?, playback=? WHERE id=?')
          .run(status, JSON.stringify(battle.toJSON()), JSON.stringify(playback), row.id);
      } finally { recording.restore(); battle.destroy(); }
      return this.overview(owner);
    });
  }
  viewBattle(row) {
    const battle = Battle.fromJSON(row.state), cast = JSON.parse(row.cast);
    try {
      const request = battle.p1.activeRequest, active = battle.p1.active[0];
      const pokemonView = battlePokemonView;
      const playback = row.playback ? JSON.parse(row.playback) : null;
      const completion = row.status === 'won' && this.db.prepare('SELECT level FROM mission_completions WHERE battle=? AND owner=?').get(row.id, row.owner);
      const rewards = completion ? playback?.rewards || { level: { from: cast.party[0].level, to: completion.level }, items: [] } : null;
      return { id: row.id, revision: row.revision, status: row.status, turn: battle.turn, rivalName: cast.name,
        music: cast.music || 'dpp-rival', musicUrl: this.music?.url(cast.music || 'dpp-rival'),
        story: missionStory(row.mission, cast), rewards, outcome: playback?.outcome || null,
        trainers: { player: { name: this.db.prepare('SELECT gamertag FROM accounts WHERE id=?').get(row.owner).gamertag, artwork: this.chapters.artwork.metadata(row.owner) },
          enemy: { name: cast.name, artwork: this.npcs.get('rival').artwork } },
        playback,
        teams: { player: battleTeamView(battle.p1, cast.party), enemy: battleTeamView(battle.p2, [cast.rival]) },
        party: battle.p1.pokemon.map(pokemon => ({ ...pokemonView(pokemon, cast.party[battle.p1.team.indexOf(pokemon.set)]), index: pokemon.position + 1 })),
        opponent: pokemonView(battle.p2.active[0], cast.rival),
        forceSwitch: !!request?.forceSwitch, trapped: !!request?.active?.[0]?.trapped,
        moves: (request?.active?.[0]?.moves || []).map((move, index) => {
          const data = battle.dex.moves.get(move.id);
          return { id: move.id, index: index + 1, name: move.move, pp: move.pp ?? null, maxPp: move.maxpp ?? null,
            disabled: !!move.disabled || move.pp === 0, type: data.type, category: data.category, power: data.basePower, accuracy: data.accuracy === true ? null : data.accuracy };
        }),
        canPotion: !request?.forceSwitch && active.hp > 0 && active.hp < active.maxhp && row.status === 'active',
        log: this.messages(battle.log).slice(-30) };
    } finally { battle.destroy(); }
  }
  messages(log, names = { player: 'You', enemy: 'Rival', label: 'the rival' }) {
    const result = [], name = text => (text || '').replace(/^p[12][a-z]?: /, ''), stat = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', accuracy: 'accuracy', evasion: 'evasion' };
    const status = { par: 'paralyzed', brn: 'burned', psn: 'poisoned', tox: 'badly poisoned', slp: 'asleep', frz: 'frozen' };
    for (const { line } of protocolLines(log)) {
      const [, type, who, value, amount] = line.split('|');
      let message;
      switch (type) {
      case 'message': message = who; break;
      case 'switch': case 'drag': message = `${who?.startsWith('p2') ? `${names.enemy} sent out` : 'Go,'} ${name(who)}!`; break;
      case 'move': message = `${name(who)} used ${value}!`; break;
      case '-damage': message = `${name(who)} has ${value.split(' ')[0]} HP remaining.`; break;
      case '-heal': message = `${name(who)} recovered HP.`; break;
      case '-status': message = `${name(who)} is ${status[value] || value}.`; break;
      case '-curestatus': message = `${name(who)} recovered from ${status[value] || value}.`; break;
      case '-boost': case '-unboost': {
        const up = type === '-boost', stages = Number(amount);
        const change = stages === 0 ? `cannot go any ${up ? 'higher' : 'lower'}` : up ?
          stages >= 3 ? 'rose drastically' : stages === 2 ? 'rose sharply' : 'rose' :
          stages >= 3 ? 'fell severely' : stages === 2 ? 'fell harshly' : 'fell';
        message = `${name(who)}'s ${stat[value] || value} ${change}!`; break;
      }
      case 'faint': message = `${name(who)} fainted!`; break;
      case '-miss': message = `${name(who)} missed!`; break;
      case '-crit': message = 'A critical hit!'; break;
      case '-supereffective': message = 'It is super effective!'; break;
      case '-resisted': message = 'It is not very effective.'; break;
      case '-immune': message = `${name(who)} is immune!`; break;
      case '-fail': message = 'But it failed!'; break;
      case 'cant': message = `${name(who)} could not move${status[value] ? ` (${status[value]})` : ''}.`; break;
      case '-start': message = `${name(who)}: ${value}.`; break;
      case '-end': message = `${value} ended for ${name(who)}.`; break;
      case '-ability': message = `${name(who)}: ${value}!`; break;
      case 'win': message = who === names.player ? `You defeated ${names.label}!` : `${names.label === 'the rival' ? 'The rival' : names.enemy} won.`; break;
      case 'tie': message = 'The battle ended in a draw.'; break;
      }
      if (message) result.push(message);
    }
    return result;
  }
}
