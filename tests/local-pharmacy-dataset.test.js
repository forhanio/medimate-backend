'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createLocalPharmacyDataset,distanceMeters}=require('../src/services/local-pharmacy-dataset.service');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'medimate-local-osm-'));
const dataFile=path.join(tmp,'dataset.json');
fs.writeFileSync(dataFile,JSON.stringify({schema:'medimate.osm-pharmacies.v1',country:'BD',generatedAt:'2026-12-04T00:00:00Z',data:[
 {id:'node/1001',name:'Fixture A',address:'',latitude:22.47001,longitude:91.79001},
 {id:'way/2002',name:'Fixture B',latitude:23.5,longitude:90.0},
 {id:'bogus',name:'Fixture fake',latitude:22.47,longitude:91.79}]}));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('disabled without opted-in dataset path',()=>assert.equal(createLocalPharmacyDataset({filename:''}).enabled,false));
test('loads validated records without DB writes',()=>assert.equal(createLocalPharmacyDataset({filename:dataFile}).count,2));
test('returns nearby records and metadata only',()=>{
 const r=createLocalPharmacyDataset({filename:dataFile}).search(22.47,91.79);
 assert.equal(r.data.length,1);assert.equal(r.data[0].id,'node/1001');assert.equal(r.meta.offline,true);
});
test('invalid location refuses search',()=>assert.equal(createLocalPharmacyDataset({filename:dataFile}).search(101,91.79),null));
test('distance matches zero for identical point',()=>assert.equal(distanceMeters(22,91,22,91),0));
