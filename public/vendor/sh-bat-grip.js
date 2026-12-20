// Scoring Heroes: original two-hand grip reference for the spectator rig.
// A glove's measuring point is the centre of its finger channel, not the wrist.
export const BAT_GRIP_CHANNEL=Object.freeze([0,.053,-.029]);

export function fitBatGrip(T,bat,gripPoint,elbow,side){
 const axis=new T.Vector3(0,side==='l'?1:-1,0).applyQuaternion(bat.quaternion);
 const approach=gripPoint.clone().sub(elbow);
 approach.addScaledVector(axis,-approach.dot(axis));
 if(approach.lengthSq()<1e-7)approach.set(0,0,side==='l'?1:-1).applyQuaternion(bat.quaternion);
 approach.normalize();
 const dorsal=new T.Vector3().crossVectors(axis,approach).normalize();
 const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axis,approach,dorsal));
 const wristTarget=gripPoint.clone().sub(new T.Vector3(...BAT_GRIP_CHANNEL).applyQuaternion(rotation));
 return {rotation,wristTarget};
}
