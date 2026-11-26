import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { PokemonCollection } from '../src/collection.mjs';
import { getTrainerPokedex } from '../src/pokedex.mjs';

describe('Pokémon gift QR codes', () => {
  let db, collection;
  beforeEach(() => {
    db=new DatabaseSync(':memory:');
    db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY, role TEXT, active INTEGER); INSERT INTO accounts VALUES ('admin','admin',1), ('ash','trainer',1), ('misty','trainer',1), ('disabled','trainer',0)");
    collection=new PokemonCollection(db);
  });
  afterEach(()=>db.close());
  const issue=(species='eevee', mode='single')=>collection.createGiftCodes('admin',{species,mode})[0].code;
  const start=owner=>collection.claim(owner,collection.createCodes('admin',{species:'bulbasaur',mode:'single'})[0].code);
  const rejects=(fn,code)=>assert.throws(fn,e=>e.code===code && e.status>=400 && e.status<500);

  it('lets admins create either gift mode for all 493 species and 37 supported forms',()=>{
    const seen=new Set();
    for(const pokemon of getTrainerPokedex()) for(const mode of ['single','reusable']) {
      const [card]=collection.createGiftCodes('admin',{species:pokemon.id,mode});
      assert.equal(card.name,pokemon.name);assert.equal(card.kind,'gift');assert.equal(card.mode,mode);
      assert.match(card.code,/^PBGIFT1:[A-Za-z0-9_-]{24}$/);
      assert.ok(!seen.has(card.code)); seen.add(card.code);
    }
    assert.equal(seen.size,1060);
    for(const species of ['snivy','charizardmegax','arceusfairy','all',null]) rejects(()=>issue(species),'gift-code-request');
    rejects(()=>issue('eevee','unlimited'),'gift-code-request');
    rejects(()=>collection.createGiftCodes('admin',{species:'eevee',mode:'single',kind:'battle'}),'gift-code-request');
    for(const actor of ['ash','disabled','unknown']) rejects(()=>collection.createGiftCodes(actor,{species:'eevee',mode:'single'}),'forbidden');
  });
  it('keeps list QR codes stable across browsing, restarts, modes and new-code creation',()=>{
    const options={species:['bulbasaur','eevee','giratinaorigin'],mode:'single'};
    const first=collection.prepareGiftCodes('admin',options);
    assert.deepEqual(collection.prepareGiftCodes('admin',options),first);
    collection=new PokemonCollection(db);
    assert.deepEqual(collection.prepareGiftCodes('admin',options),first);
    const reusable=collection.prepareGiftCodes('admin',{...options,mode:'reusable'});
    assert.ok(reusable.every((card,i)=>card.code!==first[i].code));
    collection.claimGift('ash',first[0].code);
    const available=collection.prepareGiftCodes('admin',options);
    assert.notEqual(available[0].code,first[0].code);
    assert.deepEqual(available.slice(1),first.slice(1));
    const fresh=issue('eevee');
    assert.equal(collection.prepareGiftCodes('admin',options)[1].code,fresh);
    assert.equal(collection.claimGift('ash',first[1].code).created,true,'Previously printed gift remains valid');
    collection.claimGift('ash',reusable[1].code);
    assert.deepEqual(collection.prepareGiftCodes('admin',{...options,mode:'reusable'}),reusable);
  });
  it('limits QR preparation to a valid page and rejects non-admins without issuing codes',()=>{
    const options={species:['eevee'],mode:'single'};
    for(const actor of ['ash','disabled','unknown']) rejects(()=>collection.prepareGiftCodes(actor,options),'forbidden');
    for(const species of [null,'eevee',[],['eevee','eevee'],['eevee','snivy'],getTrainerPokedex().slice(0,25).map(p=>p.id)]) {
      rejects(()=>collection.prepareGiftCodes('admin',{...options,species}),'gift-code-request');
    }
    rejects(()=>collection.prepareGiftCodes('admin',{...options,mode:'unlimited'}),'gift-code-request');
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM pokemon_qr_codes').get().count,0);
    assert.equal(collection.prepareGiftCodes('admin',{...options,species:getTrainerPokedex().slice(0,24).map(p=>p.id)}).length,24);
  });
  it('consumes single-use gifts once while returning the same Pokémon on retries',()=>{
    start('ash');start('misty');const code=issue();
    const first=collection.claimGift('ash',code);
    assert.equal(first.created,true);assert.equal(first.pokemon.species,'eevee');assert.equal(first.pokemon.isStarter,false);
    assert.deepEqual(collection.claimGift('ash',code),{...first,created:false});
    rejects(()=>collection.claimGift('misty',code),'gift-code-used');
    assert.equal(collection.get('ash').party.length,2);assert.equal(collection.get('misty').party.length,1);
    assert.ok(!JSON.stringify(first.collection).includes(code));
  });
  it('allows one reusable gift per bro per code, and different codes can give more of the same species',()=>{
    start('ash');start('misty');const code=issue('pikachu','reusable');
    const first=collection.claimGift('ash',code), second=collection.claimGift('misty',code);
    assert.notEqual(first.pokemon.id,second.pokemon.id);
    assert.equal(collection.claimGift('ash',code).created,false);
    collection.claimGift('ash',issue('pikachu','reusable'));
    assert.equal(collection.get('ash').party.filter(p=>p.species==='pikachu').length,2);
    assert.equal(db.prepare('SELECT claimed_by FROM pokemon_qr_codes WHERE token=?').get(code.slice(8)).claimed_by,null);
  });
  it('allows a starter gift as the first partner and preserves the first-partner rule',()=>{
    const code=issue('piplup','reusable');
    const first=collection.claimGift('ash',code);
    assert.equal(first.pokemon.isStarter,true);assert.equal(first.collection.starterChosen,true);
    assert.equal(collection.claimGift('ash',code).created,false);
    const later=collection.claimGift('ash',issue('bulbasaur'));
    assert.equal(later.pokemon.isStarter,false);assert.equal(later.collection.party.length,2);
    rejects(()=>collection.claim('ash',collection.createCodes('admin',{species:'charmander',mode:'single'})[0].code),'starter-already-chosen');
    const other=collection.claimGift('misty',code);assert.equal(other.pokemon.isStarter,true);
  });
  it('requires a starter before other gifts without consuming the rejected gift code',()=>{
    const code=issue('arceus');rejects(()=>collection.claimGift('ash',code),'starter-required');
    assert.equal(collection.get('ash').party.length,0);
    assert.equal(db.prepare('SELECT claimed_by FROM pokemon_qr_codes WHERE token=?').get(code.slice(8)).claimed_by,null);
    start('ash');assert.equal(collection.claimGift('ash',code).pokemon.species,'arceus');
  });
  it('sends gifts to the box at six party members and retries find the current location',()=>{
    start('ash');
    for(let i=0;i<5;i++)collection.claimGift('ash',issue('eevee'));
    const code=issue('giratinaorigin');const result=collection.claimGift('ash',code);
    assert.equal(result.pokemon.location,'box');assert.equal(result.collection.party.length,6);assert.equal(result.collection.box.length,1);
    collection.move('ash',result.collection.party[0].id,'box');
    collection.move('ash',result.pokemon.id,'party');
    const repeat=collection.claimGift('ash',code);
    assert.equal(repeat.created,false);assert.equal(repeat.pokemon.id,result.pokemon.id);assert.equal(repeat.pokemon.location,'party');
    assert.equal(repeat.collection.box.length+repeat.collection.party.length,7);
  });
  it('rejects unauthenticated, malformed, invented, and future battle tokens',()=>{
    const code=issue();
    for(const owner of ['disabled','unknown']) rejects(()=>collection.claimGift(owner,code),'forbidden');
    for(const value of [null,1,'eevee','PBGIFT1:eevee','PBSTART1:'+'x'.repeat(24),'PBGIFT1:'+'x'.repeat(24)]) rejects(()=>collection.claimGift('ash',value),'invalid-gift-code');
    db.prepare("UPDATE pokemon_qr_codes SET kind='battle' WHERE token=?").run(code.slice(8));
    rejects(()=>collection.claimGift('ash',code),'invalid-gift-code');
    assert.equal(collection.get('ash').party.length,0);
  });
});
