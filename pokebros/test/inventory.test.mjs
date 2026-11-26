import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';
import { ITEMS, medicineEffect } from '../src/inventory.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-inventory-')), filename = join(directory, 'accounts.db');
  let p = new TrainerPortal(filename);
  t.after(() => { p.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  for (const [id, role] of [['admin','admin'],['bro','trainer'],['other','trainer']]) p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'fixture',role,Date.now());
  const starter = p.pokemonCollection.claim('bro', p.pokemonCollection.createCodes('admin', { species: 'bulbasaur', mode: 'single' })[0].code).pokemon;
  const rival = p.pokemonCollection.insert('npc:rival', 'charmander', 'chapter:2', true);
  p.db.prepare("INSERT INTO npc_partners VALUES ('rival',?)").run(rival.id);
  p.db.prepare('UPDATE pokemon_details SET nature=\'serious\',moves=? WHERE pokemon=?').run(JSON.stringify([{ id:'scratch',pp:35 },{ id:'growl',pp:40 }]),starter.id);
  p.db.prepare('UPDATE pokemon_details SET moves=? WHERE pokemon=?').run(JSON.stringify([{ id:'scratch',pp:35 }]),rival.id);
  return { get p() { return p; }, starter, reopen() { p.close(); p = new TrainerPortal(filename); void p.db; } };
}
const turn = (state, type, index = 1) => ({ battleId: state.battle.id, revision: state.battle.revision, type, ...(['move','switch'].includes(type) ? {index} : {}) });
const use = item => ({ item, requestId: randomUUID(), expectedAccount:'bro' });
const stock = (p, item, quantity = 3) => { p.missions.bag('bro'); p.db.prepare('UPDATE trainer_items SET quantity=? WHERE owner=\'bro\' AND item=?').run(quantity,item); };
function alter(p, id, edit) {
  const battle = engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(id).state);
  edit(battle); battle.makeRequest('move');
  p.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(battle.toJSON()),id); battle.destroy();
}

test('starting supplies and ten coins are allocated once; reset restores them and keeps roster/NPC configuration', t => {
  const f = fixture(t), bag = f.p.missions.bag('bro');
  assert.equal(bag.coins,10);
  assert.deepEqual(bag.items.filter(item => item.quantity).map(item => [item.id,item.quantity]),[['potion',5],['pokeball',10]]);
  f.p.missions.inventory.changeCoins('bro',-1); stock(f.p,'potion',2);
  f.p.db.prepare('UPDATE pokemon_details SET hp=1 WHERE pokemon=?').run(f.starter.id);
  f.p.missions.inventory.use('bro',f.starter.id,use('potion'));
  assert.equal(f.p.db.prepare('SELECT COUNT(*) AS n FROM item_uses').get().n,1);
  f.reopen(); assert.equal(f.p.missions.bag('bro').coins,9); assert.equal(f.p.missions.bag('bro').items[0].quantity,1);
  f.p.npcs.rename('rival',{name:'Blue'});
  f.p.adventureReset.reset('admin',{confirmation:'RESET',version:0});
  assert.equal(f.p.missions.bag('bro').coins,10); assert.equal(f.p.missions.bag('bro').items[0].quantity,5);
  assert.equal(f.p.db.prepare('SELECT COUNT(*) AS n FROM item_uses').get().n,0);
  assert.equal(f.p.npcs.get('rival').name,'Blue'); assert.ok(f.p.db.prepare('SELECT 1 FROM accounts WHERE id=\'bro\'').get());
});

test('HP and status survive leaving a battle, restart and the next encounter; fainted leads are skipped', t => {
  const f = fixture(t), p = f.p;
  const second = p.pokemonCollection.receive('bro','squirtle','backup').pokemon;
  p.db.prepare('UPDATE pokemon_details SET hp=0 WHERE pokemon=?').run(f.starter.id);
  p.db.prepare("UPDATE pokemon_details SET hp=12,status='brn' WHERE pokemon=?").run(second.id);
  const first = p.missions.start('bro',{});
  assert.equal(first.battle.party.find(mon => mon.active).id,second.id);
  assert.equal(first.battle.playback.initial.player.hp,12); assert.equal(first.battle.playback.initial.player.status,'brn');
  const left = p.missions.turn('bro',turn(first,'forfeit'));
  assert.equal(left.collection.party.find(mon => mon.id === second.id).hp,12);
  assert.equal(left.collection.party.find(mon => mon.id === second.id).status,'brn');
  assert.equal(left.collection.party.find(mon => mon.id === f.starter.id).hp,0);
  assert.equal(left.bag.coins,10); assert.equal(left.battle.outcome.wiped,false);
  f.reopen(); const again = f.p.missions.start('bro',{});
  assert.equal(again.battle.party.find(mon => mon.active).hp,12);
  assert.equal(again.battle.party.find(mon => mon.active).status,'brn');
});

test('a victory preserves damage and status before level growth, and grants five coins exactly once', t => {
  const f = fixture(t), p = f.p;
  p.db.prepare("UPDATE pokemon_details SET hp=12,status='brn' WHERE pokemon=?").run(f.starter.id);
  let state = p.missions.start('bro',{});
  alter(p,state.battle.id,battle => { battle.p2.active[0].hp=1; battle.p1.active[0].boosts.spe=6; });
  const command = turn(state,'move'); state = p.missions.turn('bro',command);
  assert.equal(state.battle.status,'won'); assert.equal(state.bag.coins,15);
  const saved = state.collection.party[0], final = state.battle.party[0];
  assert.equal(saved.hp,final.hp + saved.maxHp - final.maxHp);
  assert.ok(saved.hp < saved.maxHp); assert.equal(saved.status,'brn'); assert.equal(saved.level,6);
  assert.deepEqual(state.battle.rewards.coins,{from:10,to:15,amount:5});
  assert.equal(p.missions.turn('bro',command).bag.coins,15);
  f.reopen(); assert.equal(f.p.missions.bag('bro').coins,15); assert.equal(f.p.pokemonCollection.get('bro').party[0].hp,saved.hp);
});

test('a real wipe heals and cures only the party, charges one coin once, and never creates a negative balance', t => {
  const f = fixture(t), p = f.p;
  for(let i=0;i<6;i++) p.pokemonCollection.receive('bro','pidgey',`bird:${i}`);
  const box = p.pokemonCollection.get('bro').box[0];
  p.db.prepare("UPDATE pokemon_details SET hp=2,status='psn' WHERE pokemon=?").run(box.id);
  p.db.prepare("UPDATE pokemon_details SET hp=0 WHERE pokemon IN (SELECT id FROM owned_pokemon WHERE owner='bro' AND location='party')").run();
  p.db.prepare("UPDATE pokemon_details SET hp=1,status='par' WHERE pokemon=?").run(f.starter.id);
  let state=p.missions.start('bro',{}), command=turn(state,'move',2);
  state=p.missions.turn('bro',command);
  assert.equal(state.battle.status,'lost'); assert.equal(state.battle.outcome.wiped,true); assert.equal(state.bag.coins,9);
  assert.ok(state.collection.party.every(mon => mon.hp===mon.maxHp && !mon.status));
  assert.equal(state.collection.box[0].hp,2); assert.equal(state.collection.box[0].status,'psn');
  assert.equal(p.missions.turn('bro',command).bag.coins,9);
  f.reopen(); assert.equal(f.p.missions.bag('bro').coins,9);
  f.p.db.prepare("UPDATE trainer_wallets SET coins=0 WHERE owner='bro'").run();
  state=f.p.missions.start('bro',{});
  alter(f.p,state.battle.id,battle => { for(const mon of battle.p1.pokemon) {mon.hp=0;mon.fainted=true;} battle.p1.pokemonLeft=0; });
  state=f.p.missions.turn('bro',turn(state,'forfeit'));
  assert.equal(state.bag.coins,0); assert.equal(state.battle.outcome.coins.amount,0);
});

test('sleep and toxic status initialize engine counters and remain usable after serialization', t => {
  const f=fixture(t), p=f.p;
  for(const status of ['slp','tox']) {
    p.db.prepare('UPDATE pokemon_details SET status=?,hp=20 WHERE pokemon=?').run(status,f.starter.id);
    const state=p.missions.start('bro',{});
    const battle=engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
    assert.equal(battle.p1.active[0].status,status);
    assert.ok(Number.isFinite(battle.p1.active[0].statusState[status==='slp'?'time':'stage'])); battle.destroy();
    const next=p.missions.turn('bro',turn(state,'move',2));
    assert.ok(next.battle.playback.events.some(event => event.kind==='damage'));
    if(next.battle.status==='active') p.missions.turn('bro',turn(next,'forfeit'));
  }
});

test('medicine effects cure only matching conditions, cap healing, and require revives for fainted partners', () => {
  const effect=(id,hp=10,status='')=>medicineEffect(ITEMS.find(item=>item.id===id),{hp,maxHp:21,status});
  assert.deepEqual(effect('potion'),{hp:21,status:''}); assert.equal(effect('potion',0),null);
  for(const [id,status] of [['antidote','tox'],['antidote','psn'],['paralyzeheal','par'],['awakening','slp'],['burnheal','brn'],['iceheal','frz']]) {
    assert.deepEqual(effect(id,10,status),{hp:10,status:''}); assert.equal(effect(id,10,''),null);
  }
  assert.equal(effect('antidote',10,'par'),null); assert.equal(effect('fullheal',0,'brn'),null);
  assert.deepEqual(effect('fullrestore',21,'psn'),{hp:21,status:''}); assert.equal(effect('fullrestore',21),null);
  assert.deepEqual(effect('revive',0),{hp:10,status:''}); assert.deepEqual(effect('maxrevive',0),{hp:21,status:''});
  assert.equal(effect('revive',1),null);
});

test('item use is owner-only, atomic, blocked during battle, and safely retryable after restart or transfer', t => {
  const f=fixture(t), p=f.p, id=f.starter.id;
  p.pokemonCollection.receive('bro','squirtle','second');
  p.db.prepare('UPDATE pokemon_details SET hp=1 WHERE pokemon=?').run(id);
  p.db.exec("CREATE TRIGGER fail_item_receipt BEFORE INSERT ON item_uses BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  assert.throws(()=>p.missions.inventory.use('bro',id,use('potion')), /fixture failure/);
  assert.equal(p.missions.bag('bro').items[0].quantity,5);
  assert.equal(p.pokemonCollection.get('bro').party.find(mon=>mon.id===id).hp,1);
  p.db.exec('DROP TRIGGER fail_item_receipt');
  const body=use('potion'); let result=p.missions.inventory.use('bro',id,body);
  assert.equal(result.pokemon.hp,21); assert.equal(result.bag.items[0].quantity,4);
  assert.throws(()=>p.missions.inventory.use('other',id,use('potion')),{code:'pokemon-missing'});
  assert.throws(()=>p.missions.inventory.use('bro',id,use('potion')),{code:'item-no-effect'});
  assert.equal(p.missions.bag('bro').items[0].quantity,4);
  assert.throws(()=>p.missions.inventory.use('bro',id,{...body,item:'antidote'}),{code:'item-conflict'});
  p.pokemonCollection.move('bro',id,'box'); f.reopen();
  result=f.p.missions.inventory.use('bro',id,body);
  assert.equal(result.pokemon.location,'box'); assert.equal(result.bag.items[0].quantity,4);
  f.p.trainerGifts.give('admin','bro',{requestId:randomUUID(),kind:'item',choice:'antidote',quantity:1});
  f.p.db.prepare("UPDATE pokemon_details SET hp=8,status='tox' WHERE pokemon=?").run(id);
  result=f.p.missions.inventory.use('bro',id,use('antidote'));
  assert.equal(result.pokemon.status,''); assert.equal(result.pokemon.hp,8);
  f.p.missions.start('bro',{});
  assert.throws(()=>f.p.missions.inventory.use('bro',id,use('potion')),{code:'battle-active'});
  assert.equal(f.p.missions.bag('bro').items[0].quantity,4);
});

test('item API rejects forged ownership, cross-origin writes and old-adventure retries', async t => {
  const directory=mkdtempSync(join(tmpdir(),'pokebros-care-api-')), app=createApp({database:join(directory,'accounts.db')});
  t.after(async()=>{await new Promise(resolve=>app.server.close(resolve));assert.equal(dirname(directory),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});});
  await app.accounts.provisionAdmin('Admin','test-password-123');
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const request=async(route,cookie='',body,headers={})=>{
    const response=await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`,{method:body?'POST':'GET',headers:{cookie,'Content-Type':'application/json','X-Portal-Request':'1',...headers},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const admin=(await request('login','',{gamertag:'Admin',password:'test-password-123'})).cookie;
  const code=(await request('accounts',admin,{gamertag:'Bro'})).body.accessCode;
  const cookie=(await request('login','',{gamertag:'Bro',password:code})).cookie;
  const c=app.accounts.pokemonCollection, pokemon=c.claim('bro',c.createCodes('admin',{species:'bulbasaur',mode:'single'})[0].code).pokemon;
  const route=`collection/${pokemon.id}/items`, body=use('potion');
  app.accounts.db.prepare('UPDATE pokemon_details SET hp=1 WHERE pokemon=?').run(pokemon.id);
  assert.equal((await request(route)).status,403); assert.equal((await request(route,cookie)).status,200);
  assert.equal((await request(route,cookie,{...body,expectedAccount:'admin'})).status,403);
  assert.equal((await request(route,cookie,body,{Origin:'https://invalid.example'})).status,403);
  const results=await Promise.all([request(route,cookie,body),request(route,cookie,body)]);
  assert.ok(results.every(result=>result.status===200&&result.body.bag.items[0].quantity===4));
  app.accounts.adventureReset.reset('admin',{confirmation:'RESET',version:0});
  assert.equal((await request(route,cookie,body,{'X-Pokebros-Adventure-Version':'0'})).status,409);
  assert.equal(app.accounts.missions.bag('bro').coins,10);
});
