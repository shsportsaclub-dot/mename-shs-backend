import test from 'node:test';
import assert from 'node:assert/strict';
import {equipmentFit,shinMount,keeperStage,keeperFrames,receiveProgress,chooseCloseup,battingHand,mirrorBatPose}
  from '../public/vendor/sh-pro3d.js';
const T=await import(process.env.SH_PRO_THREE||'three');
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
test('bounds model-specific fit and defaults malformed calibration',()=>{
 assert.deepEqual(equipmentFit({padWidth:2,padDepth:-2,padFront:NaN,helmetLift:.012}),{
  padWidth:1.18,padDepth:.88,padFront:0,padLift:0,helmetScale:1,helmetLift:.012,helmetDepth:0
 });
 assert.equal(equipmentFit(null).padWidth,1);
 assert.equal(equipmentFit({padWidth:'1.10'}).padWidth,1);
});
test('shin mount measures from both joints and does not flip when bones bend or point along the forward hint',()=>{
 const k=V(0,.46,0),a=V(.07,.01,.18),f=V(0,0,1);
 const p=shinMount(T,k,a,f,equipmentFit(),1,false);
 assert.ok(V(0,1,0).applyQuaternion(p.rotation).dot(k.clone().sub(a).normalize())>.9999);
 assert.ok(V(0,0,1).applyQuaternion(p.rotation).dot(f)>.75);
 assert.ok(p.position.distanceTo(k.clone().lerp(a,.5))<.060);
 const axis=k.clone().sub(a).normalize();
 const center=p.position.clone().sub(a).dot(axis);
 assert.ok(Math.abs(center-.29*p.scale.y-.014)<1e-8);
 assert.ok(Math.abs(center+.31*p.scale.y-k.distanceTo(a)-.040)<1e-8);
 const p2=shinMount(T,V(0,.3,0),V(0,.3,-.4),f,equipmentFit(),1,true);
 assert.ok(p2.rotation.toArray().every(Number.isFinite));
 const center2=p2.position.z+.4;
 assert.ok(Math.abs(center2-.29*p2.scale.y-.025)<1e-8);
 assert.ok(Math.abs(center2+.31*p2.scale.y-.4-.018)<1e-8);
});
test('keeper cannot secure before capture, and opens towards an oncoming ball',()=>{
 assert.equal(keeperStage(false,true,.22),'receive');
 assert.equal(keeperStage(false,false,0),'ready');
 assert.equal(keeperStage(true,false,0),'secure');
 assert.equal(receiveProgress(-1),0);
 assert.equal(receiveProgress(0),0);
 assert.equal(receiveProgress(.22),1);
 const c=V(.1,.8,1),f=V(0,0,-1),lr=V(1,0,0);
 const ready=keeperFrames(T,c,f,lr,'ready'),secure=keeperFrames(T,c,f,lr,'secure');
 assert.ok(ready.l.pocket.distanceTo(ready.r.pocket)>secure.l.pocket.distanceTo(secure.r.pocket));
 assert.ok(V(0,0,-1).applyQuaternion(secure.l.rotation).dot(f)>.99);
 assert.ok(secure.l.wrist.clone().add(V(0,.08,-.038).applyQuaternion(secure.l.rotation)).distanceTo(secure.l.pocket)<1e-8);
});
test('close-up avoids the arm blocking face instead of keeping the preferred angle',()=>{
 const face=V(0,1.6,0),hand=V(.25,1.05,.05);
 const q=chooseCloseup(T,face,hand,[[V(-.12,1.57,1),V(.12,1.6,1)]],[
  {id:'front',pos:V(0,1.6,4)},{id:'threeQuarter',pos:V(3,1.7,3)},{id:'side',pos:V(5,1.8,0)}]);
 assert.equal(q.id,'threeQuarter');
 assert.equal(q.faceBlocked,false);
});
test('left batting mirrors exact handedness, grip and stance, without mutating author pose',()=>{
 assert.equal(battingHand('Left-hand bat'),'left');
 assert.equal(battingHand('Left-arm orthodox'),'right');
 assert.equal(battingHand('right'),'right');
 const a={pelvis:V(-.5,1,0),footL:V(-.7,0,-1),footR:V(-.4,0,-.5),grip:V(-.3,1,-1),q:new T.Quaternion().setFromAxisAngle(V(0,1,0),.24),lean:.3,side:.2,twist:.3,yaw:.7,liftL:.03,liftR:0};
 const b=mirrorBatPose(T,a);assert.equal(b.footR.x,.7);assert.equal(b.grip.x,.3);assert.equal(b.liftR,.03);assert.equal(b.yaw,-.7);
 assert.equal(a.grip.x,-.3); assert.ok(mirrorBatPose(T,b).q.angleTo(a.q)<1e-7);
});
test('keeper mitt tilt follows the forearm and keeps the catch pocket fixed',()=>{
 const centre=V(.01,1.1,.4), f=V(0,0,1), lateral=V(1,0,0);
 const stock=keeperFrames(T,centre,f,lateral,'receive');
 const direction=V(.15,-.25,.95).normalize();
 const assisted=keeperFrames(T,centre,f,lateral,'receive',{reach:1,closure:0,forearms:{l:direction,r:direction}});
 const wristAngle=q=>V(0,1,0).applyQuaternion(q).angleTo(direction);
 assert.ok(wristAngle(assisted.l.rotation)<wristAngle(stock.l.rotation)-.4);
 assert.ok(assisted.l.pocket.distanceTo(stock.l.pocket)<1e-8);
 assert.ok(assisted.l.wrist.clone().add(V(0,.08,-.038).applyQuaternion(assisted.l.rotation)).distanceTo(assisted.l.pocket)<1e-8);
 const a=keeperFrames(T,centre,f,lateral,'ready',{reach:0,closure:0});
 const b=keeperFrames(T,centre,f,lateral,'receive',{reach:0,closure:0});
 const c=keeperFrames(T,centre,f,lateral,'secure',{reach:1,closure:0});
 assert.ok(a.l.pocket.distanceTo(b.l.pocket)<1e-8);
 assert.ok(c.l.pocket.distanceTo(stock.l.pocket)<1e-8);
});
test('keeper carry releases smoothly and settles without retaining the catch pose',async()=>{
 const {keeperRecovery,keeperPalmRoll}=await import('../public/vendor/sh-pro3d.js');
 assert.equal(keeperRecovery(0),1);
 assert.ok(keeperRecovery(.19)>.45&&keeperRecovery(.19)<.55);
 assert.equal(keeperRecovery(.38),0);
 assert.equal(keeperRecovery(.70),0);
 assert.equal(keeperPalmRoll(1,0),0);
 assert.ok(keeperPalmRoll(1,1)>.25);
 assert.ok(keeperPalmRoll(0,0)<0);
});

test('fielders relax between balls and prepare at the delivery, with a gradual return', async()=>{
 const {fieldAlertness,fieldStanceShape}=await import('../public/vendor/sh-pro3d.js');
 assert.equal(fieldAlertness('idle','k',false),0);
 assert.equal(fieldAlertness('dead','c',false),0);
 assert.equal(fieldAlertness('runup','k',false),0);
 assert.equal(fieldAlertness('runup','k',true),1);
 assert.ok(fieldAlertness('delivery','c',false)>fieldAlertness('delivery',null,false));
 const a=fieldStanceShape(0,.7),b=fieldStanceShape(1,.7),c=fieldStanceShape(.5,.7);
 assert.ok(a.hipDrop<.025&&b.hipDrop>.25&&a.hipDrop<c.hipDrop&&c.hipDrop<b.hipDrop);
 assert.ok(a.width<b.width&&a.lean<c.lean);
});
