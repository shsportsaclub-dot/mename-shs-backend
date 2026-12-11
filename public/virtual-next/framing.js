// Independent visual staging. A different crop must never choose the delivery outcome.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const PLAYER_VIEW=Object.freeze({position:Object.freeze([1.22,1.56,-4.58]),target:Object.freeze([.55,.99,-.94]),fov:31});
export const BOWLER_VIEW=Object.freeze({position:Object.freeze([1.10,4.31,-38.5]),target:Object.freeze([-.19,.98,-7.8])});
export function fitLens(deg,aspect,{horizontal=10.75}={}){
 const ratio=clamp(Number.isFinite(aspect)?aspect:16/9,.36,3.5);
 return Math.max(deg,Math.atan(Math.tan(horizontal*Math.PI/360)/ratio)*360/Math.PI);
}
export function deliveryFov(aspect,amount){
 const u=clamp(Number.isFinite(amount)?amount:0,0,1);
 return fitLens(27.5-13.7*u,aspect);
}
// Hysteresis avoids LOD popping as a close view glides past the transition.
export function presentationDetail(light,distance,wasHigh=false){
 return !light||distance<(wasHigh?12.0:8.8)?1:0;
}
