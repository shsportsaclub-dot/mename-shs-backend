import test from 'node:test';
import assert from 'node:assert/strict';
const {holdDeliveryCamera,deliveryCamera}=await import('../public/shb/js/delivery-camera.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('embedded auto camera holds the end-on framing from ready through release, never through replay or shot follow',()=>{
  assert.equal(typeof holdDeliveryCamera,'function');
  for(const phase of ['idle','runup','delivery'])assert.equal(holdDeliveryCamera({embedded:true,mode:'auto',phase,idle:0}),true);
  for(const args of [{phase:'hit'},{phase:'dead'},{phase:'idle',idle:6},{phase:'runup',replay:true},{phase:'runup',embedded:false},{phase:'runup',mode:'free'}]){
    assert.equal(holdDeliveryCamera({embedded:true,mode:'auto',...args}),false);
  }
});
const yaw=(a,b)=>Math.atan2(b[0]-a[0],b[2]-a[2]);
function project(view,p,aspect){
 const a=view.position,b=view.target,ry=yaw(a,b),pitch=Math.atan2(b[1]-a[1],Math.hypot(b[0]-a[0],b[2]-a[2]));
 const [dx,dy,dz]=p.map((v,i)=>v-a[i]);const h=dz*Math.cos(ry)+dx*Math.sin(ry),depth=h*Math.cos(pitch)+dy*Math.sin(pitch);
 const t=Math.tan(view.fov*Math.PI/360);
 return [(dz*Math.sin(ry)-dx*Math.cos(ry))/(depth*t*aspect),(dy*Math.cos(pitch)-h*Math.sin(pitch))/(depth*t)];
}
test('bowler-end shot reveals bowler, batter, keeper and stumps in 16:9 and 9:16',()=>{
 assert.equal(typeof deliveryCamera,'function');
 for(const aspect of [16/9,9/16]){
  const ready=deliveryCamera(aspect,-31.5),release=deliveryCamera(aspect,-19.0);
  assert.deepEqual(ready.position,release.position,'no angle jump before the ball reaches the bat');
  assert.ok(ready.position[2]<-31.5&&release.fov<ready.fov);
  const inside=(shot,p)=>assert.ok(project(shot,p,aspect).every(x=>Math.abs(x)<1),JSON.stringify({aspect,p,xy:project(shot,p,aspect)}));
  inside(ready,[.70,.12,-31.5]);
  for(const p of [[.60,.1,-19],[-.46,1.7,-1.3],[0,.67,0],[.1,.93,8],[-.60,1.6,-22.2]])inside(release,p);
 }
});
