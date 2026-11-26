import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, join } from 'node:path';
import { createApp } from '../server.mjs';

test('starter API authenticates writes, handles competing claims atomically and survives restart', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'pokebros-starters-'));
  let app = createApp({database:join(directory,'accounts.db')});
  let base;
  t.after(async () => {
    if(app.server.listening) await new Promise(resolve => app.server.close(resolve));
    assert.equal(dirname(directory), resolve(tmpdir()));
    rmSync(directory, {recursive:true,force:true});
  });
  const start = async () => {
    await new Promise(resolve => app.server.listen(0,'127.0.0.1',resolve));
    base=`http://127.0.0.1:${app.server.address().port}`;
  };
  const request = async (route, cookie='', method='GET', body, headers={}) => {
    const response = await fetch(`${base}/api/trainer-portal/${route}`, {method,
      headers:{'Content-Type':'application/json','X-Portal-Request':'1',cookie,...headers},
      ...(body === undefined ? {} : {body:JSON.stringify(body)})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  await app.accounts.provisionAdmin('TestAdmin','test-only-password-123');
  await start();
  const admin=(await request('login','','POST',{gamertag:'TestAdmin',password:'test-only-password-123',admin:true})).cookie;
  const bros=[];
  for(const name of ['Ash','Misty','Brock']) {
    const created=await request('accounts',admin,'POST',{gamertag:name});
    bros.push(await request('login','','POST',{gamertag:name,password:created.body.accessCode}));
  }
  assert.equal((await request('collection')).status,403);
  assert.equal((await request('starter-codes',bros[0].cookie,'POST',{species:'all',mode:'single'})).status,403);
  for(const headers of [{'X-Portal-Request':''},{Origin:'https://example.invalid'}]) {
    assert.equal((await request('starter-codes',admin,'POST',{species:'all',mode:'single'},headers)).status,403);
    assert.equal((await request('starter',bros[0].cookie,'POST',{code:'anything'},headers)).status,403);
  }
  assert.equal((await request('starter-codes',admin,'POST',{species:'snivy',mode:'single'})).status,400);
  const issued=await request('starter-codes',admin,'POST',{species:'charmander',mode:'single'});
  assert.equal(issued.status,201);
  const code=issued.body.codes[0].code;
  assert.equal((await request('starter',bros[0].cookie,'POST',{code,expectedAccount:'differentbro'})).status,403);
  const raced=await Promise.all(bros.slice(0,2).map(bro=>request('starter',bro.cookie,'POST',{code})));
  assert.deepEqual(raced.map(r=>r.status).sort(),[200,409]);
  const winner=raced.findIndex(r=>r.status===200), loser=1-winner;
  assert.equal(raced[loser].body.error,'starter-code-used');
  const original=raced[winner].body.pokemon;
  assert.equal((await request('collection/'+original.id,bros[loser].cookie,'PATCH',{location:'box'})).status,404);
  const last=await request('collection/'+original.id,bros[winner].cookie,'PATCH',{location:'box'});
  assert.equal(last.status,409); assert.equal(last.body.error,'last-party-member');
  const shared=(await request('starter-codes',admin,'POST',{species:'piplup',mode:'reusable'})).body.codes[0].code;
  for(const index of [loser,2]) {
    const result=await request('starter',bros[index].cookie,'POST',{code:shared,owner:bros[winner].body.account.id});
    assert.equal(result.status,200); assert.equal(result.body.pokemon.species,'piplup');
  }
  assert.equal((await request('starter',bros[winner].cookie,'POST',{code:shared})).body.error,'starter-already-chosen');
  assert.equal((await request('receive',bros[0].cookie,'POST',{species:'arceus'})).status,403);
  await new Promise(resolve=>app.server.close(resolve));
  app=createApp({database:join(directory,'accounts.db')}); await start();
  const retried=await request('starter',bros[winner].cookie,'POST',{code});
  assert.equal(retried.status,200); assert.equal(retried.body.created,false);
  assert.equal(retried.body.pokemon.id,original.id);
  assert.equal((await request('collection',bros[winner].cookie)).body.party.length,1);
  await request('accounts/'+bros[winner].body.account.id,admin,'PATCH',{active:false});
  assert.equal((await request('starter',bros[winner].cookie,'POST',{code})).status,403);
});
