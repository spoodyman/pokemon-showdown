import { PortalError } from './errors.mjs';

const needsCare = pokemon => pokemon.hp < pokemon.maxHp || !!pokemon.status || pokemon.moves.some(move => move.pp < move.maxPp);
export class PokemonCenter {
  constructor(db, inventory, chapters, npcs) {
    Object.assign(this, { db, inventory, chapters, npcs, collection: inventory.collection });
    db.exec(`CREATE TABLE IF NOT EXISTS center_visits (
      owner TEXT NOT NULL REFERENCES accounts(id), request TEXT NOT NULL, receipt TEXT NOT NULL,
      PRIMARY KEY(owner,request)
    )`);
  }
  overview(owner) {
    this.collection.requireOwner(owner);
    if (!this.chapters.services().center) return { unlocked: false, cost: 1 };
    const { party } = this.collection.get(owner), coins = this.inventory.coins(owner), battling = !!this.inventory.isBattling(owner);
    const reason = battling ? 'Finish or leave your battle first.' : !party.length ? 'Choose your first partner first.' :
      !party.some(needsCare) ? 'Your whole party is already fully rested.' : coins < 1 ? 'You need 1 Pokécoin for a Center visit.' : '';
    return { unlocked: true, cost: 1, nurse: this.npcs.get('nurse'), party, coins, battling, canHeal: !reason, reason };
  }
  heal(owner, body) {
    if (!body || Array.isArray(body) || Object.keys(body).some(key => !['requestId','expectedAccount'].includes(key)) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId || '')) throw new PortalError(400, 'request');
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      if (!this.chapters.services().center) throw new PortalError(409, 'center-locked');
      const previous = this.db.prepare('SELECT receipt FROM center_visits WHERE owner=? AND request=?').get(owner, body.requestId);
      let receipt;
      if (previous) receipt = JSON.parse(previous.receipt);
      else {
        this.collection.assertNotBattling(owner);
        const { party } = this.collection.get(owner);
        if (!party.length) throw new PortalError(409, 'center-empty');
        if (!party.some(needsCare)) throw new PortalError(409, 'center-healthy');
        if (this.inventory.coins(owner) < 1) throw new PortalError(409, 'center-coins');
        for (const pokemon of party) this.db.prepare("UPDATE pokemon_details SET hp=?,status='',moves=? WHERE pokemon=?")
          .run(pokemon.maxHp, JSON.stringify(pokemon.moves.map(move => ({ id: move.id, pp: move.maxPp }))), pokemon.id);
        receipt = { pokemon: party.map(pokemon => pokemon.id), cost: 1, coins: this.inventory.changeCoins(owner, -1) };
        this.db.prepare('INSERT INTO center_visits VALUES (?,?,?)').run(owner, body.requestId, JSON.stringify(receipt));
      }
      return { ...this.overview(owner), receipt, collection: this.collection.get(owner), bag: this.inventory.bag(owner) };
    });
  }
}
