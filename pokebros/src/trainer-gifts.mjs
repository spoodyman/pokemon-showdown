import { PortalError } from './errors.mjs';
import { getTrainerPokedex } from './pokedex.mjs';
import { STARTERS } from './collection.mjs';
import { ITEMS } from './missions.mjs';

const catalog = new Map(getTrainerPokedex().map(pokemon => [pokemon.id, pokemon]));
const choices = [...catalog.values()].map(({ id, name, num, gen, types }) => ({ id, name, num, gen, types }));

export class TrainerGifts {
  constructor(db, collection, missions) {
    Object.assign(this, { db, collection, missions });
    db.exec(`CREATE TABLE IF NOT EXISTS trainer_gifts (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, recipient TEXT NOT NULL,
      kind TEXT NOT NULL, choice TEXT NOT NULL, quantity INTEGER NOT NULL,
      receipt TEXT NOT NULL, created INTEGER NOT NULL
    )`);
  }
  authorize(actor, recipient) {
    if (this.collection.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
    const account = this.db.prepare('SELECT id,gamertag,active FROM accounts WHERE id=?').get(recipient);
    if (!account) throw new PortalError(404, 'gift-recipient');
    if (!account.active) throw new PortalError(409, 'gift-inactive');
    return { id: account.id, gamertag: account.gamertag };
  }
  overview(actor, recipient) {
    const account = this.authorize(actor, recipient);
    const collection = this.collection.get(recipient);
    return { account, bag: this.missions.bag(recipient), level: collection.level,
      starterChosen: collection.starterChosen, partyCount: collection.party.length, boxCount: collection.box.length,
      battling: !!this.missions.inventory.isBattling(recipient), pokemon: choices, starters: STARTERS };
  }
  give(actor, recipient, body) {
    if (!body || Object.keys(body).some(key => !['requestId', 'kind', 'choice', 'quantity', 'expectedAccount', 'version'].includes(key)) ||
      typeof body.requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId) ||
      !['item', 'pokemon', 'coins'].includes(body.kind) || !Number.isSafeInteger(body.quantity) || body.quantity < 1 || body.quantity > 999 ||
      (body.kind === 'item' ? !ITEMS.some(item => item.id === body.choice) : body.kind === 'coins' ? body.choice !== 'pokecoins' : body.quantity !== 1 || !catalog.has(body.choice))) {
      throw new PortalError(400, 'gift-request');
    }
    return this.collection.transaction(() => {
      this.authorize(actor, recipient);
      const existing = this.db.prepare('SELECT * FROM trainer_gifts WHERE id=?').get(body.requestId);
      if (existing && (existing.actor !== actor || existing.recipient !== recipient || existing.kind !== body.kind ||
        existing.choice !== body.choice || existing.quantity !== body.quantity)) throw new PortalError(409, 'gift-conflict');
      let receipt;
      if (existing) receipt = JSON.parse(existing.receipt);
      else {
        if (body.kind === 'item') {
          const item = this.missions.bag(recipient).items.find(item => item.id === body.choice);
          this.missions.inventory.assertRoom(item, body.quantity);
          if (!Number.isSafeInteger(item.quantity + body.quantity)) throw new PortalError(409, 'gift-bag-full');
          this.db.prepare('UPDATE trainer_items SET quantity=quantity+? WHERE owner=? AND item=?').run(body.quantity, recipient, body.choice);
          receipt = { kind: 'item', name: item.name, quantity: body.quantity };
        } else if (body.kind === 'coins') {
          const inventory = this.missions.inventory;
          if (!Number.isSafeInteger(inventory.coins(recipient) + body.quantity)) throw new PortalError(409, 'gift-wallet-full');
          receipt = { kind: 'coins', quantity: body.quantity, coins: inventory.changeCoins(recipient, body.quantity) };
        } else {
          const firstPartner = !this.db.prepare('SELECT 1 FROM starter_claims WHERE account=?').get(recipient);
          if (firstPartner && !STARTERS.includes(body.choice)) throw new PortalError(409, 'gift-starter');
          const source = `admin-gift:${body.requestId}`;
          const pokemon = this.collection.insert(recipient, body.choice, source, firstPartner);
          if (firstPartner) this.db.prepare('INSERT INTO starter_claims VALUES (?,?,?,?)').run(recipient, source, pokemon.id, Date.now());
          receipt = { kind: 'pokemon', name: pokemon.name, pokemonId: pokemon.id, level: pokemon.level,
            location: pokemon.location, starter: firstPartner };
        }
        this.db.prepare('INSERT INTO trainer_gifts VALUES (?,?,?,?,?,?,?,?)')
          .run(body.requestId, actor, recipient, body.kind, body.choice, body.quantity, JSON.stringify(receipt), Date.now());
      }
      return { created: !existing, receipt, ...this.overview(actor, recipient) };
    });
  }
}
