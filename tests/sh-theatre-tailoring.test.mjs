import test from 'node:test';
import assert from 'node:assert/strict';
const mod=await import('../public/virtual-next/tailoring.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('shapes only fitted clothing zones: takes puff out of the deltoid without flattening the whole chest',()=>{
 assert.equal(typeof mod.tailoringAt,'function');
 const shoulder=mod.tailoringAt(.244,1.458),core=mod.tailoringAt(.05,1.30);
 assert.ok(shoulder.x<.72&&shoulder.y<.69&&shoulder.z<.84);
 assert.ok(core.x>.94&&core.y>.94&&core.z>.93);
 assert.deepEqual(shoulder,mod.tailoringAt(-.244,1.458));
 assert.deepEqual(mod.tailoringAt(.05,1.72),{x:1,y:1,z:1});
});
test('softens the jersey hem but retains trouser ease and leg folds',()=>{
 assert.equal(typeof mod.tailoringAt,'function');
 const hem=mod.tailoringAt(.115,1.015),knee=mod.tailoringAt(.11,.50);
 assert.ok(hem.x<.85&&hem.z<.85);
 assert.ok(knee.x>.91&&knee.y>.94&&knee.z>.94);
 assert.deepEqual(mod.tailoringAt(.66,1.445),{x:1,y:1,z:1});
});
test('tailoring stores an independent relative position and normal profile without touching the source rig',async()=>{
 const T=await import('../public/vendor/three.module.js');
 const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([.244,1.458,.08,.05,1.72,.11],3));
 g.morphAttributes.position=[new T.Float32BufferAttribute([1,2,3,1,1,1],3),new T.Float32BufferAttribute([1,1,1,1,1,1],3)];
 g.morphAttributes.normal=[new T.Float32BufferAttribute([1,1,1,1,1,1],3)];
 g.morphTargetsRelative=true;
 const fresh=mod.tailoredGeometry(g,0);
 assert.notEqual(fresh,g);assert.equal(mod.tailoredGeometry(g,0),fresh);
 assert.equal(g.morphAttributes.position[0].getX(0),1);
 assert.ok(fresh.morphAttributes.position[0].getX(0)<.72);
 assert.equal(fresh.morphAttributes.position[0].getX(1),1);
 assert.deepEqual([...fresh.morphAttributes.position[1].array],[1,1,1,1,1,1]);
 assert.equal(mod.tailoredGeometry(g,-1),g);
});
test('the collar has millimetres of fabric relief and does not alter the face or back',()=>{
 assert.equal(typeof mod.collarRelief,'function');
 assert.ok(mod.collarRelief(.065,1.516,.125)>.004);
 assert.equal(mod.collarRelief(.065,1.516,-.125),0);
 assert.equal(mod.collarRelief(.065,1.63,.125),0);
 assert.equal(mod.collarRelief(.28,1.516,.125),0);
});
