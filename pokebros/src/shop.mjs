import { PortalError } from './errors.mjs';
import { ITEM_BY_ID } from './items.mjs';

export class Shop {
  constructor(db, inventory, npcs, chapters) {
    Object.assign(this, { db, inventory, npcs, chapters, collection: inventory.collection });
    db.exec(`CREATE TABLE IF NOT EXISTS shop_transactions (
      owner TEXT NOT NULL REFERENCES accounts(id), request TEXT NOT NULL,
      action TEXT NOT NULL, item TEXT NOT NULL, quantity INTEGER NOT NULL, receipt TEXT NOT NULL,
      PRIMARY KEY(owner,request)
    )`);
  }
  overview(owner) {
    this.collection.requireOwner(owner);
    if (!this.chapters.services().mart) return { unlocked: false };
    return { unlocked: true, bag: this.inventory.bag(owner), shopkeeper: this.npcs.get('shopkeeper'), battling: !!this.inventory.isBattling(owner) };
  }
  trade(owner, body) {
    if (!body || Array.isArray(body) || Object.keys(body).some(key => !['requestId','action','item','quantity','expectedAccount'].includes(key)) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.requestId || '') ||
      !['buy','sell'].includes(body.action) || !ITEM_BY_ID.has(body.item) ||
      !Number.isSafeInteger(body.quantity) || body.quantity < 1 || body.quantity > 999) throw new PortalError(400, 'shop-request');
    return this.collection.transaction(() => {
      this.collection.requireOwner(owner);
      if (!this.chapters.services().mart) throw new PortalError(409, 'shop-locked');
      const previous = this.db.prepare('SELECT * FROM shop_transactions WHERE owner=? AND request=?').get(owner, body.requestId);
      if (previous && (previous.action !== body.action || previous.item !== body.item || previous.quantity !== body.quantity)) throw new PortalError(409, 'shop-conflict');
      let receipt;
      if (previous) receipt = JSON.parse(previous.receipt);
      else {
        this.collection.assertNotBattling(owner);
        const bag = this.inventory.bag(owner), item = bag.items.find(item => item.id === body.item), buy = body.action === 'buy';
        if (buy) this.inventory.assertRoom(item, body.quantity);
        const total = body.quantity * (buy ? item.price : item.sellPrice);
        if (buy && bag.coins < total) throw new PortalError(409, 'shop-coins');
        if (!buy && item.quantity < body.quantity) throw new PortalError(409, 'shop-stock');
        const quantity = item.quantity + (buy ? body.quantity : -body.quantity), coins = bag.coins + (buy ? -total : total);
        if (!Number.isSafeInteger(quantity) || !Number.isSafeInteger(coins)) throw new PortalError(409, 'shop-capacity');
        this.db.prepare('UPDATE trainer_items SET quantity=? WHERE owner=? AND item=?').run(quantity, owner, item.id);
        this.db.prepare('UPDATE trainer_wallets SET coins=? WHERE owner=?').run(coins, owner);
        receipt = { action: body.action, item: item.id, name: item.name, quantity: body.quantity, total, coins };
        this.db.prepare('INSERT INTO shop_transactions VALUES (?,?,?,?,?,?)').run(owner, body.requestId, body.action, item.id, body.quantity, JSON.stringify(receipt));
      }
      return { ...this.overview(owner), receipt };
    });
  }
}
