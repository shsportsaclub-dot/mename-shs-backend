import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from '../public/virtual-next/framing.js';
const get=()=>import('../public/virtual-next/ground.js').catch(error=>{
 if(error.code==='ERR_MODULE_NOT_FOUND'&&error.message.includes('/ground.js')) return {};
 throw error;
});
test('ground keeps the playing area clear with spectators by the boundary and fewer mobile instances',async()=>{
 const {perimeterLayout}=await get();
 assert.equal(typeof perimeterLayout,'function');
 const wide=perimeterLayout(false), mobile=perimeterLayout(true);
 assert.deepEqual(perimeterLayout(true),mobile);
 assert.ok(mobile.spectators.length>=400 && wide.spectators.length>mobile.spectators.length);
 assert.ok(mobile.trees.length>=24 && wide.trees.length>mobile.trees.length);
 for (const g of [wide,mobile]) {
  assert.ok(g.spectators.every(o=>Math.hypot(o.x,o.z+10)>74 && Math.hypot(o.x,o.z+10)<80));
  assert.ok(g.trees.every(o=>Math.hypot(o.x,o.z+10)>81));
  assert.ok(new Set(g.spectators.map(o=>o.h.toFixed(2))).size>10);
 }
});
test('daylight, dusk and night keep the grass visible without pretending missing data confirms night',async()=>{
 const {lightPreset}=await get();
 assert.equal(typeof lightPreset,'function');
 const day=lightPreset('day'), dusk=lightPreset('dusk'), night=lightPreset('night'), unknown=lightPreset('unknown');
 assert.ok(day.solar>dusk.solar && dusk.solar>night.solar);
 assert.ok(day.flood<dusk.flood && dusk.flood<night.flood);
 assert.ok(night.flood>1 && night.exposure>.8);
 assert.equal(unknown,day);
 assert.deepEqual(path.BOWLER_VIEW.position,[1.10,4.31,-38.5]);
});
