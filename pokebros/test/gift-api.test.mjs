import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { createApp } from '../server.mjs';

test('gift API authorizes issuance and claims, resolves races and retains gifts after restart', async t => {
  const directory=mkdtempSync(join(tmpdir(),'pokebros-gifts-'));
  let app=createApp({database:join(directory,'accounts.db')}), base;
  t.after(async()=>{
    if(app.server.listening) await new Promise(resolve=>app.server.close(resolve));
    assert.equal(dirname(directory),resolve(tmpdir()));rmSync(directory,{recursive:true,force:true});
  });
  const start=async()=>{await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));base=`http://127.0.0.1:${app.server.address().port}`;};
  const request=async(route,cookie='',body,headers={})=>{
    const response=await fetch(`${base}/api/trainer-portal/${route}`,{method:body===undefined?'GET':'POST',headers:{cookie,'Content-Type':'application/json','X-Portal-Request':'1',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  await app.accounts.provisionAdmin('TestAdmin','test-only-password-123');await start();
  const admin=(await request('login','',{gamertag:'TestAdmin',password:'test-only-password-123',admin:true})).cookie;
  const bros=[];
  for(const gamertag of ['Ash','Misty']) {
    const account=await request('accounts',admin,{gamertag});
    bros.push((await request('login','',{gamertag,password:account.body.accessCode})).cookie);
  }
  assert.equal((await request('gift-codes','',{species:'eevee',mode:'single'})).status,403);
  assert.equal((await request('gift-codes',bros[0],{species:'eevee',mode:'single'})).status,403);
  for(const cookie of ['',bros[0]]) assert.equal((await request('gift-previews',cookie,{species:['eevee'],mode:'single'})).status,403);
  assert.equal((await request('gift','',{code:'anything'})).status,403);
  assert.equal((await request('gift-codes',admin,{species:'snivy',mode:'single'})).status,400);
  assert.equal((await request('gift-codes',admin,{species:'eevee',mode:'single',kind:'battle'})).status,400);
  for(const headers of [{'X-Portal-Request':''},{Origin:'https://example.invalid'}]) {
    assert.equal((await request('gift-codes',admin,{species:'eevee',mode:'single'},headers)).status,403);
    assert.equal((await request('gift',bros[0],{code:'anything'},headers)).status,403);
    assert.equal((await request('gift-previews',admin,{species:['eevee'],mode:'single'},headers)).status,403);
  }
  const previews=await Promise.all([request('gift-previews',admin,{species:['eevee','giratinaorigin'],mode:'single'}),request('gift-previews',admin,{species:['eevee','giratinaorigin'],mode:'single'})]);
  assert.ok(previews.every(response=>response.status===201));
  assert.deepEqual(previews[0].body,previews[1].body,'Competing page loads use the same codes');
  assert.equal((await request('gift-previews',admin,{species:['eevee','snivy'],mode:'single'})).status,400);
  const issue=async(species,mode='single')=>{
    const response=await request('gift-codes',admin,{species,mode});assert.equal(response.status,201);return response.body.codes[0].code;
  };
  const firstCode=await issue('bulbasaur','reusable');
  assert.equal((await request('gift',bros[0],{code:firstCode,expectedAccount:'misty'})).status,403);
  for(const cookie of bros) assert.equal((await request('gift',cookie,{code:firstCode})).body.pokemon.isStarter,true);
  const code=await issue('eevee');
  const raced=await Promise.all(bros.map(cookie=>request('gift',cookie,{code})));
  assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
  const winner=raced.findIndex(r=>r.status===200),loser=1-winner;
  assert.equal(raced[loser].body.error,'gift-code-used');
  const pokemon=raced[winner].body.pokemon;
  const repeat=await Promise.all([request('gift',bros[winner],{code}),request('gift',bros[winner],{code})]);
  assert.ok(repeat.every(r=>r.status===200&&r.body.created===false&&r.body.pokemon.id===pokemon.id));
  const reusable=await issue('giratinaorigin','reusable');
  for(const cookie of bros)assert.equal((await request('gift',cookie,{code:reusable})).body.pokemon.species,'giratinaorigin');
  const shared=await request('gift',bros[0],{code:reusable});assert.equal(shared.body.created,false);
  await new Promise(resolve=>app.server.close(resolve));
  app=createApp({database:join(directory,'accounts.db')});await start();
  assert.deepEqual((await request('gift-previews',admin,{species:['eevee'],mode:'single'})).body.codes,[previews[0].body.codes[0]]);
  const restored=await request('gift',bros[winner],{code});
  assert.equal(restored.status,200);assert.equal(restored.body.pokemon.id,pokemon.id);assert.equal(restored.body.created,false);
  assert.equal((await request('gift',bros[loser],{code})).body.error,'gift-code-used');
  assert.equal((await request('collection',bros[winner])).body.party.length,3);
});
