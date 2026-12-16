import test from 'node:test';
import assert from 'node:assert/strict';
import { mappedDelivery, providerDelivery, messageForFixture, rehearsalDeliveries, scoreLine } from '../public/shb/js/human-mode/session.mjs';
import { planTake } from '../public/shb/js/human-mode/take.mjs';

test('independent six legal deliveries have one immutable rehearsal lineage and varied dots', () => {
  const items = rehearsalDeliveries('reference');
  assert.deepEqual(items.map(e=>e.runs),[6,6,0,0,0,0]);
  assert.deepEqual(items.map(e=>e.scoreAfter.legalBalls),[1,2,3,4,5,6]);
  assert.equal(new Set(items.map(x=>x.eventId)).size,6);
  const takes=items.map(e=>planTake(mappedDelivery(e,{review:true}),{mode:'REHEARSAL'}));
  assert.deepEqual(takes.slice(2).map(t=>t.cues.find(c=>c.phase==='contact'||c.actor==='striker'&&c.phase==='ready')?.action??'leave'),['forward-defence','leave','cut-shot','withdraw']);
  assert.ok(takes[0].cues.some(c=>c.action==='track-over-rope'));
  assert.equal(takes[0].mode,'REHEARSAL');
});
test('explicit no-ball and six coexist without counting a legal ball', () => {
  const e=rehearsalDeliveries('variations').find(e=>e.extras?.noBall);
  assert.equal(e.runs,7); assert.equal(e.legalDelivery,false); assert.equal(scoreLine(e),'No ball · Six');
  const take=planTake(mappedDelivery(e,{review:true}),{mode:'REHEARSAL'});
  assert.ok(take.cues.some(c=>c.action==='track-over-rope'));
});
test('raw feed never infers shots, boundary, wicket subtype or ordering from raw runs', () => {
  const e=providerDelivery('abc',{id:'provider-1',inning:1,over:0,ball:1,runs:4});
  assert.equal(e.boundary,null);assert.equal(e.sequence,null);assert.equal(e.legalDelivery,null);
  assert.equal(providerDelivery('abc',{inning:1,runs:6}),null);
  assert.equal(planTake(mappedDelivery(e),{mode:'LIVE'}).coverage,'score-only');
});
test('bridge requires expected source + origin + exact fixture + valid envelope', () => {
  const parent={}, origin='https://sh.test', matchId='abc';
  const delivery={matchId,inningsId:'1',eventId:'one',runs:0};
  const event={source:parent,origin,data:{shHuman:'delivery',version:1,event:delivery}};
  assert.equal(messageForFixture(event,{parent,origin,matchId})?.eventId,'one');
  assert.equal(messageForFixture({...event,source:{}},{parent,origin,matchId}),null);
  assert.equal(messageForFixture({...event,origin:'https://else.test'},{parent,origin,matchId}),null);
  assert.equal(messageForFixture(event,{parent,origin,matchId:'different'}),null);
});

test('rehearsal single shows pickup, throw, receipt, then score', () => {
  const event=rehearsalDeliveries('variations')[0];
  const cues=planTake(mappedDelivery(event,{review:true}),{mode:'REHEARSAL'}).cues;
  const phases=['contact','chase','pickup','throw','receive','score'];
  const times=phases.map(phase=>cues.find(c=>c.phase===phase)?.atMs);
  assert.ok(times.every(Number.isFinite), JSON.stringify(times));
  assert.ok(times.every((t,i)=>i===0||t>times[i-1]));
});
