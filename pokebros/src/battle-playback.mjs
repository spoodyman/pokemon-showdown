// Record the simulator's protocol, without changing its choices, RNG or mechanics.
// Health has a private/public pair after |split|; use the exact line once.
export function protocolLines(log, start = 0) {
  const lines = [];
  for (let i = start; i < log.length; i++) {
    if (log[i].startsWith('|split|')) {
      if (log[i + 1]) lines.push({ id: i + 1, line: log[i + 1] });
      i += 2;
    } else lines.push({ id: i, line: log[i] });
  }
  return lines;
}

export function battlePokemonView(pokemon, original) {
  return { id: original.id, species: pokemon.species.id, name: pokemon.species.name,
    level: pokemon.level, gender: pokemon.gender, hp: pokemon.hp, maxHp: pokemon.maxhp,
    status: pokemon.status, active: pokemon.isActive, summoned: pokemon.isActive || pokemon.previouslySwitchedIn > 0,
    fainted: pokemon.fainted, types: pokemon.getTypes() };
}

// The simulator swaps party positions on switch. Keep the display slots in the
// original team order, using saved identities even for duplicate species.
export function battleTeamView(team, originals) {
  return originals.map((original, slot) => {
    const pokemon = team.pokemon.find(member => member.set === team.team[slot]);
    return { ...battlePokemonView(pokemon, original), index: pokemon.position + 1 };
  });
}

export class BattlePlayback {
  constructor(battle, cast, fromRevision, opening = false) {
    Object.assign(this, { battle, cast, fromRevision });
    this.start = opening ? 0 : battle.log.length;
    this.initial = this.snapshot();
    this.teams = { player: battleTeamView(battle.p1, cast.party), enemy: battleTeamView(battle.p2, cast.enemy || [cast.rival]) };
    if (opening) for (const team of Object.values(this.teams)) {
      for (const pokemon of team) { pokemon.active = false; pokemon.summoned = false; }
    }
    this.frames = new Map();
    this.originals = new Map();
    // Capture identities as the engine emits events. This distinguishes even two
    // same-species teammates, and switches/forced switches within the same turn.
    for (const method of ['add', 'addMove', 'addSplit']) {
      const original = battle[method];
      this.originals.set(method, original);
      battle[method] = (...args) => {
        const start = battle.log.length, result = original.apply(battle, args);
        for (let i = start; i < battle.log.length; i++) if (!this.frames.has(i)) this.frames.set(i, this.snapshot());
        return result;
      };
    }
  }
  snapshot() {
    const { battle, cast } = this;
    return Object.fromEntries([['player', battle.p1, cast.party], ['enemy', battle.p2, cast.enemy || [cast.rival]]].map(([side, team, originals]) => {
      const pokemon = team.active[0];
      return [side, pokemon ? battlePokemonView(pokemon, originals[team.team.indexOf(pokemon.set)]) : null];
    }));
  }
  restore() {
    for (const [method, original] of this.originals) {
      if (Object.getPrototypeOf(this.battle)[method] === original) delete this.battle[method];
      else this.battle[method] = original;
    }
  }
  finish(message) {
    this.restore();
    const sideOf = ident => ident?.startsWith('p1') ? 'player' : ident?.startsWith('p2') ? 'enemy' : null;
    const events = [], effectiveness = new Map();
    let moveTarget = null;
    for (const { id, line } of protocolLines(this.battle.log, this.start)) {
      const [, type, who, value, target] = line.split('|'), side = sideOf(who);
      const text = message([line])[0];
      const frame = this.frames.get(id) || this.initial;
      const event = { id, kind: 'message', side, text };
      const item = /\|\[from\] item: ([^|]+)/.exec(line);
      if (item) event.item = item[1].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (type === 'move') {
        effectiveness.clear(); moveTarget = target;
        const move = this.battle.dex.moves.get(value);
        Object.assign(event, { kind: 'move', target: sideOf(target) || side, move: { id: move.id, type: move.type, category: move.category },
          miss: line.includes('|[miss]'), still: line.includes('|[still]') });
      } else if (type === '-supereffective' || type === '-resisted') {
        effectiveness.set(who, type === '-supereffective' ? 'super' : 'resisted');
      } else if (['switch', 'drag', '-damage', '-heal', '-sethp', '-status', '-curestatus', 'faint', '-formechange', 'detailschange', '-transform'].includes(type) && frame[side]) {
        const pokemon = { ...frame[side] };
        if (['switch', 'drag', '-damage', '-heal', '-sethp'].includes(type)) {
          const health = ['switch', 'drag'].includes(type) ? target : value;
          const [hp, maxHp] = health.split(' ')[0].split('/').map(Number);
          pokemon.hp = hp; if (maxHp) pokemon.maxHp = maxHp;
          pokemon.status = health.split(' ')[1] === 'fnt' ? '' : health.split(' ')[1] || '';
          pokemon.fainted = hp === 0;
        }
        if (type === '-status') pokemon.status = value;
        if (type === '-curestatus') pokemon.status = '';
        if (type === 'faint') { pokemon.hp = 0; pokemon.fainted = true; }
        Object.assign(event, { kind: ['switch','drag'].includes(type) ? 'switch' : type === '-damage' ? 'damage' :
          ['-heal','-sethp'].includes(type) ? 'heal' : type === 'faint' ? 'faint' : 'status', pokemon });
        if (type === '-damage') {
          // Use the engine's result, not a second client-side type calculation.
          // Residual damage/recoil must not inherit the previous attack's sound.
          event.effectiveness = !line.includes('|[from]') && who === moveTarget ? effectiveness.get(who) || 'normal' : null;
          effectiveness.delete(who);
        }
      } else if (['-boost','-unboost'].includes(type)) {
        Object.assign(event, { kind: type === '-boost' ? 'boost' : 'unboost', stat: value,
          stages: (type === '-boost' ? 1 : -1) * Number(target) });
      }
      else if (type === 'win') event.kind = 'win';
      if (text || event.kind !== 'message') events.push(event);
    }
    return { fromRevision: this.fromRevision, revision: this.fromRevision + 1, initial: this.initial, teams: this.teams, events };
  }
}
