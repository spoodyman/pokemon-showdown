import { PortalError } from './errors.mjs';

import { ITEMS, ITEM_BY_ID, itemId, isMedicine } from './items.mjs';
import { EVOLUTION_ITEMS } from './evolutions.mjs';
export { ITEMS } from './items.mjs';

export function medicineEffect(item, pokemon) {
  let hp = pokemon.hp, status = pokemon.status;
  if (item.revive) {
    if (hp !== 0) return null;
    hp = Math.max(1, Math.floor(pokemon.maxHp * item.revive)); status = '';
  } else {
    if (!hp) return null;
    if (item.heal) hp = Math.min(pokemon.maxHp, hp + (item.heal === 'full' ? pokemon.maxHp : item.heal));
    if (item.cures?.includes(status)) status = '';
  }
  return hp === pokemon.hp && status === pokemon.status ? null : { hp, status };
}

export class Inventory {
  constructor(db, collection, isBattling) {
    Object.assign(this, { db, collection, isBattling });
    db.exec(`CREATE TABLE IF NOT EXISTS trainer_wallets (
      owner TEXT PRIMARY KEY REFERENCES accounts(id), coins INTEGER NOT NULL CHECK(coins>=0)
    );
    CREATE TABLE IF NOT EXISTS item_uses (
      owner TEXT NOT NULL REFERENCES accounts(id), request TEXT NOT NULL, pokemon TEXT NOT NULL,
      item TEXT NOT NULL, receipt TEXT NOT NULL, PRIMARY KEY(owner,request)
    )`);
  }
  coins(owner) {
    this.collection.requireOwner(owner);
    this.db.prepare('INSERT OR IGNORE INTO trainer_wallets VALUES (?,10)').run(owner);
    return this.db.prepare('SELECT coins FROM trainer_wallets WHERE owner=?').get(owner).coins;
  }
  changeCoins(owner, amount) {
    const from = this.coins(owner), to = Math.max(0, from + amount);
    this.db.prepare('UPDATE trainer_wallets SET coins=? WHERE owner=?').run(to, owner);
    return { from, to, amount: to - from };
  }
  bag(owner) {
    this.collection.requireOwner(owner);
    const insert = this.db.prepare('INSERT OR IGNORE INTO trainer_items VALUES (?,?,?)');
    const stock = new Map(this.db.prepare('SELECT item,quantity FROM trainer_items WHERE owner=?').all(owner).map(row => [row.item, row.quantity]));
    for (const item of ITEMS) if (!stock.has(item.id)) { insert.run(owner, item.id, item.initial || 0); stock.set(item.id, item.initial || 0); }
    this.coins(owner);
    return this.snapshot(owner);
  }
  // Internal read-only projection, including starting supplies not yet initialized.
  snapshot(owner) {
    const stock = new Map(this.db.prepare('SELECT item,quantity FROM trainer_items WHERE owner=?').all(owner).map(row => [row.item, row.quantity]));
    for (const item of ITEMS) if (!stock.has(item.id)) stock.set(item.id, item.initial || 0);
    const held = this.heldCounts(owner);
    return { ...(this.collection.services ? { services: this.collection.services() } : {}),
      coins: this.db.prepare('SELECT coins FROM trainer_wallets WHERE owner=?').get(owner)?.coins ?? 10,
      items: ITEMS.map(({ initial, ...item }) => ({ ...item,
      quantity: stock.get(item.id), heldQuantity: held.get(item.id) || 0,
      ownedQuantity: stock.get(item.id) + (held.get(item.id) || 0) })) };
  }
  heldCounts(owner, exclude = new Set()) {
    const counts = new Map();
    for (const row of this.db.prepare(`SELECT d.pokemon,d.held_item FROM pokemon_details d
      JOIN owned_pokemon p ON p.id=d.pokemon WHERE p.owner=? AND d.held_item IS NOT NULL`).all(owner)) {
      if (exclude.has(row.pokemon)) continue;
      const id = itemId(row.held_item);
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
  }
  assertRoom(item, quantity) {
    if (item.maxOwned !== null && item.ownedQuantity + quantity > item.maxOwned) throw new PortalError(409, 'item-limit');
  }
  saveBattleHeldItems(owner, updates) {
    // Resolve the entire team at once: Trick can move a unique item between
    // partners, so the old holders must not be counted during settlement.
    const held = this.heldCounts(owner, new Set(updates.map(entry => entry.id)));
    for (const row of this.db.prepare('SELECT item,quantity FROM trainer_items WHERE owner=?').all(owner)) {
      held.set(row.item, (held.get(row.item) || 0) + row.quantity);
    }
    const discarded = [];
    const retained = entry => !!entry.item && itemId(entry.before) === itemId(entry.item);
    for (const entry of [...updates].sort((a, b) => Number(retained(b)) - Number(retained(a)))) {
      let id = itemId(entry.item), item = ITEM_BY_ID.get(id);
      if (item?.maxOwned && (held.get(id) || 0) >= item.maxOwned) {
        discarded.push(item.name); id = '';
      }
      if (id) held.set(id, (held.get(id) || 0) + 1);
      this.db.prepare(`UPDATE pokemon_details SET held_item=? WHERE pokemon=?
        AND pokemon IN (SELECT id FROM owned_pokemon WHERE owner=?)`).run(id || null, entry.id, owner);
    }
    return discarded;
  }
  pokemon(owner, id) {
    this.collection.requireOwner(owner);
    const row = this.db.prepare('SELECT * FROM owned_pokemon WHERE id=? AND owner=?').get(id, owner);
    if (!row) throw new PortalError(404, 'pokemon-missing');
    return this.collection.view(row);
  }
  care(owner, id) {
    const pokemon = this.pokemon(owner, id), bag = this.bag(owner), battling = !!this.isBattling(owner);
    return { pokemon, bag, battling,
      evolutionMusic: this.music?.evolution(),
      evolutions: bag.items.filter(item => EVOLUTION_ITEMS.has(item.id) && (item.quantity > 0 || itemId(pokemon.item) === item.id)).map(item => {
        const option = this.collection.evolutions.options(pokemon, { kind: 'item', item: item.id })[0];
        return { ...item, fromHeld: !item.quantity && itemId(pokemon.item) === item.id, target: option?.name,
          canUse: !!option?.eligible && !battling,
          reason: battling ? 'Finish or leave your battle before evolving.' : option?.reason || (!option ? 'This item cannot evolve this Pokémon.' : ''),
        };
      }),
      heldItems: bag.items.filter(item => item.holdable && item.quantity > 0).map(item => ({ ...item,
        canHold: !battling && this.canHold(item, pokemon) && itemId(pokemon.item) !== item.id })),
      items: bag.items.filter(item => isMedicine(item) && item.quantity > 0).map(item => {
      const effect = medicineEffect(item, pokemon);
      return { ...item, canUse: !!effect && !battling, reason: battling ? 'Finish or leave your battle before using items here.' :
        effect ? '' : item.revive ? 'Only for fainted Pokémon.' : !pokemon.hp ? 'Use a Revive on this Pokémon first.' : 'This Pokémon does not need this item.' };
    }) };
  }
  canHold(item, pokemon) {
    // Gen 4's Griseous Orb cannot be given to another species.
    return item.id !== 'griseousorb' || pokemon.species?.startsWith('giratina') || pokemon.name?.startsWith('Giratina');
  }
  hold(owner, pokemonId, body) {
    if (!body || Array.isArray(body) || Object.keys(body).some(key => !['requestId','item','expectedAccount','action'].includes(key)) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId || '') ||
      body.action !== 'hold' || !(body.item === '' || ITEM_BY_ID.get(body.item)?.holdable)) throw new PortalError(400, 'item-request');
    return this.collection.transaction(() => {
      const pokemon = this.pokemon(owner, pokemonId), key = `hold:${body.item}`;
      const previous = this.db.prepare('SELECT * FROM item_uses WHERE owner=? AND request=?').get(owner, body.requestId);
      if (previous && (previous.pokemon !== pokemonId || previous.item !== key)) throw new PortalError(409, 'item-conflict');
      let receipt;
      if (previous) receipt = JSON.parse(previous.receipt);
      else {
        this.collection.assertNotBattling(owner);
        const bag = this.bag(owner), old = ITEM_BY_ID.get(itemId(pokemon.item));
        const next = body.item && bag.items.find(item => item.id === body.item);
        if (old?.id === body.item || !next && !old) throw new PortalError(409, 'item-no-effect');
        if (pokemon.item && !old) throw new PortalError(409, 'item-request');
        if (next && !next.quantity) throw new PortalError(409, 'item-empty');
        if (next && !this.canHold(next, pokemon)) throw new PortalError(409, 'item-holder');
        if (old) {
          const current = bag.items.find(item => item.id === old.id).quantity;
          if (!Number.isSafeInteger(current + 1)) throw new PortalError(409, 'gift-bag-full');
          this.db.prepare('UPDATE trainer_items SET quantity=quantity+1 WHERE owner=? AND item=?').run(owner, old.id);
        }
        if (next) this.db.prepare('UPDATE trainer_items SET quantity=quantity-1 WHERE owner=? AND item=?').run(owner, next.id);
        this.db.prepare('UPDATE pokemon_details SET held_item=? WHERE pokemon=?').run(next ? next.id : null, pokemonId);
        receipt = { action: 'hold', item: next?.id || '', name: next?.name || '', returned: old?.name || '', pokemonId, pokemonName: pokemon.name };
        this.db.prepare('INSERT INTO item_uses VALUES (?,?,?,?,?)').run(owner, body.requestId, pokemonId, key, JSON.stringify(receipt));
      }
      return { receipt, collection: this.collection.get(owner), ...this.care(owner, pokemonId) };
    });
  }
  use(owner, pokemonId, body) {
    if (body?.action === 'hold') return this.hold(owner, pokemonId, body);
    if (!body || Array.isArray(body) || Object.keys(body).some(key => !['requestId','item','expectedAccount'].includes(key)) ||
      typeof body.requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId) ||
      !ITEMS.some(item => item.id === body.item && (isMedicine(item) || EVOLUTION_ITEMS.has(item.id)))) throw new PortalError(400, 'item-request');
    return this.collection.transaction(() => {
      const pokemon = this.pokemon(owner, pokemonId);
      const previous = this.db.prepare('SELECT * FROM item_uses WHERE owner=? AND request=?').get(owner, body.requestId);
      if (previous && (previous.pokemon !== pokemonId || previous.item !== body.item)) throw new PortalError(409, 'item-conflict');
      let receipt;
      if (previous) receipt = JSON.parse(previous.receipt);
      else {
        this.collection.assertNotBattling(owner);
        const item = this.bag(owner).items.find(item => item.id === body.item);
        const evolving = EVOLUTION_ITEMS.has(item.id);
        const fromHeld = evolving && !item.quantity && itemId(pokemon.item) === item.id;
        if (!item.quantity && !fromHeld) throw new PortalError(409, 'item-empty');
        if (evolving) {
          const evolution = this.collection.evolutions.evolve(owner, pokemonId, { kind: 'item', item: item.id });
          if (fromHeld) this.db.prepare('UPDATE pokemon_details SET held_item=NULL WHERE pokemon=?').run(pokemonId);
          else this.db.prepare('UPDATE trainer_items SET quantity=quantity-1 WHERE owner=? AND item=?').run(owner, item.id);
          evolution.to = this.pokemon(owner, pokemonId);
          receipt = { action: 'evolve', item: item.id, name: item.name, pokemonId, pokemonName: pokemon.name, fromHeld, evolution };
        } else {
          const effect = medicineEffect(item, pokemon);
          if (!effect) throw new PortalError(409, 'item-no-effect');
          this.db.prepare('UPDATE trainer_items SET quantity=quantity-1 WHERE owner=? AND item=?').run(owner, item.id);
          this.db.prepare('UPDATE pokemon_details SET hp=?,status=? WHERE pokemon=?').run(effect.hp, effect.status, pokemonId);
          receipt = { item: item.id, name: item.name, pokemonId, pokemonName: pokemon.name, healed: effect.hp - pokemon.hp,
            cured: !!pokemon.status && !effect.status, revived: pokemon.hp === 0, ...effect };
        }
        this.db.prepare('INSERT INTO item_uses VALUES (?,?,?,?,?)').run(owner, body.requestId, pokemonId, item.id, JSON.stringify(receipt));
      }
      return { receipt, collection: this.collection.get(owner), ...this.care(owner, pokemonId) };
    });
  }
}
