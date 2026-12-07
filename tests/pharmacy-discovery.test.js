 'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createDiscoveryService, validateCoordinates, parsePharmacy} = require('../src/services/pharmacy-discovery.service');
const ok = (items = []) => ({ ok: true, headers: {get:()=> 'application/json'}, text: async () => JSON.stringify({elements:items}) });
test('invalid coordinates rejected before network', async () => {
  assert.throws(()=>validateCoordinates('not-a-number','1'), /Invalid/);
  assert.throws(()=>validateCoordinates('91','1'), /Invalid/);
  await assert.rejects(createDiscoveryService({request:()=>{throw Error('not called')}}).search('91','0'), {status:400});
});
test('parses mapped nodes and ways without inventing addresses', () => {
  assert.equal(parsePharmacy({type:'way',id:7,center:{lat:23.7,lon:90.3},tags:{name:'A'}}).id,'way/7');
  assert.equal(parsePharmacy({type:'node',id:8,lat:23,lon:90,tags:{}}).address,'Address not listed on OpenStreetMap');
});
test('only explicit all-day OSM hours qualify as 24 hour pharmacies', () => {
  const sample = {type:'node', id:8, lat:23, lon:90};
  assert.equal(parsePharmacy({...sample, tags:{opening_hours:' 24/7 '}}).open24Hours, true);
  assert.equal(parsePharmacy({...sample, tags:{opening_hours:'Mo-Fr 08:00-23:00'}}).open24Hours, undefined);
  assert.equal(parsePharmacy({...sample, tags:{opening_hours:24}}).open24Hours, undefined);
});
test('valid JSON cached and no duplicate provider requests', async () => {
  let calls=0, now=100000;
  const svc=createDiscoveryService({clock:()=>now,request:async()=>{calls++; return ok([{type:'node',id:3,lat:23.7,lon:90.3,tags:{name:'Test pharmacy'}}]);}});
  const first=await svc.search('23.7','90.3');
  assert.equal(first.data.length,1); assert.equal(first.meta.cached,false);
  const second=await svc.search('23.7','90.3');
  assert.equal(second.meta.cached,true); assert.equal(calls,1);
});
test('HTML 200 is unavailable and triggers cooldown', async () => {
  let calls=0;
  const svc=createDiscoveryService({clock:()=>100000,request:async()=>{calls++; return {ok:true,headers:{get:()=> 'text/html'},text:async()=>'<html>error</html>'};}});
  await assert.rejects(svc.search('23.7','90.3'), {status:503});
  await assert.rejects(svc.search('23.7','90.3'), {status:503});
  assert.equal(calls,1);
});
test('stale cached data used when refresh fails', async () => {
  let now=100000, calls=0;
  const svc=createDiscoveryService({clock:()=>now,request:async()=>{calls++; if(calls===1) return ok([{type:'node',id:2,lat:23,lon:90,tags:{name:'P'}}]); return {ok:false,headers:{get:()=> 'text/html'}};}});
  await svc.search('23','90'); now+=11*60*1000;
  const result=await svc.search('23','90');
  assert.equal(result.meta.stale,true); assert.equal(result.data[0].name,'P');
});
