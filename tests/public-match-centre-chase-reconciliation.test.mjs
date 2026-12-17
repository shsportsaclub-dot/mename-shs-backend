import test from 'node:test';
import assert from 'node:assert/strict';
import {chaseMetrics} from '../public/sh-match-centre/chase.mjs';

function fixture(status='MI Emirates need 102 runs in 56 balls'){
 const a={inning:'Dubai Capitals Inning 1',r:168,w:7,o:20};
 const b={inning:'MI Emirates Inning 2',r:68,w:6,o:10.5};
 const m={id:'ilt20-eliminator',type:'T20',started:true,status,score:[a,b]};
 const j={id:m.id,mi:{status:'Live'},sc:{scorecard:[a,b].map(s=>({inning:s.inning,totals:s}))}};
 const v={format:{key:'T20',ballsPerOver:6,maxOvers:20},scorecard:{}};
 return {m,j,v};
}
test('reconciles a mismatching target and ball count from confirmed scores',()=>{
 const {m,j,v}=fixture();
 const chase=chaseMetrics(m,j,v);
 assert.equal(chase.target,169);
 assert.equal(chase.rrr,'11.02');
 assert.deepEqual(chase.equation,{team:'MI Emirates',needed:101,left:55,calculated:true,corrected:true});
 assert.equal(chase.conflict,null);
});
test('preserves a matching feed equation',()=>{
 const {m,j,v}=fixture('MI Emirates need 101 runs in 55 balls');
 const chase=chaseMetrics(m,j,v);
 assert.equal(chase.target,169);
 assert.equal(chase.rrr,'11.02');
 assert.equal(chase.equation.calculated,undefined);
});
test('fills omitted ball count from verified overs and format',()=>{
 const {m,j,v}=fixture('MI Emirates need 101 runs');
 const chase=chaseMetrics(m,j,v);
 assert.equal(chase.target,169);
 assert.equal(chase.rrr,'11.02');
 assert.equal(chase.equation.left,55);
});
test('does not override a DLS target or infer a revised ball allocation',()=>{
 const {m,j,v}=fixture();
 j.mi.note='DLS target revised';
 assert.equal(chaseMetrics(m,j,v).target,null);
 m.score[1].target=170;
 const chase=chaseMetrics(m,j,v);
 assert.equal(chase.target,170);
 assert.equal(chase.rrr,null);
});
test('does not recalculate from a mismatched chase scorecard',()=>{
 const {m,j,v}=fixture();
 j.sc.scorecard[1].totals={...m.score[1],r:67};
 assert.equal(chaseMetrics(m,j,v).target,null);
});
test('a completed match never shows a live required rate',()=>{
 const {m,j,v}=fixture();
 m.ended=true;
 assert.equal(chaseMetrics(m,j,v).rrr,null);
});
