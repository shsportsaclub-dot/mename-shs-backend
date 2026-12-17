import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveQuery, adaptArchive} from '../public/sh-match-centre/pitch-archive.mjs';
import {buildPitchImpact} from '../public/sh-match-centre/pitch-impact.mjs';
const fixture={venue:'Bellerive Oval, Hobart',type:'t20',gender:'male',dateTimeGMT:'2026-12-17T08:15:00'};
const row={id:'12345',d:'2025-12-02',t:'T20',g:'male',v:fixture.venue,tm:['One','Two'],w:'One',res:'20 runs',sc:[{t:'One',r:151,b:120,w:4},{t:'Two',r:131,b:120,w:6}],bt:[['Fake',54,41]]};
test('exact venue, format, competition category and pre-match cutoff',()=>{
 const q=archiveQuery(fixture);
 assert.ok(q.path.includes('type=T20')&&q.path.includes('gender=male'));
 const a=adaptArchive(q,[row,{...row,id:'12346',v:'Other Oval, Hobart'},{...row,id:'12347',t:'ODI'},{...row,id:'12348',g:'female'},{...row,id:'12349',d:'2026-12-17'}]);
 assert.equal(a.length,1);
 assert.equal(buildPitchImpact({...q,archive:a}).records.lowestDefended,151);
 assert.equal(a[0].playerStats,undefined);
});
test('adjusted/short innings do not establish runs-margin records',()=>{
 const q=archiveQuery(fixture);
 const a=adaptArchive(q,[{...row,sc:[row.sc[0],{...row.sc[1],b:110}]}]);
 assert.equal(buildPitchImpact({...q,archive:a}).records.lowestDefended,null);
 assert.equal(archiveQuery({...fixture,type:'unknown'}),null);
});
