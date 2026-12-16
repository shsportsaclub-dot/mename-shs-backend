import test from 'node:test';
import assert from 'node:assert/strict';
import {planTake} from '../public/shb/js/human-mode/take.mjs';
import {createDirector} from '../public/shb/js/human-mode/director.mjs';
const ev={id:'x',outcome:'six',boundary:6,isLegal:true,teamRuns:6,actors:{striker:'P',nonStriker:'Q',bowler:'B',keeper:'K'},evidence:{}};
test('live scoreboard facts cannot synthesize action',()=>{
 const t=planTake(ev); assert.equal(t.coverage,'score-only');assert.deepEqual(t.cues.map(c=>c.phase),['score']);assert.equal(ev.teamRuns,6);
});
test('live partial trace cannot be treated as tracked replay',()=>assert.equal(planTake({...ev,evidence:{trace:[{}],source:'provider',verified:true}}).coverage,'score-only'));
test('rehearsal distinguishes boundaries, dots, dismissals and player movement',()=>{
 const t=e=>planTake(e,{mode:'REHEARSAL'}).cues;
 assert.notDeepEqual(t(ev).filter(c=>c.actor==='P'),t({...ev,id:'y',shotType:'pull'}).filter(c=>c.actor==='P'));
 assert.equal(t({...ev,outcome:'dot',boundary:null,teamRuns:0}).some(c=>c.phase==='running'),false);
 assert.equal(t({...ev,outcome:'runs',boundary:null,teamRuns:2}).filter(c=>c.phase==='running').length,4);
 assert.deepEqual(t({...ev,outcome:'wicket',boundary:null,teamRuns:0,dismissal:'run out'}).filter(c=>c.phase==='dismissal').map(c=>c.action),['run-out']);
 assert.deepEqual(t({...ev,outcome:'wicket',boundary:null,teamRuns:0,dismissal:'bowled'}).filter(c=>c.phase==='dismissal').map(c=>c.action),['bowled']);
});
test('director fires equal-time cues in order, advances exact once and resets',()=>{
 const seen=[];let done=0;const d=createDirector({onCue:c=>seen.push(c.action),onDone:()=>done++,stepMs:10});
 const take={durationMs:22,cues:[{atMs:0,phase:'a',action:'a'},{atMs:1,phase:'b',action:'b'},{atMs:1,phase:'b',action:'c'},{atMs:22,phase:'d',action:'d'}]};
 d.start(take,100);d.advance(109);assert.deepEqual(seen,['a']);d.advance(400);d.advance(401);
 assert.deepEqual(seen,['a','b','c','d']);assert.equal(done,1);assert.equal(d.phase,'done');assert.equal(d.trace.length,4);
 d.start(take,500);d.stop();d.advance(1000);assert.equal(done,1);assert.equal(d.phase,'idle');
});
