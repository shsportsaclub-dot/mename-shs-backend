import test from 'node:test';
import assert from 'node:assert/strict';
import {tossPortraitEligible,tossPortraitFov,tossPortraitModels,readConfirmedToss} from '../public/vendor/shtoss-closeup.js';
const teams=[{name:'India'},{name:'Bangladesh'}];
const input={matchId:'fixture-1',requestId:'fixture-1',match:{id:'fixture-1',teams,score:[],ended:false},info:{tossWinner:'India',tossChoice:'bat',score:[]},innings:[],balls:[]};
test('3D toss requires fixture, two distinct teams, winner and confirmed decision',()=>{
  assert.equal(tossPortraitEligible(input),true);
  for(const x of [
    {requestId:'old-id'}, {match:{...input.match,id:'other-fixture'}}, {match:{...input.match,ended:true}}, {match:{...input.match,teams:[teams[0],teams[0]]}}, {match:{...input.match,teams:[teams[0]]}}, {info:{...input.info,tossWinner:'Australia'}}, {info:{...input.info,tossChoice:null}},
  ]) assert.equal(tossPortraitEligible({...input,...x}),false);
});
test('any delivery, runs, extra, wicket or later innings gives the ball back to live view',()=>{
  for(const x of [
    {innings:[{totals:{o:0.1}}]}, {innings:[{totals:{o:0,r:1}}]}, {innings:[{totals:{w:1}}]},
    {match:{...input.match,score:[{o:0.1}]}}, {info:{...input.info,score:[{o:0.1}]}},
    {innings:[{totals:{o:0}},{totals:{o:0}}]}, {balls:[{runs:0,wide:true}]},
  ]) assert.equal(tossPortraitEligible({...input,...x}),false);
  assert.equal(tossPortraitEligible({...input,innings:[{totals:{o:0,r:0,w:0}}]}),true);
});
test('uses two genuinely different human models and widens the frame on a phone',()=>{
  assert.deepEqual(tossPortraitModels(3),[1,2]);
  assert.deepEqual(tossPortraitModels(2),[0,1]);
  assert.equal(tossPortraitModels(1),null);
  assert.ok(tossPortraitFov(1.1)>tossPortraitFov(16/9));
  assert.ok(tossPortraitFov(.55)<=65);
});
test('confirmed toss is recovered from exact scorefeed text, without inventing a winner',()=>{
  const state={...input.match,teams:[{name:'India',short:'IND'}, {name:'Bangladesh',short:'BAN'}]};
  assert.deepEqual(readConfirmedToss({...state,status:'BAN opted to field'},{}),{winner:'Bangladesh',choice:'bowl'});
  assert.deepEqual(readConfirmedToss({...state,status:'India won the toss and elected to bat first.'},{}),{winner:'India',choice:'bat'});
  assert.equal(readConfirmedToss({...state,status:'India need 44 runs'},{}),null);
  assert.equal(readConfirmedToss({...state,status:'Sri Lanka opted to field'},{}),null);
  assert.equal(readConfirmedToss({...state,status:'India might choose to bat'},{}),null);
  assert.deepEqual(readConfirmedToss(state,{tossWinner:'IND',tossChoice:'bat'}),{winner:'India',choice:'bat'});
});
