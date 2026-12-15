import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const game=readFileSync(new URL('../public/shb/game.html',import.meta.url),'utf8');
const host=readFileSync(new URL('../public/virtual-live.html',import.meta.url),'utf8');
test('V2 is explicit in the spectator route and has an on-screen identifier',()=>{
 assert.match(host,/ONLY3D&&Q.get\('movement'\)==='v2'/);
 assert.match(game,/STADIUM V2/);
});
test('paired runs finish at the correct ends, decelerate and pause for turns',async()=>{
 const {sampleRun,TURN,LEG}=await import('../public/shb/sh-movement-v2.mjs');
 for(const n of [1,2,3]){
  for(const [a,b] of [[-0.94,-19.18],[-19.18,-0.94]]){
   assert.equal(sampleRun(0,n,a,b).z,a);
   const end=sampleRun(n*LEG+(n-1)*TURN,n,a,b);
   assert.equal(end.z,n%2?b:a);assert.equal(end.speed,0);
   if(n>1){const turn=sampleRun(LEG+TURN/2,n,a,b);assert.equal(turn.z,b);assert.equal(turn.speed,0);assert.equal(turn.turning,true);}
   assert.ok(sampleRun(LEG*.49,n,a,b).speed>sampleRun(LEG*.91,n,a,b).speed);
  }
 }
});
test('fielders accelerate, brake, and cannot overshoot their intercept',async()=>{
 const {stride}=await import('../public/shb/sh-movement-v2.mjs');
 let d=14,v=0,top=0,prev=0;
 for(let i=0;i<480;i++){
  const s=stride(d,v,5.8,1/60);
  assert.ok(s.step>=0&&s.step<=d);if(i===0)assert.ok(s.speed<1);
  top=Math.max(top,s.speed);prev=v;d-=s.step;v=s.speed;
 }
 assert.ok(top>4);assert.ok(d<0.02);assert.ok(prev<0.1);
});

test('intercept budgets include the time required to accelerate',async()=>{
 const {interceptTime}=await import('../public/shb/sh-movement-v2.mjs');
 assert.equal(interceptTime(0,6),0);
 assert.ok(interceptTime(2,6)>2/6);
 assert.ok(interceptTime(17,6)>17/6);
});
