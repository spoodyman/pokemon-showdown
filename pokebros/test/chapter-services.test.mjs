import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-center-')), filename = join(directory, 'accounts.db');
  let p = new TrainerPortal(filename);
  t.after(() => { p.close(); assert.equal(dirname(directory), resolve(tmpdir())); rmSync(directory, { recursive: true, force: true }); });
  const account = (id, role = 'trainer', active = 1) => p.db.prepare('INSERT INTO accounts (id,gamertag,password,role,active,created) VALUES (?,?,?,?,?,?)').run(id,id,'fixture',role,active,Date.now());
  account('admin','admin'); account('bro'); account('retired','trainer',0);
  const starter = p.pokemonCollection.claim('bro', p.pokemonCollection.createCodes('admin', { species:'bulbasaur', mode:'single' })[0].code).pokemon;
  const win = owner => p.db.prepare('INSERT INTO mission_completions VALUES (?,?,?,?,?)').run(owner,'rival-1',Date.now(),randomUUID(),6);
  return { get p() { return p; }, filename, account, starter, win,
    complete(chapter) { return p.chapters.complete('admin', { chapter }); },
    unlock() { for (const chapter of [0,1,2]) p.chapters.complete('admin', { chapter }); win('admin'); win('bro'); p.chapters.complete('admin', { chapter:3 }); },
    reopen() { p.close(); p = new TrainerPortal(filename); void p.db; },
  };
}
const visit = () => ({ requestId: randomUUID(), expectedAccount:'bro' });
function damage(p, id, hp = 1, status = 'psn') {
  const mon = p.pokemonCollection.get('bro');
  const moves = [...mon.party,...mon.box].find(p => p.id === id).moves.map(move => ({id:move.id,pp:0}));
  p.db.prepare('UPDATE pokemon_details SET hp=?,status=?,moves=? WHERE pokemon=?').run(hp,status,JSON.stringify(moves),id);
}

test('Chapter 3 requires Chapter 2 and all active bros, including admins, to win the first rival mission', t => {
  const f = fixture(t), p = f.p;
  assert.deepEqual(p.chapters.services(), {center:false,mart:false});
  for (const chapter of [0,1,2]) f.complete(chapter);
  assert.equal(p.chapters.progress()[3].unlocked, false);
  assert.deepEqual(p.chapters.rivalChallenge(), {total:2,won:0,remaining:['admin','bro']});
  assert.throws(() => f.complete(3), {code:'chapter-locked'});
  assert.throws(() => f.complete(4), {code:'chapter-locked'});
  f.win('bro');
  assert.equal(p.chapters.progress()[3].unlocked, false, 'Admin is part of the active cast');
  f.win('admin');
  assert.equal(p.chapters.progress()[3].unlocked, true, 'Disabled bros do not block progression');
  assert.deepEqual(p.chapters.services(), {center:false,mart:false}, 'Unlocking the chapter alone does not unlock healing');
  f.account('latecomer');
  assert.equal(p.chapters.progress()[3].unlocked, true, 'Earned milestones never relock');
  assert.throws(() => p.chapters.complete('bro',{chapter:3}), {code:'forbidden'});
  f.complete(3);
  assert.equal(p.chapters.progress()[4].unlocked, true);
  assert.deepEqual(p.chapters.services(), {center:true,mart:false});
  assert.deepEqual(p.shop.overview('admin'), {unlocked:false}, 'Admins cannot bypass the shop unlock');
  f.complete(4); f.reopen();
  assert.deepEqual(f.p.chapters.services(), {center:true,mart:true});
  assert.equal(f.p.shop.overview('bro').unlocked, true);
  assert.deepEqual(f.p.missions.bag('bro').services, {center:true,mart:true});
  assert.deepEqual(f.p.pokemonCollection.get('bro').services, {center:true,mart:true});
});

test('a committed rival win opens Chapter 3 immediately; a loss does not', t => {
  const f = fixture(t), p = f.p;
  for (const chapter of [0,1,2]) f.complete(chapter);
  f.win('admin'); p.chapters.chooseRivalStarter('admin',{});
  let state = p.missions.start('bro',{});
  p.missions.turn('bro', {battleId:state.battle.id,revision:state.battle.revision,type:'forfeit'});
  assert.equal(p.chapters.progress()[3].unlocked,false);
  state = p.missions.start('bro',{});
  const sim = engine.Battle.fromJSON(p.db.prepare('SELECT state FROM mission_battles WHERE id=?').get(state.battle.id).state);
  sim.p2.active[0].hp = 1; sim.p2.active[0].status = 'psn';
  sim.p2.active[0].statusState = {id:'psn',target:sim.p2.active[0]};
  sim.makeRequest('move');
  p.db.prepare('UPDATE mission_battles SET state=? WHERE id=?').run(JSON.stringify(sim.toJSON()),state.battle.id); sim.destroy();
  const won = p.missions.turn('bro',{battleId:state.battle.id,revision:state.battle.revision,type:'move',index:2});
  assert.equal(won.battle.status,'won');
  assert.ok(p.db.prepare('SELECT 1 FROM chapter_unlocks WHERE chapter=3').get(), 'The winning transaction saves the milestone');
  assert.equal(p.chapters.progress()[3].unlocked,true);
});

test('old databases migrate without losing completed chapters, then can complete Chapters 3 and 4', t => {
  const f = fixture(t); for (const chapter of [0,1,2]) f.complete(chapter);
  const before = f.p.db.prepare('SELECT * FROM chapter_completions ORDER BY chapter').all();
  f.p.close();
  const db = new DatabaseSync(f.filename);
  db.exec(`ALTER TABLE chapter_completions RENAME TO old_chapters;
    CREATE TABLE chapter_completions (chapter INTEGER PRIMARY KEY CHECK(chapter BETWEEN 0 AND 2),completed_at INTEGER NOT NULL,completed_by TEXT NOT NULL);
    INSERT INTO chapter_completions SELECT * FROM old_chapters; DROP TABLE old_chapters;`); db.close();
  f.reopen();
  assert.deepEqual(f.p.db.prepare('SELECT * FROM chapter_completions ORDER BY chapter').all(),before);
  f.win('admin'); f.win('bro'); f.complete(3); f.complete(4);
  assert.equal(f.p.chapters.progress().filter(p => p.completed).length,5);
});

test('one coin heals the whole party, restores PP and revives, leaving box, items and battle attributes unchanged', t => {
  const f = fixture(t), p = f.p; f.unlock();
  for (let i=0;i<6;i++) p.pokemonCollection.receive('bro','pidgey',`extra:${i}`);
  let collection = p.pokemonCollection.get('bro');
  collection.party.forEach((mon,index) => damage(p,mon.id,index ? 1 : 0,index ? 'par' : ''));
  damage(p,collection.box[0].id);
  p.db.prepare('UPDATE pokemon_details SET held_item=? WHERE pokemon=?').run('Leftovers',f.starter.id);
  collection = p.pokemonCollection.get('bro');
  const beforeBag = p.missions.bag('bro'), result = p.pokemonCenter.heal('bro',visit());
  assert.equal(result.bag.coins,beforeBag.coins-1); assert.equal(result.receipt.cost,1);
  assert.equal(result.receipt.pokemon.length,6);
  assert.equal(result.canHeal,false);
  assert.deepEqual(result.bag.items,beforeBag.items);
  assert.deepEqual(result.collection.box,collection.box);
  result.collection.party.forEach((mon,index) => {
    assert.equal(mon.hp,mon.maxHp); assert.equal(mon.status,''); assert.ok(mon.moves.every(m => m.pp===m.maxPp));
    assert.deepEqual(mon,{...collection.party[index],hp:mon.maxHp,status:'',moves:collection.party[index].moves.map(m=>({...m,pp:m.maxPp}))});
  });
  assert.throws(() => p.pokemonCenter.heal('bro',visit()),{code:'center-healthy'});
  assert.equal(p.missions.bag('bro').coins,9);
  // A party with only depleted PP still needs a visit.
  const mon = result.collection.party[1];
  damage(p,mon.id,mon.maxHp,'');
  assert.equal(p.pokemonCenter.overview('bro').canHeal,true);
  assert.equal(p.pokemonCenter.heal('bro',visit()).bag.coins,8);
});

test('healing is gated, unaffordable visits and active battles cannot spend; failed receipts roll back', t => {
  const f = fixture(t), p = f.p;
  assert.deepEqual(p.pokemonCenter.overview('bro'),{unlocked:false,cost:1});
  assert.throws(() => p.pokemonCenter.heal('bro',visit()),{code:'center-locked'});
  f.unlock(); damage(p,f.starter.id);
  assert.throws(() => p.pokemonCenter.heal('retired',visit()),{code:'forbidden'});
  assert.throws(() => p.pokemonCenter.heal('admin',visit()),{code:'center-empty'});
  for (const body of [{},null,{...visit(),pokemon:f.starter.id},{...visit(),requestId:'bad'}]) assert.throws(()=>p.pokemonCenter.heal('bro',body),{code:'request'});
  p.missions.inventory.changeCoins('bro',-10);
  assert.equal(p.pokemonCenter.overview('bro').canHeal,false);
  assert.throws(() => p.pokemonCenter.heal('bro',visit()),{code:'center-coins'});
  p.missions.inventory.changeCoins('bro',10);
  const before = p.pokemonCollection.get('bro');
  p.db.exec("CREATE TRIGGER fail_center BEFORE INSERT ON center_visits BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  assert.throws(() => p.pokemonCenter.heal('bro',visit()),/fixture failure/);
  assert.deepEqual(p.pokemonCollection.get('bro'),before); assert.equal(p.missions.bag('bro').coins,10);
  p.db.exec('DROP TRIGGER fail_center');
  p.chapters.chooseRivalStarter('admin',{});
  // Remove fixture win to start a genuine active mission.
  p.db.prepare("DELETE FROM mission_completions WHERE owner='bro'").run();
  p.missions.start('bro',{});
  assert.equal(p.pokemonCenter.overview('bro').canHeal,false);
  assert.throws(() => p.pokemonCenter.heal('bro',visit()),{code:'battle-active'});
  assert.equal(p.missions.bag('bro').coins,10);
});

test('durable visit receipts prevent double payment or later rehealing, and reset clears services but keeps NPCs and music', t => {
  const f = fixture(t); f.unlock(); f.complete(4);
  f.p.npcs.rename('nurse',{name:'Joy'}); f.p.npcs.rename('shopkeeper',{name:'Mister Mart'});
  for (const scene of ['chapter:3','chapter:4']) f.p.music.update('admin',{scene,track:'dpp-trainer'});
  damage(f.p,f.starter.id);
  const request = visit(), original = f.p.pokemonCenter.heal('bro',request);
  f.reopen(); damage(f.p,f.starter.id,2,'brn');
  const retry = f.p.pokemonCenter.heal('bro',request);
  assert.deepEqual(retry.receipt,original.receipt); assert.equal(retry.bag.coins,9);
  assert.equal(retry.party[0].hp,2); assert.equal(retry.party[0].status,'brn');
  f.p.adventureReset.reset('admin',{confirmation:'RESET',version:0});
  for (const table of ['chapter_completions','chapter_unlocks','center_visits']) assert.equal(f.p.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,0);
  assert.deepEqual(f.p.chapters.services(),{center:false,mart:false});
  assert.equal(f.p.npcs.get('nurse').name,'Joy'); assert.equal(f.p.npcs.get('shopkeeper').name,'Mister Mart');
  for (const scene of ['chapter:3','chapter:4']) assert.equal(f.p.music.track(scene),'dpp-trainer');
});

test('Center and Mart API enforce shared unlocks, sessions, origin, ownership, reset versions and concurrent visit receipts', async t => {
  const directory = mkdtempSync(join(tmpdir(),'pokebros-center-api-')), app=createApp({database:join(directory,'accounts.db')});
  t.after(async()=>{app.server.closeAllConnections(); await new Promise(r=>app.server.close(r)); assert.equal(dirname(directory),resolve(tmpdir())); rmSync(directory,{recursive:true,force:true});});
  await app.accounts.provisionAdmin('Admin','test-password-123');
  await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const call=async(route,cookie='',body,headers={})=>{
    const r=await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`,{method:body?'POST':'GET',headers:{cookie,'Content-Type':'application/json','X-Portal-Request':'1',...headers},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
  };
  const admin=(await call('login','',{gamertag:'Admin',password:'test-password-123'})).cookie;
  const code=(await call('accounts',admin,{gamertag:'Bro'})).body.accessCode;
  const bro=(await call('login','',{gamertag:'Bro',password:code})).cookie;
  assert.equal((await call('center')).status,403); assert.equal((await call('center','',visit())).status,403);
  assert.equal((await call('chapters/progress',bro)).status,403);
  assert.deepEqual((await call('shop',bro)).body,{unlocked:false});
  assert.equal((await call('center',bro,visit())).body.error,'center-locked');
  const nurseArt = `http://127.0.0.1:${app.server.address().port}/api/trainer-portal/npcs/nurse/artwork/avatar`;
  app.accounts.npcs.putArtwork('nurse','avatar',readFileSync(new URL('../public/portal/assets/app-icon-192.png',import.meta.url)));
  assert.equal((await fetch(nurseArt,{headers:{cookie:bro}})).status,403);
  const purchase={requestId:randomUUID(),action:'buy',item:'potion',quantity:1,expectedAccount:'bro'};
  assert.equal((await call('shop',bro,purchase)).body.error,'shop-locked');
  const p=app.accounts, c=p.pokemonCollection;
  const mon=c.claim('bro',c.createCodes('admin',{species:'bulbasaur',mode:'single'})[0].code).pokemon;
  for (const chapter of [0,1,2]) p.chapters.complete('admin',{chapter});
  for(const owner of ['admin','bro'])p.db.prepare('INSERT INTO mission_completions VALUES (?,?,?,?,?)').run(owner,'rival-1',Date.now(),randomUUID(),6);
  assert.equal((await call('chapters/progress',admin)).body.progress[3].unlocked,true);
  p.chapters.complete('admin',{chapter:3}); damage(p,mon.id);
  for (const method of ['GET','HEAD']) {
    const image = await fetch(nurseArt,{method,headers:{cookie:bro}});
    assert.equal(image.status,200); assert.equal(image.headers.get('content-type'),'image/png');
    await image.arrayBuffer();
  }
  assert.equal((await fetch(nurseArt,{method:'DELETE',headers:{cookie:bro,'X-Portal-Request':'1'}})).status,403);
  assert.equal((await call('adventure/version',bro)).body.services.center,true);
  assert.equal((await call('bag',bro)).body.services.mart,false);
  assert.equal((await call('center',bro,{...visit(),expectedAccount:'admin'})).status,403);
  for(const headers of [{Origin:'https://evil.invalid'},{'X-Portal-Request':'0'}])assert.equal((await call('center',bro,visit(),headers)).status,403);
  const request=visit();
  const results=await Promise.all([call('center',bro,request),call('center',bro,request)]);
  assert.ok(results.every(r=>r.status===200&&r.body.bag.coins===9));
  assert.deepEqual(results[0].body.receipt,results[1].body.receipt);
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM center_visits').get().n,1);
  p.chapters.complete('admin',{chapter:4});
  assert.equal((await call('shop',bro,purchase)).status,200);
  p.adventureReset.reset('admin',{confirmation:'RESET',version:0});
  assert.equal((await call('center',bro,request,{'X-Pokebros-Adventure-Version':'0'})).body.error,'adventure-reset');
  assert.deepEqual((await call('shop',bro)).body,{unlocked:false});
});
