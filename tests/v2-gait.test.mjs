import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as motion from '../public/shb/sh-movement-v2.mjs';
test('a planted foot stays at the same world point while the root moves forward',()=>{
 const len=1.48,d=.18,step=.05;
 let a=motion.sampleFoot(d,len),b=motion.sampleFoot(d+step,len);
 assert.equal(a.lift,0);assert.equal(b.lift,0);
 assert.ok(Math.abs(d+a.forward-(d+step+b.forward))<1e-8);
});
test('swing foot lifts and advances relative to the moving body',()=>{
 const a=motion.sampleFoot(1.48*.66,1.48),b=motion.sampleFoot(1.48*.88,1.48);
 assert.ok(a.lift>0&&b.lift>0);
 assert.ok(b.forward>a.forward);
});
test('keeper only reaches near a live ball; idle glove pose is not a catch pose',()=>{
 assert.equal(motion.keeperReach('idle','wait',false,.4),false);
 assert.equal(motion.keeperReach('delivery','set',false,5),false);
 assert.equal(motion.keeperReach('delivery','set',true,.6),false);
 assert.equal(motion.keeperReach('delivery','set',false,.8),true);
});
test('V2 gait helpers feed the real player poses without changing the V1 path',()=>{
 const game=readFileSync(new URL('../public/shb/game.html',import.meta.url),'utf8');
 assert.match(game,/movementV2\.sampleFoot/); assert.match(game,/movementV2\.keeperReach/);
 assert.match(game,/movementV2\.drawPreparedWicket/);
 assert.match(game,/MOVEMENT_V2\?[^\n]+runPose/);
});
