import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchClothFit,matchClothRelief,matchTrouserHex} from '../public/vendor/shmatch-fit.js';
const ref={hem:1.16,top:1.647,side:.344,centerZ:.016};
const axes=[{x:.176,y:1.547,z:.022,dx:1,dy:0,dz:0,length:.279}];
test('drape moves only shirt hem, with room at hips, and leaves the collar alone',()=>{
 const bottom=matchClothFit([.130,1.16,.121],ref,axes,true);
 assert.ok(bottom[1]<1.094&&bottom[1]>1.078);
 assert.ok(bottom[0]>.143);
 assert.deepEqual(matchClothFit([.095,1.623,.049],ref,axes,true),[.095,1.623,.049]);
});
test('take a bound sleeve in slightly at the seam while avoiding post-skin inflation',()=>{
 const top=[.292,1.608,.035],n=matchClothFit(top,ref,axes,false);
 assert.ok(n[1]<top[1]&&top[1]-n[1]<.007);
 assert.equal(n[0],top[0]);
 assert.equal(matchClothRelief('Football shirt',true),0);
 assert.equal(matchClothRelief('Trousers',true),0);
 assert.equal(matchClothRelief('Football shirt',false),.018,'legacy view kept');
});
test('Test trousers use their own white material, no grey/colored tint',()=>{
 assert.equal(matchTrouserHex({id:'test-whites'}),'#f1f0e9');
 assert.equal(matchTrouserHex({id:'other'}),null);
});
