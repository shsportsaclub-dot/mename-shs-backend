import test from 'node:test';
import assert from 'node:assert/strict';
import {detectMatchDivision} from '../public/sh-match-centre/sh-gender-division.mjs';
import {archiveQuery,adaptArchive} from '../public/sh-match-centre/pitch-archive.mjs';
test('no unknown default men; reads structured team names and independent youth category',()=>{
 assert.equal(detectMatchDivision({name:'Team Blue vs Red'}).code,'UNKNOWN');
 assert.equal(detectMatchDivision({teams:[{name:'India U19-Women'},{name:'Bangladesh U19 Women'}]}).code,'WOMEN_U19');
 assert.equal(detectMatchDivision({name:'Mixed Doubles U19',women:false}).code,'MIXED_U19');
 assert.equal(detectMatchDivision({division:'Women',gender:'male'}).code,'UNKNOWN');
});
test('unverified and youth archive records do not enter the senior division pool',()=>{
 const f={venue:'Oval',type:'T20',dateTimeGMT:'2026-12-17T08:15:00',women:false};
 assert.equal(archiveQuery({...f,name:'Mens Under-19'}),null);
 assert.equal(archiveQuery({...f,division:'Mixed Doubles'}),null);
 const q=archiveQuery(f);
 const rows=adaptArchive(q,[{id:'12345',d:'2025-12-02',t:'T20',g:'male',v:'Oval',ev:'Men U19',
  tm:['One U19','Two U19'],w:'One U19',res:'20 runs',sc:[{t:'One U19',r:151,b:120,w:4},{t:'Two U19',r:131,b:120,w:6}]}]);
 assert.equal(rows.length,0);
});
