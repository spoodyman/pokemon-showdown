import { randomUUID } from 'node:crypto';
import engine from '../vendor/battle-engine.cjs';
import { PortalError } from './errors.mjs';
import { BattlePlayback, battlePokemonView, battleTeamView } from './battle-playback.mjs';
import { teamSet } from './missions.mjs';
import { battle as data } from './battle-data.mjs';
import { getTrainerPokedex } from './pokedex.mjs';
import { calculateStats } from './pokemon-details.mjs';

const { Battle } = engine;
const catalog = new Map(getTrainerPokedex().map(p => [p.id, p]));
const teams = {
  nurse: ['chansey'], 'rocket-grunt': ['rattata','zubat'], shopkeeper: ['meowth'],
  'gym-leader-1': ['geodude','onix'], 'gym-leader-2': ['budew','turtwig'],
  'gym-leader-3': ['machop','meditite'], 'gym-leader-4': ['buizel','wooper'],
  'gym-leader-5': ['gastly','misdreavus'], 'gym-leader-6': ['magnemite','bronzor'],
  'gym-leader-7': ['snover','sneasel'], 'gym-leader-8': ['shinx','pikachu'],
};
const uuid = value => typeof value === 'string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);
function validate(body, keys) {
  if (!body || Array.isArray(body) || Object.keys(body).some(key => ![...keys, 'expectedAccount'].includes(key))) throw new PortalError(400, 'request');
}
const swapLog = line => line.replace(/\bp([12])(?=[a-z]?:|\|)/g, (_, n) => n === '1' ? 'p2' : 'p1');
function perspective(playback, flipped) {
  if (!playback || !flipped) return playback;
  const swap = value => value === 'player' ? 'enemy' : value === 'enemy' ? 'player' : value;
  return { ...playback, initial: { player: playback.initial.enemy, enemy: playback.initial.player },
    teams: { player: playback.teams.enemy, enemy: playback.teams.player },
    events: playback.events.map(event => ({ ...event, side: swap(event.side), target: swap(event.target) })) };
}

export class Battles {
  constructor(db, collection, missions, npcs, artwork, music) {
    Object.assign(this, { db, collection, missions, npcs, artwork, music });
    db.exec(`CREATE TABLE IF NOT EXISTS casual_battles (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, opponent TEXT, kind TEXT NOT NULL, target TEXT NOT NULL,
      request TEXT NOT NULL, status TEXT NOT NULL, winner TEXT, revision INTEGER NOT NULL DEFAULT 0,
      state TEXT NOT NULL, cast TEXT NOT NULL, playback TEXT NOT NULL, outcomes TEXT,
      created INTEGER NOT NULL, deadline INTEGER NOT NULL, UNIQUE(owner,request)
    ); CREATE INDEX IF NOT EXISTS casual_battle_participants ON casual_battles(owner,opponent,status);
    CREATE TABLE IF NOT EXISTS battle_challenges (
      id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, status TEXT NOT NULL,
      created INTEGER NOT NULL, expires INTEGER NOT NULL, battle TEXT
    );`);
  }
  active(owner) { return this.db.prepare("SELECT * FROM casual_battles WHERE (owner=? OR opponent=?) AND status='active' ORDER BY created DESC LIMIT 1").get(owner, owner); }
  ready(owner) {
    this.collection.requireOwner(owner);
    this.collection.assertNotBattling(owner);
    const collection = this.collection.get(owner);
    if (!collection.starterChosen || !collection.party.length) throw new PortalError(409, 'mission-starter');
    return collection;
  }
  npcTeam(id, level) {
    if (id === 'rival') {
      const rival = this.missions.chapters.rivalStarter();
      if (!rival) throw new PortalError(409, 'mission-locked');
      return [rival];
    }
    if (!teams[id]) throw new PortalError(404, 'npc-missing');
    return teams[id].map((species, index) => {
      const entry = catalog.get(species), nature = data.natures.find(n => n.id === 'serious');
      const ivs = Object.fromEntries(['hp','atk','def','spa','spd','spe'].map(s => [s,31]));
      const evs = Object.fromEntries(Object.keys(ivs).map(s => [s,0]));
      const stats = calculateStats(entry.baseStats, level, nature, ivs, evs);
      return { id: `npc:${id}:${index}`, species, name: entry.name, level, gender: data.species[species].gender || 'M',
        nature, ability: entry.abilities[0], item: null, ivs, evs, hp: stats.hp, maxHp: stats.hp, status: '',
        moves: data.species[species].learnset.filter(m => m.level <= level).slice(-4).map(m => data.moves[m.id]) };
    });
  }
  trainer(owner) {
    const row = this.db.prepare('SELECT gamertag FROM accounts WHERE id=?').get(owner);
    return { name: row.gamertag, artwork: this.battleArtwork('bro',owner,this.artwork.metadata(owner)) };
  }
  battleArtwork(kind, id, artwork) {
    return Object.fromEntries(Object.entries(artwork).map(([slot, image]) => [slot, ['front','avatar'].includes(slot) ?
      { ...image, url:`/api/trainer-portal/battles/artwork/${kind}/${id}/${slot}${image.url.includes('?') ? image.url.slice(image.url.indexOf('?')) : ''}` } : image]));
  }
  expire() {
    const now = Date.now();
    this.db.prepare("UPDATE battle_challenges SET status='expired' WHERE status='pending' AND expires<=?").run(now);
    for (const row of this.db.prepare(`SELECT * FROM casual_battles WHERE kind='live' AND status='active' AND
      (deadline<=? OR EXISTS (SELECT 1 FROM accounts WHERE id IN (casual_battles.owner,casual_battles.opponent) AND active=0))`).all(now)) {
      this.collection.transaction(() => {
        const current = this.db.prepare("SELECT * FROM casual_battles WHERE id=? AND status='active'").get(row.id);
        if (!current) return;
        const battle = Battle.fromJSON(current.state), cast = JSON.parse(current.cast);
        const recorder = new BattlePlayback(battle, cast, current.revision);
        try {
          const disabled = this.db.prepare('SELECT 1 FROM accounts WHERE id IN (?,?) AND active=0').get(current.owner,current.opponent);
          const p1 = battle.p1.isChoiceDone(), p2 = battle.p2.isChoiceDone();
          if (!disabled && p1 !== p2) battle.win(p1 ? 'p1' : 'p2'); else battle.tie();
          this.commit(current, battle, recorder, 'timeout');
        } finally { recorder.restore(); battle.destroy(); }
      });
    }
  }
  overview(owner) { this.collection.requireOwner(owner); this.expire(); return this.viewOverview(owner); }
  viewOverview(owner, battleId) {
    const collection = this.collection.get(owner);
    const latest = battleId ? this.db.prepare('SELECT * FROM casual_battles WHERE id=? AND (owner=? OR opponent=?)').get(battleId, owner, owner) :
      this.active(owner) || this.db.prepare('SELECT * FROM casual_battles WHERE owner=? OR opponent=? ORDER BY created DESC,rowid DESC LIMIT 1').get(owner, owner);
    const bros = this.db.prepare('SELECT id,gamertag FROM accounts WHERE active=1 AND id!=? ORDER BY gamertag').all(owner).map(a => {
      const party = this.collection.snapshot(a.id);
      return { id: a.id, name: a.gamertag, artwork: this.battleArtwork('bro',a.id,this.artwork.metadata(a.id)), level: party.level, count: party.party.length,
        ready: party.starterChosen && party.party.length > 0, busy: !!this.active(a.id) || !!this.missions.active(a.id) };
    });
    const challenges = this.db.prepare("SELECT * FROM battle_challenges WHERE (sender=? OR recipient=?) AND status='pending' AND expires>? ORDER BY created DESC").all(owner, owner, Date.now()).map(c => ({
      id: c.id, incoming: c.recipient === owner, name: this.trainer(c.sender === owner ? c.recipient : c.sender).name, expires: c.expires,
    }));
    return { collection, bag: this.missions.bag(owner), level: collection.level, bros, challenges,
      missionActive: !!this.missions.active(owner),
      npcs: this.npcs.list().filter(npc => npc.id === 'rival' || teams[npc.id]).map(npc => ({ ...npc, artwork:this.battleArtwork('npc',npc.id,npc.artwork), ready: npc.id !== 'rival' || !!this.missions.chapters.rivalStarter(),
        count: npc.id === 'rival' ? 1 : teams[npc.id]?.length || 0 })),
      battle: latest ? this.viewBattle(latest, owner) : null };
  }
  start(owner, body) {
    validate(body, ['requestId','kind','opponent']);
    if (!uuid(body.requestId) || !['npc','bro-cpu','live'].includes(body.kind) || typeof body.opponent !== 'string') throw new PortalError(400, 'request');
    this.expire();
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      const old = this.db.prepare('SELECT * FROM casual_battles WHERE owner=? AND request=?').get(owner, body.requestId);
      if (old) {
        if (old.kind !== body.kind || old.target !== body.opponent) throw new PortalError(409, 'battle-request-conflict');
        return this.viewOverview(owner, old.id);
      }
      const challenge = this.db.prepare('SELECT * FROM battle_challenges WHERE id=?').get(body.requestId);
      if (challenge) {
        if (body.kind !== 'live' || challenge.sender !== owner || challenge.recipient !== body.opponent) throw new PortalError(409, 'battle-request-conflict');
        return this.viewOverview(owner, challenge.battle);
      }
      const collection = this.ready(owner);
      if (body.kind !== 'npc') {
        if (body.opponent === owner) throw new PortalError(400, 'battle-self');
        if (!this.db.prepare('SELECT 1 FROM accounts WHERE id=? AND active=1').get(body.opponent)) throw new PortalError(409,'battle-opponent-unready');
        const opponent = this.collection.get(body.opponent);
        if (!opponent.starterChosen || !opponent.party.length) throw new PortalError(409, 'battle-opponent-unready');
        if (body.kind === 'live') {
          this.ready(body.opponent);
          if (this.db.prepare("SELECT 1 FROM battle_challenges WHERE sender=? AND status='pending'").get(owner)) throw new PortalError(409, 'battle-challenge-pending');
          this.db.prepare("INSERT INTO battle_challenges VALUES (?,?,?,'pending',?,?,NULL)").run(body.requestId, owner, body.opponent, Date.now(), Date.now() + 300000);
        } else this.create(owner, null, body, collection.party, opponent.party, this.trainer(body.opponent), Math.max(collection.level, opponent.level));
      } else {
        const npc = this.npcs.get(body.opponent), party = this.npcTeam(npc.id, collection.level);
        this.create(owner, null, body, collection.party, party, { name: npc.name, artwork: this.battleArtwork('npc',npc.id,npc.artwork) }, Math.max(collection.level, ...party.map(p => p.level)));
      }
      return this.viewOverview(owner);
    });
  }
  challenge(owner, body) {
    validate(body, ['challengeId','action']);
    if (!uuid(body.challengeId) || !['accept','decline','cancel'].includes(body.action)) throw new PortalError(400, 'request');
    this.expire();
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      const row = this.db.prepare('SELECT * FROM battle_challenges WHERE id=?').get(body.challengeId);
      if (!row || (body.action === 'cancel' ? row.sender !== owner : row.recipient !== owner)) throw new PortalError(404, 'battle-challenge-missing');
      if (row.status !== 'pending') return this.viewOverview(owner, row.battle);
      if (body.action !== 'accept') this.db.prepare('UPDATE battle_challenges SET status=? WHERE id=?').run(body.action === 'cancel' ? 'cancelled' : 'declined', row.id);
      else {
        if (!this.db.prepare('SELECT 1 FROM accounts WHERE id=? AND active=1').get(row.sender)) throw new PortalError(409,'battle-opponent-unready');
        const p1 = this.ready(row.sender), p2 = this.ready(row.recipient);
        const id = this.create(row.sender, row.recipient, { requestId: row.id, kind: 'live', opponent: row.recipient }, p1.party, p2.party, this.trainer(row.recipient), Math.max(p1.level, p2.level));
        this.db.prepare("UPDATE battle_challenges SET status='accepted',battle=? WHERE id=?").run(id, row.id);
        this.db.prepare("UPDATE battle_challenges SET status='cancelled' WHERE status='pending' AND (sender IN (?,?) OR recipient IN (?,?))").run(row.sender,row.recipient,row.sender,row.recipient);
      }
      return this.viewOverview(owner);
    });
  }
  create(owner, opponent, body, party, enemy, trainer, level) {
    const set = p => ({ ...teamSet(p), level });
    const battle = new Battle({ formatid: 'pokebrosrival', p1: { name: 'You', team: party.map(set) }, p2: { name: 'Opponent', team: enemy.map(set) } });
    try {
      for (const side of battle.sides) for (const pokemon of side.pokemon) {
        for (const move of pokemon.moveSlots) move.pp = move.maxpp = battle.dex.moves.get(move.id).pp;
        pokemon.baseMoveSlots = pokemon.moveSlots.map(move => ({ ...move }));
      }
      battle.makeRequest('move');
      const id = randomUUID(), cast = { party, enemy, trainers: { player: this.trainer(owner), enemy: trainer }, level, music: this.music.random() };
      const playback = new BattlePlayback(battle, cast, -1, true).finish(log => this.messages(log, cast));
      this.db.prepare("INSERT INTO casual_battles (id,owner,opponent,kind,target,request,status,state,cast,playback,created,deadline) VALUES (?,?,?,?,?,?,'active',?,?,?,?,?)")
        .run(id, owner, opponent, body.kind, body.opponent, body.requestId, JSON.stringify(battle.toJSON()), JSON.stringify(cast), JSON.stringify(playback), Date.now(), Date.now() + 180000);
      return id;
    } finally { battle.destroy(); }
  }
  messages(log, cast, flipped = false) {
    return this.missions.messages(flipped ? log.map(swapLog) : log, { player: flipped ? 'Opponent' : 'You',
      enemy: flipped ? cast.trainers.player.name : cast.trainers.enemy.name, label: flipped ? cast.trainers.player.name : cast.trainers.enemy.name });
  }
  turn(owner, body) {
    validate(body, ['battleId','revision','type','index']);
    if (!uuid(body.battleId) || !Number.isSafeInteger(body.revision) || body.revision < 0 || !['move','switch','potion','forfeit'].includes(body.type) ||
      (['move','switch'].includes(body.type) && (!Number.isInteger(body.index) || body.index < 1 || body.index > 6))) throw new PortalError(400, 'request');
    this.expire();
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      const row = this.db.prepare('SELECT * FROM casual_battles WHERE id=? AND (owner=? OR opponent=?)').get(body.battleId, owner, owner);
      if (!row) throw new PortalError(404, 'battle-missing');
      if (row.status !== 'active' || row.revision !== body.revision) return this.viewOverview(owner, row.id);
      const battle = Battle.fromJSON(row.state), cast = JSON.parse(row.cast), side = owner === row.owner ? 'p1' : 'p2';
      const recorder = new BattlePlayback(battle, cast, row.revision);
      try {
        if (body.type === 'forfeit') battle.win(side === 'p1' ? 'p2' : 'p1');
        else {
          if (body.type === 'potion' && row.kind !== 'npc') throw new PortalError(409, 'battle-items-disabled');
          if (battle[side].isChoiceDone()) return this.viewOverview(owner, row.id);
          if (body.type === 'potion') {
            const pokemon = battle.p1.active[0];
            if (battle.p1.activeRequest?.forceSwitch || !pokemon.hp || pokemon.hp === pokemon.maxhp) throw new PortalError(409, 'potion-unavailable');
            if (!this.db.prepare("UPDATE trainer_items SET quantity=quantity-1 WHERE owner=? AND item='potion' AND quantity>0").run(owner).changes) throw new PortalError(409, 'item-empty');
            battle.heal(20, pokemon, pokemon, { id:'potion', name:'Potion', fullname:'item: Potion', effectType:'Item' });
            battle.p1.choice.actions.push({ choice:'pass' });
          } else if (!battle.choose(side, `${body.type} ${body.index}`)) throw new PortalError(400, 'battle-choice');
          if (row.kind !== 'live' && !battle.ended && !battle.p2.isChoiceDone()) {
            const request = battle.p2.activeRequest;
            if (request?.forceSwitch) battle.choose('p2', 'default');
            else if (request?.active) {
              const options = request.active[0].moves.map((m,i) => ({ ...m, index:i+1 })).filter(m => !m.disabled && m.pp !== 0);
              const attacks = options.filter(m => battle.dex.moves.get(m.id).category !== 'Status');
              const pool = attacks.length && battle.random(4) !== 0 ? attacks : options;
              battle.choose('p2', pool.length ? `move ${battle.sample(pool).index}` : 'default');
            }
          }
          if (!battle.ended && battle.p1.isChoiceDone() && battle.p2.isChoiceDone()) battle.commitChoices();
          // A knockout creates another request during resolution. Let the CPU
          // replace its fainted partner without waiting for a player move.
          for (let i=0; i<6 && row.kind !== 'live' && !battle.ended && battle.p2.activeRequest?.forceSwitch; i++) {
            if (!battle.choose('p2','default')) throw new PortalError(400,'battle-choice');
            if (!battle.ended && battle.p1.isChoiceDone() && battle.p2.isChoiceDone()) battle.commitChoices();
          }
          if (!battle.ended && battle.turn > 200) battle.tie();
        }
        // A live choice is durable but private; only resolved turns advance the revision.
        if (!battle.ended && battle.log.length === recorder.start) {
          recorder.restore();
          this.db.prepare('UPDATE casual_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()), row.id);
        } else this.commit(row, battle, recorder, body.type === 'forfeit' ? 'forfeit' : 'battle');
      } finally { recorder.restore(); battle.destroy(); }
      return this.viewOverview(owner, row.id);
    });
  }
  commit(row, battle, recorder, reason) {
    const cast = JSON.parse(row.cast), winner = !battle.ended ? null : battle.winner === 'You' ? 'p1' : battle.winner === 'Opponent' ? 'p2' : '';
    let outcomes = null;
    if (battle.ended) {
      outcomes = { reason };
      for (const [side, owner] of [['p1',row.owner], ['p2',row.opponent]]) if (owner) {
        if (winner) outcomes[side] = this.missions.inventory.changeCoins(owner, winner === side ? 1 : -1);
        else { const coins = this.missions.inventory.snapshot(owner).coins; outcomes[side] = { from:coins, to:coins, amount:0 }; }
      }
    }
    const playback = recorder.finish(log => this.messages(log, cast));
    // Store a second text stream so each participant gets their own names and perspective.
    playback.enemyText = recorder.finish(log => this.messages(log, cast, true)).events.map(e => e.text);
    this.db.prepare('UPDATE casual_battles SET status=?,winner=?,revision=revision+1,state=?,playback=?,outcomes=?,deadline=? WHERE id=?')
      .run(battle.ended ? 'complete' : 'active', winner, JSON.stringify(battle.toJSON()), JSON.stringify(playback), outcomes ? JSON.stringify(outcomes) : null, Date.now()+180000, row.id);
  }
  viewBattle(row, owner) {
    const flipped = row.opponent === owner, own = flipped ? 'p2' : 'p1';
    const battle = Battle.fromJSON(row.state), cast = JSON.parse(row.cast);
    try {
      const player = battle[own], enemy = battle[flipped ? 'p1' : 'p2'];
      const originals = flipped ? cast.enemy : cast.party, enemies = flipped ? cast.party : cast.enemy;
      const request = player.activeRequest, active = player.active[0], outcomes = row.outcomes ? JSON.parse(row.outcomes) : null;
      const status = row.status === 'active' ? 'active' : !row.winner ? 'draw' : row.winner === own ? 'won' : 'lost';
      const playback = perspective(JSON.parse(row.playback), flipped);
      if (flipped && playback.enemyText) playback.events.forEach((event,i) => { event.text = playback.enemyText[i]; });
      delete playback.enemyText;
      const trainers = flipped ? { player:cast.trainers.enemy, enemy:cast.trainers.player } : cast.trainers;
      return { id:row.id, requestId:row.request, revision:row.revision, status, kind:row.kind, casual:true, music:cast.music, musicUrl:this.music.url(cast.music), level:cast.level,
        turn:battle.turn, rivalName:trainers.enemy.name, trainers, playback,
        waiting:row.status === 'active' && player.isChoiceDone(), deadline:row.kind === 'live' ? row.deadline : null,
        rewards:status === 'won' ? { coins:outcomes[own], items:[] } : null,
        outcome:outcomes ? { coins:outcomes[own], reason:outcomes.reason, restored:true, wiped:status === 'lost' } : null,
        story:{ intro:'Een eerlijk gevecht, met onze teams op hetzelfde level. Laat zien wat je kunt!', defeat:'Goed gevochten! Dat was een mooie wedstrijd. Tot de volgende keer!' },
        teams:{ player:battleTeamView(player,originals), enemy:battleTeamView(enemy,enemies) },
        party:player.pokemon.map(p => ({ ...battlePokemonView(p, originals[player.team.indexOf(p.set)]), index:p.position+1 })),
        opponent:battlePokemonView(enemy.active[0],enemies[enemy.team.indexOf(enemy.active[0].set)]),
        forceSwitch:!!request?.forceSwitch, trapped:!!request?.active?.[0]?.trapped,
        moves:(request?.active?.[0]?.moves || []).map((m,i) => {
          const move = battle.dex.moves.get(m.id);
          return { id:m.id,index:i+1,name:m.move,pp:m.pp??null,maxPp:m.maxpp??null,disabled:!!m.disabled||m.pp===0,
            type:move.type,category:move.category,power:move.basePower,accuracy:move.accuracy===true?null:move.accuracy };
        }),
        itemsAllowed:row.kind==='npc', canPotion:row.kind==='npc' && !request?.forceSwitch && active.hp>0 && active.hp<active.maxhp && status==='active',
        log:this.messages(battle.log,cast,flipped).slice(-30) };
    } finally { battle.destroy(); }
  }
}
