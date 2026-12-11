import test from 'node:test';
import assert from 'node:assert/strict';
import {providerPhase,createMatchPhaseTracker,phaseLine} from '../public/shb/js/commentary-phase.js';
test('explicit breaks are distinct and not match results',()=>{
 for(const [status,kind] of [['Day 3: Tea break','tea'],['Lunch - Day 2','lunch'],['Innings break','innings'],['Stumps - day 3','stumps'],['Drinks Break - Thailand need 84','drinks']]){
  const x=providerPhase({status,ended:true});assert.equal(x.kind,kind);assert.equal(x.paused,true);assert.ok(phaseLine(x));
 }
 assert.equal(providerPhase({status:'India won the toss',ended:true}),null);
 assert.equal(providerPhase({status:'Toss Delayed',recordedBall:true}),null);
 assert.equal(providerPhase({status:'India need 30 to win'}),null);
 assert.equal(providerPhase({status:'India won by 12 runs'}).kind,'result');
});
test('same break is announced at most once, until a verified change',()=>{
 const t=createMatchPhaseTracker();
 assert.equal(t.update({status:'Tea break'},'m').announce,true);
 assert.equal(t.update({status:'Tea break - India lead'},'m').announce,false);
 assert.equal(t.update({status:'India lead by 40 runs'},'m').phase.kind,'tea');
 assert.equal(t.update({status:'Play resumes'},'m').phase.kind,'live');
 assert.equal(t.update({status:'Stumps - Day 2'},'m').announce,true);
 assert.equal(t.update({status:'Stumps - Day 3'},'m').announce,true);
 assert.equal(t.update({status:'Toss delayed'},'new').phase.kind,'delayed');
 assert.equal(t.update({status:'Toss delayed',recordedBall:true},'new').phase,null);
});
