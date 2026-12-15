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

// Distance-driven stance: moving pelvis + backward local target = locked sole.
// Swing returns the unloaded foot forwards with lift, rather than reversing that phase.
const STANCE=.56;
export function sampleFoot(distance,strideLength,offset=0){
 const p=((distance/strideLength+offset)%1+1)%1, edge=.5*STANCE*strideLength;
 if(p<STANCE)return {forward:edge-p*strideLength,lift:0};
 const u=(p-STANCE)/(1-STANCE), blend=u*u*(3-2*u);
 return {forward:-edge+2*edge*blend,lift:.17*Math.sin(Math.PI*u)};
}

export function keeperReach(phase,state,held,distance){
 return !held && state!=='run' && (phase==='delivery'||phase==='hit') && distance<1.45;
}

// A prepared strip with faint lengthwise grass, not a new pitch or venue.
export function drawPreparedWicket(ctx,w,h){
 let seed=103;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const bed=ctx.createLinearGradient(0,0,w,0);
 for(const [offset,color] of [[0,'#a19a76'],[.14,'#b9b18d'],[.49,'#bdb593'],[.86,'#b8af8c'],[1,'#a69d76']])bed.addColorStop(offset,color);
 ctx.fillStyle=bed;ctx.fillRect(0,0,w,h);
 for(let i=0;i<5600;i++){
  const x=random()*w,y=random()*h;
  ctx.fillStyle=i%3===0?'rgba(82,93,48,.11)':i%2?'rgba(104,101,74,.07)':'rgba(219,211,174,.11)';
  ctx.fillRect(x,y,.4+random()*.65,1.1+random()*4.2);
 }
}
