import assert from 'node:assert/strict';
import test from 'node:test';
import {fanMotion,portraitFov} from '../public/shb/sh-broadcast-v22.mjs';
test('crowd reacts with distinct timing instead of rising as one',()=>{
 const sample=(seed,seconds)=>fanMotion(seed,0,1,seconds,seconds);
 assert.equal(sample(0.8,.1).rise,0);
 assert.ok(sample(0.1,.7).rise>0);
 assert.notEqual(sample(0.1,.7).armL,sample(0.1,.7).armR);
 assert.equal(fanMotion(.5,1,0,4,4).rise,0);
});
test('manual shots widen on portrait without cropping their focus',()=>{
 assert.ok(portraitFov(39,.55)>portraitFov(39,1.6));
 assert.ok(portraitFov(39,.25)<=85);
});
