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

test('athletic sleeve trims the mid sleeve without moving the cuff edge or collar',()=>{
 const top=[.299,1.61,.035], regular=matchClothFit(top,ref,axes,false);
 const athletic=matchClothFit(top,ref,axes,false,'standard',true);
 assert.ok(regular[1]-athletic[1]>.003 && top[1]-athletic[1]<.013);
 const cuff=[.399,1.601,.028], collar=[.095,1.623,.049];
 assert.deepEqual(matchClothFit(cuff,ref,axes,false,'standard',true),cuff);
 assert.deepEqual(matchClothFit(collar,ref,axes,true,'standard',true),collar);
});
test('keeper cut reduces sleeve bulk and keeps trouser clearance under the pads',async()=>{
 const {keeperClothAllowance}=await import('../public/vendor/shmatch-fit.js');
 assert.deepEqual(keeperClothAllowance(true,true),{ease: .72,fold: .56,hem: .003});
 assert.deepEqual(keeperClothAllowance(true,false),{ease: .54,fold: .50,hem: 0});
 assert.deepEqual(keeperClothAllowance(false,true),{ease: 1,fold: 1,hem: .004});
 const hem=[.130,1.16,.121];
 const cut=matchClothFit(hem,ref,axes,true,'keeper-flex',true);
 assert.ok(cut[1]<hem[1]-.025&&cut[1]>hem[1]-.05);
 assert.equal(matchTrouserHex({id:'test-whites'}),'#f1f0e9');
});
