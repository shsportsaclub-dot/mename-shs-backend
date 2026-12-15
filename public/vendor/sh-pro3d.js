// Original Scoring Heroes fit and shot geometry. The engine owns the ball and match result.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const ramp=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
export function equipmentFit(input){
 const read=(k,def,a,b)=>Number.isFinite(input?.[k])?clamp(input[k],a,b):def;
 return {
  padWidth:read('padWidth',1,.88,1.18),padDepth:read('padDepth',1,.88,1.20),
  padFront:read('padFront',0,-.012,.035),padLift:read('padLift',0,-.03,.03),
  helmetScale:read('helmetScale',1,.94,1.16),helmetLift:read('helmetLift',0,-.01,.034),
  helmetDepth:read('helmetDepth',0,-.012,.028)
 };
}
export function shinMount(T,knee,ankle,forward,fit,width,keeper,profile=[-.29,.31]){
 const y=knee.clone().sub(ankle),len=y.length();
 if(len<1e-6)y.set(0,1,0);else y.multiplyScalar(1/len);
 const z=forward.clone().addScaledVector(y,-forward.dot(y));
 if(z.lengthSq()<1e-8){
  z.set(0,0,1).addScaledVector(y,-y.z);
  if(z.lengthSq()<1e-8)z.set(1,0,0).addScaledVector(y,-y.x);
 }
 z.normalize();
 const x=new T.Vector3().crossVectors(y,z);
 const [low,high]=profile;
 // Keep the bottom off the moving boot, with a little coverage above the knee.
 const bottom=Math.min(len*.15,keeper?.025:.014),top=keeper?.018:.040;
 const height=Math.max(0,len+top-bottom)/(high-low);
 const depth=(keeper?.9:1)*width*fit.padDepth;
 return {
  position:ankle.clone().addScaledVector(y,bottom-low*height+fit.padLift).addScaledVector(z,.05*depth+.002+fit.padFront),
  scale:new T.Vector3((keeper?.82:1)*width*fit.padWidth,height,depth),
  rotation:new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z))
 };
}

export const keeperStage=(caught,approaching)=>caught?'secure':approaching?'receive':'ready';
export const receiveProgress=elapsed=>ramp(elapsed/.22);
export const keeperRecovery=elapsed=>1-ramp(elapsed/.38);
export const keeperPalmRoll=(reach,closure)=>-.17*(1-clamp(reach,0,1))+.34*clamp(closure,0,1);
export function keeperFrames(T,centre,front,lateral,stage,motion){
 const z=front.clone().negate().normalize(),vertical=new T.Vector3(0,1,0);
 const reach=motion?clamp(motion.reach,0,1):stage==='ready'?0:1;
 const close=motion?clamp(motion.closure,0,1):stage==='secure'?1:0;
 const sep=.115-.053*reach-.014*close;
 return Object.fromEntries([['l',1],['r',-1]].map(([side,sign])=>{
  const y=vertical.clone().addScaledVector(lateral,-sign*(.15+.13*close));
  y.addScaledVector(z,-y.dot(z)).normalize();
  const x=new T.Vector3().crossVectors(y,z);
  const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
  const axis=motion?.forearms?.[side];
  if(axis?.lengthSq()>1e-8){
   // The mitt's finger axis should extend the forearm, not stay world-up as the elbow bends.
   // Swing the authored orientation without adding an arbitrary roll around the wrist.
   const from=new T.Vector3(0,1,0).applyQuaternion(rotation),to=axis.clone().normalize();
   const bend=from.angleTo(to);
   if(bend>1e-5){
    const swing=new T.Quaternion().setFromUnitVectors(from,to);
    swing.slerp(new T.Quaternion(),1-Math.min(1,Math.max(0,bend-(.43+.10*reach-.12*close))/bend));
    rotation.premultiply(swing);
   }
  }
  // Turn the palms through the catch and return them to an open resting angle.
  // Twisting around the finger axis preserves the forearm-driven wrist bend.
  if(motion)rotation.multiply(new T.Quaternion().setFromAxisAngle(vertical,sign*keeperPalmRoll(reach,close)));
  const pocket=centre.clone().addScaledVector(lateral,sign*sep);
  return [side,{pocket,rotation,wrist:pocket.clone().sub(new T.Vector3(0,.08,-.038).applyQuaternion(rotation))}];
 }));
}

function obstruction(T,eye,target,limbs,radius){
 const ray=target.clone().sub(eye),length=ray.length();
 if(length<.1)return 0;
 ray.multiplyScalar(1/length);
 let worst=0;
 for(const [a,b] of limbs){
  // Closest point between the finite eye ray and the bone segment.
  const d=b.clone().sub(a),o=a.clone().sub(eye),q=d.dot(ray);
  const den=d.lengthSq()-q*q;
  const u=den>1e-9?clamp((o.dot(ray)*q-o.dot(d))/den,0,1):.5;
  const p=o.addScaledVector(d,u),along=p.dot(ray);
  if(along<=0||along>=length-.018)continue;
  const gap=p.addScaledVector(ray,-along).length();
  // A near-camera limb covers more of the feature.
  const projected=radius+.04*(1-along/length);
  worst=Math.max(worst,1-gap/projected);
 }
 return worst;
}
export function chooseCloseup(T,face,grip,limbs,views){
 let best=null;
 for(const view of views){
  const f=obstruction(T,view.pos,face,limbs,.074);
  const h=grip?obstruction(T,view.pos,grip,limbs,.058):0;
  const rating=6*f+1.5*h+(view.penalty||0);
  if(!best||rating<best.rating-1e-8)best={...view,rating,faceBlocked:f>0,gripBlocked:h>0};
 }
 return best;
}

export function battingHand(value){
 return /^(left(?:[ -]?hand(?:ed)?(?:[ -]+bat(?:ter|sman|ting)?)?)?|lhb)$/i.test(typeof value==='string'?value.trim():'')?'left':'right';
}
export function mirrorBatPose(T,p){
 const flip=v=>new T.Vector3(-v.x,v.y,v.z);
 return {...p,pelvis:flip(p.pelvis),grip:flip(p.grip),q:new T.Quaternion(p.q.x,-p.q.y,-p.q.z,p.q.w),
  footL:flip(p.footR),footR:flip(p.footL),liftL:p.liftR,liftR:p.liftL,
  yaw:-p.yaw,twist:-p.twist,side:-(p.side||0)};
}

export function fieldAlertness(phase,kind,deliveryImminent){
 if(phase!=='delivery'&&phase!=='hit'&&!(phase==='runup'&&deliveryImminent))return 0;
 return kind==='k'?1:kind==='c'?.65:.32;
}
export function fieldStanceShape(alert,phase){
 const a=clamp(alert,0,1), wave=Math.sin(phase);
 return {hipDrop:.008+.003*(1+Math.cos(phase*1.9))+.35*a,width:.114+.10*a,
  weight:.014*wave*(1-.55*a),stagger:.019*wave*(1-a),lean:.012*Math.cos(phase)+.66*a,
  shoulder:.022*wave*(1-a)};
}
