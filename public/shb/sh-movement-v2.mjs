// Visual interpolation only. Never changes the scorer's outcome.
export const LEG=3.05, TURN=.32;
export const runDuration=n=>n*LEG+(n-1)*TURN;
export function sampleRun(time,n,from,to){
 const t=Math.max(0,time), done=t>=runDuration(n), segment=LEG+TURN;
 const leg=Math.min(n-1,Math.floor(t/segment)), clock=t-leg*segment;
 const a=leg%2?to:from,b=leg%2?from:to;
 const u=Math.min(1,clock/LEG), turning=!done&&leg<n-1&&clock>=LEG;
 const easing=u*u*(3-2*u), yaw=b>a?0:Math.PI;
 return {z:u===1?b:a+(b-a)*easing, speed:done||turning?0:Math.abs(b-a)*6*u*(1-u)/LEG,
   u,leg,turning,yaw:turning?yaw+Math.PI*((clock-LEG)/TURN):yaw,
   moving:t>0&&!done&&!turning, grounding:done||turning?0:Math.max(0,1-Math.abs(u-.9)/.10)};
}
export function stride(distance,speed,cap,dt){
 if(distance<=.02||dt<=0)return {speed:0,step:0};
 const target=Math.min(cap,Math.sqrt(2*8*distance));
 const next=Math.max(0,speed+Math.max(-8*dt,Math.min(6.5*dt,target-speed)));
 return {speed:next,step:Math.min(distance,next*dt)};
}
export function interceptTime(distance,cap){
 if(distance<=0)return 0;
 if(cap<=0)return Infinity;
 const accelerate=6.5, transition=cap*cap/(2*accelerate);
 return distance<=transition?Math.sqrt(2*distance/accelerate):cap/accelerate+(distance-transition)/cap;
}
