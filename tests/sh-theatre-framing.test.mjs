import assert from 'node:assert/strict';
import test from 'node:test';
const f=await import('../public/virtual-next/framing.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('shorter delivery framing enlarges the striker but never abandons the end-on camera',()=>{
 assert.equal(typeof f.deliveryFov,'function');
 for(const aspect of [16/9,.79,9/16]){
  const early=f.deliveryFov(aspect,0),release=f.deliveryFov(aspect,1);
  assert.ok(early>release, `${aspect}`);
  assert.ok(release<=19.5, `${aspect} ${release}`);
  const original=2*Math.tan(Math.PI*19.2/360),revised=2*Math.tan(Math.PI*release/360);
  if(aspect>=.79)assert.ok(original/revised>1.25);
 }
});
test('mobile keeps expensive detail for real close-up, with stable thresholds',()=>{
 assert.equal(typeof f.presentationDetail,'function');
 assert.equal(f.presentationDetail(true,16,false),0);
 assert.equal(f.presentationDetail(true,4.8,false),1);
 assert.equal(f.presentationDetail(true,9,true),1);
 assert.equal(f.presentationDetail(true,13.5,true),0);
 assert.equal(f.presentationDetail(false,45,false),1);
});
test('player inspection is an optional non-ball camera wholly separate from delivery timing',()=>{
 assert.ok(f.PLAYER_VIEW?.position[2]<-2.5);
 assert.ok(f.PLAYER_VIEW?.target[1]>.9);
 assert.ok(f.PLAYER_VIEW?.fov>=25);
});
