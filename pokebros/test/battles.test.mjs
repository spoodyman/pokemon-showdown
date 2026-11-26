import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { TrainerPortal } from '../src/accounts.mjs';
import { createApp } from '../server.mjs';
import { MUSIC_TRACKS } from '../src/music.mjs';
import engine from '../vendor/battle-engine.cjs';

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'pokebros-battles-')), filename=join(dir,'accounts.db');
  let p=new TrainerPortal(filename);
  t.after(()=>{p.close();assert.equal(dirname(dir),resolve(tmpdir()));rmSync(dir,{recursive:true,force:true});});
  for(const [id,role] of [['admin','admin'],['bro','trainer'],['other','trainer'],['outsider','trainer']]) {
    p.db.prepare('INSERT INTO accounts(id,gamertag,password,role,created) VALUES (?,?,?,?,?)').run(id,id,'fixture',role,Date.now());
    if(id!=='admin')p.pokemonCollection.claim(id,p.pokemonCollection.createCodes('admin',{species:id==='bro'?'bulbasaur':'charmander',mode:'single'})[0].code);
  }
  return {get p(){return p;},reopen(){p.close();p=new TrainerPortal(filename);void p.db;}};
}
const start=(kind='bro-cpu',opponent='other')=>({kind,opponent,requestId:randomUUID()});
const turn=(view,type='move',index=1)=>({battleId:view.battle.id,revision:view.battle.revision,type,...(['move','switch'].includes(type)?{index}:{})});
function live(p) {
  const body=start('live');p.battles.start('bro',body);
  return {body,view:p.battles.challenge('other',{challengeId:body.requestId,action:'accept'})};
}
function changeEngine(p,id,callback){const row=p.db.prepare('SELECT state FROM casual_battles WHERE id=?').get(id);const b=engine.Battle.fromJSON(row.state);try{callback(b);p.db.prepare('UPDATE casual_battles SET state=? WHERE id=?').run(JSON.stringify(b.toJSON()),id);}finally{b.destroy();}}

test('CPU battles snapshot the current party, equalize upwards and never mutate the borrowed trainer',t=>{
  const f=fixture(t),p=f.p,c=p.pokemonCollection;
  c.levelUp('other');c.levelUp('other');
  const second=c.receive('other','pidgey','fixture:2').pokemon;
  p.db.prepare("UPDATE pokemon_details SET hp=0,status='',held_item='leftovers' WHERE pokemon=?").run(second.id);
  const before=c.get('other'), body=start(), view=p.battles.start('bro',body);
  assert.equal(view.battle.level,7);assert.ok(view.battle.teams.player.every(x=>x.level===7));assert.ok(view.battle.teams.enemy.every(x=>x.level===7&&x.hp===x.maxHp));
  assert.equal(view.battle.teams.enemy.length,2);assert.equal(view.collection.level,5);assert.equal(view.battle.itemsAllowed,false);
  assert.ok(MUSIC_TRACKS.some(t=>t.id===view.battle.music));
  assert.equal(p.battles.start('bro',body).battle.id,view.battle.id);
  assert.throws(()=>p.battles.start('bro',{...body,opponent:'outsider'}),{code:'battle-request-conflict'});
  assert.throws(()=>p.battles.turn('outsider',turn(view)),{code:'battle-missing'});
  assert.throws(()=>p.battles.turn('bro',turn(view,'potion')),{code:'battle-items-disabled'});
  assert.throws(()=>c.move('bro',view.battle.party[0].id,'box'),{code:'battle-active'});
  p.chapters.chooseRivalStarter('admin',{});
  assert.throws(()=>p.missions.start('bro',{}),{code:'battle-active'});
  assert.equal(p.trainerOverview('admin','bro').battling,true);
  const end=p.battles.turn('bro',turn(view,'forfeit'));
  assert.equal(end.battle.status,'lost');assert.equal(end.bag.coins,9);assert.equal(p.missions.bag('other').coins,10);
  assert.deepEqual(c.get('other'),before);assert.equal(end.collection.level,5);
  assert.equal(p.battles.turn('bro',turn(view,'forfeit')).bag.coins,9);
  assert.equal(p.battles.start('bro',body).battle.id,view.battle.id);
  const retry=p.battles.start('bro',start());assert.notEqual(retry.battle.id,view.battle.id);
  p.battles.turn('bro',turn(retry,'forfeit'));
  c.levelUp('bro');c.levelUp('bro');c.levelUp('bro');
  assert.equal(p.battles.start('bro',start()).battle.teams.enemy[0].level,8);
});

test('live challenges require recipient acceptance; choices persist privately and resolve once for both perspectives',t=>{
  const f=fixture(t),p=f.p,{body,view}=live(p),id=view.battle.id;
  assert.equal(view.battle.party[0].species,'charmander');assert.equal(view.battle.opponent.species,'bulbasaur');
  assert.throws(()=>p.battles.challenge('outsider',{challengeId:body.requestId,action:'accept'}),{code:'battle-challenge-missing'});
  const first=p.battles.turn('bro',turn(view)),second=p.battles.overview('other');
  assert.equal(first.battle.waiting,true);assert.equal(first.battle.revision,0);assert.equal(second.battle.waiting,false);
  assert.equal(first.battle.turn,1);assert.equal(second.battle.turn,1);
  assert.ok(!('state' in second.battle));assert.ok(!JSON.stringify(second.battle).includes('choice.actions'));
  const repeat=p.battles.turn('bro',turn(view,'move',2));assert.equal(repeat.battle.revision,0);
  f.reopen();assert.equal(f.p.battles.overview('bro').battle.waiting,true);
  const resolved=f.p.battles.turn('other',turn(view));
  assert.equal(resolved.battle.revision,1);assert.equal(resolved.battle.turn,2);assert.equal(resolved.battle.waiting,false);
  const mine=f.p.battles.overview('bro');
  assert.equal(mine.battle.opponent.hp,resolved.battle.party.find(p=>p.active).hp);
  assert.equal(resolved.battle.opponent.hp,mine.battle.party.find(p=>p.active).hp);
  assert.equal(mine.battle.music,resolved.battle.music);
  const movesA=mine.battle.playback.events.filter(e=>e.kind==='move'),movesB=resolved.battle.playback.events.filter(e=>e.kind==='move');
  assert.equal(movesA.length,2);assert.deepEqual(movesA.map(e=>e.move.id),movesB.map(e=>e.move.id));
  assert.deepEqual(movesA.map(e=>e.side),movesB.map(e=>e.side==='player'?'enemy':'player'));
  assert.equal(f.p.battles.turn('other',turn(view)).battle.revision,1);
  const ended=f.p.battles.turn('other',turn(resolved,'forfeit'));
  assert.equal(ended.battle.status,'lost');assert.equal(ended.bag.coins,9);
  assert.equal(f.p.battles.overview('bro').battle.status,'won');assert.equal(f.p.missions.bag('bro').coins,11);
  assert.equal(f.p.battles.challenge('other',{challengeId:body.requestId,action:'accept'}).battle.id,id);
  assert.equal(f.p.missions.bag('bro').coins,11);
});

test('challenge cancellation, expiry, busy players and turn timeouts settle fairly and exactly once',t=>{
  const {p}=fixture(t);
  let body=start('live');p.battles.start('bro',body);
  assert.equal(p.battles.overview('other').challenges.length,1);
  assert.throws(()=>p.battles.start('bro',start('live','outsider')),{code:'battle-challenge-pending'});
  p.battles.challenge('bro',{challengeId:body.requestId,action:'cancel'});
  assert.equal(p.battles.challenge('other',{challengeId:body.requestId,action:'accept'}).battle,null);
  body=start('live');p.battles.start('bro',body);p.db.prepare('UPDATE battle_challenges SET expires=0 WHERE id=?').run(body.requestId);
  assert.equal(p.battles.challenge('other',{challengeId:body.requestId,action:'accept'}).battle,null);
  body=start('live');p.battles.start('bro',body);
  const cpu=p.battles.start('other',start('npc','nurse'));
  assert.throws(()=>p.battles.challenge('other',{challengeId:body.requestId,action:'accept'}),{code:'battle-active'});
  p.battles.turn('other',turn(cpu,'forfeit'));
  let view=p.battles.challenge('other',{challengeId:body.requestId,action:'accept'});
  p.battles.turn('bro',turn(view));
  p.db.prepare('UPDATE casual_battles SET deadline=0 WHERE id=?').run(view.battle.id);
  const won=p.battles.overview('bro');assert.equal(won.battle.status,'won');assert.equal(won.bag.coins,11);
  assert.equal(p.battles.overview('other').battle.status,'lost');assert.equal(p.battles.overview('bro').bag.coins,11);
  view=live(p).view;p.db.prepare('UPDATE casual_battles SET deadline=0 WHERE id=?').run(view.battle.id);
  const draw=p.battles.overview('bro');assert.equal(draw.battle.status,'draw');assert.equal(draw.bag.coins,11);
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='other'").run();
  assert.throws(()=>p.battles.start('bro',start()),{code:'battle-opponent-unready'});
});

test('NPC battles spend potions, restore saved health and held items, and award only one coin without mission progress',t=>{
  const {p}=fixture(t),c=p.pokemonCollection,original=c.get('bro').party[0];
  p.db.prepare("UPDATE pokemon_details SET hp=3,status='psn',held_item='oranberry' WHERE pokemon=?").run(original.id);
  const before=c.get('bro'),body=start('npc','nurse');
  let view=p.battles.start('bro',body);assert.equal(view.battle.party[0].hp,view.battle.party[0].maxHp);assert.equal(view.battle.party[0].status,'');assert.equal(view.battle.itemsAllowed,true);
  changeEngine(p,view.battle.id,b=>{b.p1.active[0].hp=1;});
  view=p.battles.turn('bro',turn(view,'potion'));assert.equal(view.bag.items.find(i=>i.id==='potion').quantity,4);
  changeEngine(p,view.battle.id,b=>{b.p2.active[0].hp=1;b.p1.active[0].hp=b.p1.active[0].maxhp;b.p1.active[0].item='';});
  for(let i=0;i<20&&view.battle.status==='active';i++)view=p.battles.turn('bro',turn(view));
  assert.equal(view.battle.status,'won');assert.equal(view.bag.coins,11);assert.equal(view.battle.rewards.level,undefined);
  assert.deepEqual(view.collection,before);assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM mission_completions').get().n,0);
  assert.equal(p.battles.turn('bro',turn(view)).bag.coins,11);assert.equal(p.battles.start('bro',body).battle.id,view.battle.id);
  assert.throws(()=>p.battles.start('bro',start('npc','rival')),{code:'mission-locked'});
  p.chapters.chooseRivalStarter('admin',{});
  assert.equal(p.battles.start('bro',start('npc','rival')).battle.opponent.species,p.chapters.rivalStarter().species);
});

test('coin settlement rolls back with the battle; zero coins never become negative; reset clears matches and challenges',t=>{
  const {p}=fixture(t),view=live(p).view;
  p.missions.inventory.changeCoins('other',-10);
  p.db.exec("CREATE TRIGGER fail_casual BEFORE UPDATE ON casual_battles WHEN NEW.status='complete' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  assert.throws(()=>p.battles.turn('other',turn(view,'forfeit')),/fixture failure/);
  assert.equal(p.missions.bag('bro').coins,10);assert.equal(p.missions.bag('other').coins,0);assert.equal(p.battles.overview('bro').battle.status,'active');
  p.db.exec('DROP TRIGGER fail_casual');
  assert.equal(p.battles.turn('other',turn(view,'forfeit')).bag.coins,0);assert.equal(p.missions.bag('bro').coins,11);
  p.battles.start('bro',start('live'));
  p.adventureReset.reset('admin',{confirmation:'RESET',version:0});
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM casual_battles').get().n,0);
  assert.equal(p.db.prepare('SELECT COUNT(*) AS n FROM battle_challenges').get().n,0);
  assert.equal(p.battles.overview('bro').bag.coins,10);
});

test('CPU replaces fainted partners automatically and live forced switches wait only for the required player',t=>{
  const {p}=fixture(t);
  let view=p.battles.start('bro',start('npc','rocket-grunt'));
  const lead=view.battle.opponent.id;
  changeEngine(p,view.battle.id,b=>{b.p2.active[0].hp=1;});
  for(let i=0;i<12&&view.battle.opponent.id===lead;i++)view=p.battles.turn('bro',turn(view));
  assert.notEqual(view.battle.opponent.id,lead);assert.equal(view.battle.waiting,false);assert.ok(view.battle.moves.length);
  assert.ok(view.battle.playback.events.some(e=>e.kind==='switch'&&e.side==='enemy'));
  p.battles.turn('bro',turn(view,'forfeit'));
  p.pokemonCollection.receive('other','pidgey','fixture:reserve');
  view=live(p).view;
  changeEngine(p,view.battle.id,b=>{b.p2.active[0].hp=1;b.p1.active[0].boosts.accuracy=6;});
  p.battles.turn('other',turn(view,'move',2));
  const resolved=p.battles.turn('bro',turn(view));
  assert.equal(resolved.battle.waiting,true);
  const needs=p.battles.overview('other');assert.equal(needs.battle.forceSwitch,true);assert.equal(needs.battle.waiting,false);
  const reserve=needs.battle.party.find(p=>!p.active&&!p.fainted);
  const switched=p.battles.turn('other',turn(needs,'switch',reserve.index));
  assert.equal(switched.battle.forceSwitch,false);assert.equal(switched.battle.party.find(p=>p.active).id,reserve.id);
  assert.equal(p.battles.overview('bro').battle.waiting,false);
});

test('disabling a live participant releases both trainers as a draw without coin changes',t=>{
  const {p}=fixture(t),view=live(p).view;
  p.battles.turn('bro',turn(view));
  p.db.prepare("UPDATE accounts SET active=0 WHERE id='other'").run();
  const result=p.battles.overview('bro');assert.equal(result.battle.status,'draw');assert.equal(result.bag.coins,10);
  assert.equal(p.battles.active('other'),undefined);assert.equal(p.missions.inventory.snapshot('other').coins,10);
});

test('music settings validate admin and catalog, persist and keep fixed tracks for existing mission attempts',t=>{
  const f=fixture(t),p=f.p;
  assert.equal(p.music.track('mission:rival-1'),'dpp-rival');
  assert.throws(()=>p.music.overview('bro'),{code:'forbidden'});
  for(const body of [{scene:'mission:rival-1',track:'none'},{scene:'chapter:5',track:'dpp-trainer'},{scene:'chapter:1',track:'https://other.invalid/music.mp3'}])assert.throws(()=>p.music.update('admin',body),{code:'music-request'});
  p.chapters.chooseRivalStarter('admin',{});
  const view=p.missions.start('bro',{});assert.equal(view.battle.music,'dpp-rival');
  p.music.update('admin',{scene:'mission:rival-1',track:'dpp-trainer'});
  p.music.update('admin',{scene:'chapter:1',track:'hgss-johto-trainer'});
  assert.equal(p.missions.overview('bro').battle.music,'dpp-rival');
  assert.equal(p.chapters.overview('admin').music[1],'hgss-johto-trainer');
  p.missions.turn('bro',turn(view,'forfeit'));
  assert.equal(p.missions.start('bro',{}).battle.music,'dpp-trainer');
  f.reopen();assert.equal(f.p.music.track('mission:rival-1'),'dpp-trainer');
  f.p.adventureReset.reset('admin',{confirmation:'RESET',version:0});assert.equal(f.p.music.track('chapter:1'),'hgss-johto-trainer');
});

test('battle and music HTTP APIs enforce session, participant, origin, account and reset guards',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pokebros-battle-api-')),app=createApp({database:join(dir,'accounts.db')});
  t.after(async()=>{await new Promise(r=>app.server.close(r));assert.equal(dirname(dir),resolve(tmpdir()));rmSync(dir,{recursive:true,force:true});});
  await app.accounts.provisionAdmin('Admin','test-only-password-123');await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
  const request=async(route,cookie='',body,headers={},method)=>{
    const response=await fetch(`http://127.0.0.1:${app.server.address().port}/api/trainer-portal/${route}`,{method:method||(body?'POST':'GET'),headers:{cookie,'Content-Type':'application/json','X-Portal-Request':'1',...headers},...(body?{body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const admin=(await request('login','',{gamertag:'Admin',password:'test-only-password-123'})).cookie;
  const cookies={};
  for(const name of ['Bro','Other']){
    const code=(await request('accounts',admin,{gamertag:name})).body.accessCode;
    cookies[name.toLowerCase()]=(await request('login','',{gamertag:name,password:code})).cookie;
    app.accounts.pokemonCollection.claim(name.toLowerCase(),app.accounts.pokemonCollection.createCodes('admin',{species:'bulbasaur',mode:'single'})[0].code);
  }
  assert.equal((await request('battles')).status,403);assert.equal((await request('music',cookies.bro)).status,403);
  const artwork=readFileSync(new URL('../public/portal/assets/app-icon-192.png',import.meta.url));
  app.accounts.artwork.put('other','front',artwork);app.accounts.artwork.put('other','avatar',artwork);
  app.accounts.npcs.putArtwork('nurse','front',artwork);
  const list=(await request('battles',cookies.bro)).body;
  for(const url of [list.bros.find(b=>b.id==='other').artwork.avatar.url,list.bros.find(b=>b.id==='other').artwork.front.url,list.npcs.find(n=>n.id==='nurse').artwork.front.url]) {
    const address=`http://127.0.0.1:${app.server.address().port}${url}`;
    assert.equal((await fetch(address)).status,403);
    const image=await fetch(address,{headers:{cookie:cookies.bro}});assert.equal(image.status,200);assert.match(image.headers.get('content-type'),/image\/png/);
  }
  assert.equal((await request('accounts/other/artwork/back',cookies.bro)).status,403,'Other trainer back artwork stays private');
  const body={...start('live'),expectedAccount:'bro'};
  assert.equal((await request('battles/start',cookies.bro,{...body,expectedAccount:'other'})).status,403);
  assert.equal((await request('battles/start',cookies.bro,body,{Origin:'https://bad.invalid'})).status,403);
  assert.equal((await request('battles/start',cookies.bro,{...body,winner:'bro'})).status,400);
  const duplicate=await Promise.all([request('battles/start',cookies.bro,body),request('battles/start',cookies.bro,body)]);
  assert.ok(duplicate.every(r=>r.status===200));assert.equal(duplicate[0].body.challenges.length,1);
  const accepted=await request('battles/challenge',cookies.other,{challengeId:body.requestId,action:'accept',expectedAccount:'other'});
  assert.equal(accepted.status,200);
  const results=await Promise.all(Object.entries(cookies).map(([owner,cookie])=>request('battles/turn',cookie,{...turn(accepted.body),expectedAccount:owner})));
  assert.ok(results.every(r=>r.status===200));assert.equal((await request('battles',cookies.bro)).body.battle.revision,1);
  assert.equal((await request('music',admin,{scene:'chapter:2',track:'dpp-rival',expectedAccount:'admin'},{},'PATCH')).status,200);
  await request('adventure/reset',admin,{confirmation:'RESET',version:0,expectedAccount:'admin'});
  assert.equal((await request('battles/start',cookies.bro,body)).status,409);
});
