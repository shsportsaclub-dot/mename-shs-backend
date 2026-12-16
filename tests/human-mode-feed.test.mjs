import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBallEvent,createEventFeed} from '../public/shb/js/human-mode/feed.mjs';
const base={matchId:'m1',inningsId:1};
const ball=(sequence,other={})=>({...base,eventId:'e'+sequence,sequence,...other});
test('normalization preserves simultaneous fields and unknowns; does not float-parse over.ball',()=>{
  const e=normalizeBallEvent(ball(1,{over:0,ball:1,runs:4,batRuns:4,boundary:'four',extras:{noBall:1},dismissal:{kind:'run-out',playerId:'p3'}}));
  assert.equal(e.runs,4); assert.equal(e.boundary,'four'); assert.equal(e.extras.noBall,1); assert.equal(e.dismissal.kind,'run-out');
  assert.equal(e.batterId,null); assert.equal(e.legalDelivery,null);
  assert.ok(Object.isFrozen(e)&&Object.isFrozen(e.extras)&&Object.isFrozen(e.dismissal));
  assert.equal(normalizeBallEvent(ball(1,{sequence:'1.1'})).sequence,null);
  assert.equal(normalizeBallEvent({}),null);
});
test('gaps buffer until a contiguous ready sequence is possible',()=>{
 const f=createEventFeed(base);
 assert.equal(f.ingest(ball(3)).status,'gap');
 assert.deepEqual(f.ingest(ball(1)).ready.map(x=>x.sequence),[1]);
 assert.deepEqual(f.ingest(ball(2)).ready.map(x=>x.sequence),[2,3]);
 assert.equal(f.ingest(ball(3)).status,'duplicate');
});
test('corrections never requeue historical events; stale/conflicting revisions are not accepted',()=>{
 const f=createEventFeed(base);
 f.ingest(ball(1,{revision:1,runs:1}));
 assert.equal(f.ingest(ball(1,{revision:1,runs:2})).status,'unordered');
 const next=f.ingest(ball(1,{revision:2,runs:2}));
 assert.equal(next.status,'correction');assert.equal(next.event.runs,2);assert.deepEqual(next.ready,[]);
 assert.equal(f.ingest(ball(1,{revision:1,runs:1})).status,'duplicate');
 assert.equal(f.ingest(ball(1,{eventId:'different'})).status,'unordered');
 assert.equal(f.ingest(ball(2,{eventId:'e1',revision:3})).status,'unordered');
});
test('pending event correction replaces only the buffered revision',()=>{
 const f=createEventFeed(base);
 f.ingest(ball(2,{runs:0}));
 const c=f.ingest(ball(2,{revision:1,runs:1}));
 assert.equal(c.status,'correction');assert.deepEqual(c.ready,[]);
 assert.deepEqual(f.ingest(ball(1)).ready.map(x=>x.runs),[null,1]);
});
test('malformed, wrong fixture and unordered deliveries cannot advance feed',()=>{
 const f=createEventFeed(base);
 assert.equal(f.ingest({}).status,'invalid');
 assert.equal(f.ingest(ball(1,{matchId:'m2'})).status,'wrong-fixture');
 assert.equal(f.ingest(ball(1,{inningsId:2})).status,'wrong-fixture');
 assert.equal(f.ingest(ball(1,{sequence:null,over:0,ball:1})).status,'unordered');
 assert.equal(f.ingest(ball(1)).status,'accepted');
});
