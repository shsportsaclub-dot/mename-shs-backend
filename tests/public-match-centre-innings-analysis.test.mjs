import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inningsAnalysis,ballUpdate} from '../public/sh-match-centre/innings-analysis.mjs';
const point=(id,n)=>({id,legal:true,verifiedStage:true,legalBalls:n});
const innings=(num,balls,confirmed)=>({inningNumber:num,ballsPerOver:6,ballTimeline:balls,confirmed});
const raw=(id,inning,score)=>({id,inning,score});
test('compares exact overs independently and never copies a score to a missing stage',()=>{
 const a=innings(1,[point('a',36),point('b',60)],{overs:'20.0',runs:170,wickets:6});
 const b=innings(2,[point('a',36)]);
 const rows=inningsAnalysis('T20',[a,b],[raw('a',1,'54/1'),raw('a',2,'50/4'),raw('b',1,'75/2')]);
 assert.deepEqual(rows,[[6,'54/1','50/4'],[10,'75/2',null],[15,null,null],[20,'170/6',null]]);
 assert.deepEqual(inningsAnalysis('ODI',[],[]).map(r=>r[0]),[10,15,20,25,30,35,40,45,50]);
 assert.deepEqual(inningsAnalysis('TEST',[],[]),[]);
});
test('conflicting duplicate and unverified points do not paint results',()=>{
 const a=innings(1,[point('a',36),{...point('b',60),verifiedStage:false}]);
 assert.deepEqual(inningsAnalysis('T20',[a],[raw('a',1,'54/1'),raw('a',1,'53/1'),raw('b',1,'83/2')])[0],[6,null,null]);
 assert.deepEqual(inningsAnalysis('T20',[a],[raw('b',1,'83/2')])[1],[10,null,null]);
});
test('seeds first view, plays only unseen balls, and resets across fixtures',()=>{
 const a=ballUpdate(null,'m','1:a');assert.equal(a.play,false);
 const b=ballUpdate(a,'m','1:b');assert.equal(b.play,true);
 const c=ballUpdate(b,'m','1:a');assert.equal(c.play,false);
 assert.equal(ballUpdate(c,'n','1:a').play,false);
});
