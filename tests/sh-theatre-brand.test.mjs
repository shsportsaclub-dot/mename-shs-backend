import {test} from 'node:test';
import assert from 'node:assert/strict';
const g=await import('../public/virtual-next/groom.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
const s=await import('../public/virtual-next/stadium-marks.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('uncovered illustrated athletes have distinct head styles; caps and helmets take precedence',()=>{
 assert.equal(typeof g.groomFor,'function');
 assert.equal(g.groomFor('bowler',true,false).style,'tied');
 assert.equal(g.groomFor('keeper',true,false).style,'headband');
 assert.equal(g.groomFor('bowler',false,false).style,'short');
 assert.deepEqual(g.groomFor('keeper',true,true),{style:'covered',pony:0,band:false});
});
test('the board ring faces the ground; its branding is ours rather than a replacement team identity',()=>{
 assert.equal(typeof s.stadiumBoardLayout,'function');
 const board=s.stadiumBoardLayout(16);
 assert.equal(board.length,16);
 assert.ok(board.every(b=>Math.abs(Math.hypot(b.x,b.z+10)-73.4)<1e-9&&b.y>0.8));
 assert.ok(board.some(b=>b.z>60));assert.ok(board.some(b=>b.z< -70));
 assert.equal(s.STADIUM_BRAND.primary,'SH SPORTS');
});
