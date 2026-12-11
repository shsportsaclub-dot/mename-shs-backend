import * as T from 'three';
import {createActors} from './actors.js';
import {deliveryBeats} from './sequence.js';

const v=(...n)=>new T.Vector3(...n), clamp=T.MathUtils.clamp, mix=T.MathUtils.lerp;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const roleNames=['bowler','batter','runner','keeper','umpire','fielder'];
const MODELS={bowler:[.67,0,-20.7,0],batter:[.52,0,-1.1,Math.PI],runner:[-1.14,0,-18.1,0],keeper:[.21,0,3.8,Math.PI],umpire:[-.32,0,-22.15,0],fielder:[-3.4,0,7.2,Math.PI]};
const ZONES={slip:[-3,8],gully:[-12,8],'third-man':[-27,27],'fine-leg':[27,30],point:[-34,-5],cover:[-38,-18],'extra-cover':[-31,-21],'mid-off':[-18,-39],'mid-on':[18,-39],'mid-wicket':[38,-20],'square-leg':[37,-4],'deep-cover':[-45,-19],'long-on':[15,-58],'long-off':[-18,-58],straight:[0,-59],behind:[0,43]};
function surface(w,h,kind){
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');
 let seed=62130;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const d=ctx.createImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,n=(rnd()-.5)*14,m=kind==='grass'?9*Math.sin(2*Math.PI*y/h*3)+5*Math.cos(2*Math.PI*x/w):6*Math.sin(x/w*Math.PI*8)+7*Math.cos(y/h*Math.PI*2);
  const base=kind==='grass'?[63,101,55]:[160,133,98];
  for(let j=0;j<3;j++)d.data[i+j]=base[j]+m+n;
  d.data[i+3]=255;
 }
 ctx.putImageData(d,0,0);
 if(kind==='pitch'){ctx.strokeStyle='#68482c26';ctx.lineWidth=.55;for(let i=0;i<220;i++){const x=rnd()*w,y=rnd()*h;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(rnd()-.5)*3,y+2+rnd()*9);ctx.stroke();}}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
function stadium(scene,small){
 const grass=surface(256,256,'grass');grass.repeat.set(7,7);grass.anisotropy=4;
 const lawn=new T.Mesh(new T.CircleGeometry(98,90),new T.MeshStandardMaterial({map:grass,roughness:.94}));lawn.rotation.x=-Math.PI/2;lawn.position.z=-10;lawn.receiveShadow=true;scene.add(lawn);
 const soil=surface(144,512,'pitch'), ground=new T.Mesh(new T.PlaneGeometry(3.12,23.6),new T.MeshStandardMaterial({map:soil,roughness:.88}));
 ground.rotation.x=-Math.PI/2;ground.position.set(0,.012,-10.06);ground.receiveShadow=true;scene.add(ground);
 const lines=new T.MeshStandardMaterial({color:'#eee9d8',roughness:.91});
 const line=(x,z,w,l)=>{const o=new T.Mesh(new T.PlaneGeometry(w,l),lines);o.rotation.x=-Math.PI/2;o.position.set(x,.018,z);scene.add(o)};
 for(const [z,d] of [[0,-1],[-20.12,1]]){line(0,z,2.64,.050);line(0,z+d*1.22,3.0,.043);for(const x of [-1.32,1.32])line(x,z+d*.60,.038,2.4);}
 const wicket=new T.MeshStandardMaterial({color:'#d3b084',roughness:.69,emissive:'#2b1d12',emissiveIntensity:.10});
 for(const z of [0,-20.12]){
  for(const x of [-.11,0,.11]){const peg=new T.Mesh(new T.CylinderGeometry(.019,.019,.711,12),wicket);peg.position.set(x,.358,z);peg.castShadow=true;scene.add(peg);}
  for(const x of [-.056,.056]){const bail=new T.Mesh(new T.CylinderGeometry(.012,.012,.106,10),wicket);bail.position.set(x,.72,z);bail.rotation.z=Math.PI/2;bail.castShadow=true;scene.add(bail);}
 }
 const rope=new T.Mesh(new T.RingGeometry(71.5,71.64,96),new T.MeshStandardMaterial({color:'#c3cec6',side:T.DoubleSide,roughness:.9}));rope.rotation.x=-Math.PI/2;rope.position.set(0,.021,-10);scene.add(rope);
 const bands=['#475661','#596470','#3a4854','#4b5763','#2b3e4a','#334754'];
 for(let tier=0;tier<bands.length;tier++){
  const r=77+tier*1.92,h=.74+tier*.05;
  const step=new T.Mesh(new T.CylinderGeometry(r+.35,r,h,84,1,true),new T.MeshStandardMaterial({color:bands[tier],side:T.DoubleSide,roughness:.88}));
  step.position.set(0,.36+tier*1.04,-10);scene.add(step);
 }
 const fence=new T.Mesh(new T.CylinderGeometry(74,74,.85,84,1,true),new T.MeshStandardMaterial({color:'#243b4b',side:T.DoubleSide,roughness:.84}));fence.position.set(0,.44,-10);scene.add(fence);
 // Small static, irregular spectator forms at stand scale, not coloured billboards.
 const rows=small?760:1800,m=new T.InstancedMesh(new T.SphereGeometry(.23,5,4),new T.MeshStandardMaterial({roughness:.94}),rows);
 const dummy=new T.Object3D();let seed=4762;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const clothing=['#84949b','#607587','#98988e','#635e58','#777f84','#aca392','#b3b2a0','#806b62'];
 for(let i=0;i<rows;i++){
  const tier=i%6,r=77.1+tier*1.92+rnd()*.35,a=(i/rows)*Math.PI*2+rnd()*.012;
  dummy.position.set(r*Math.cos(a),.88+tier*1.04+rnd()*.11,-10+r*Math.sin(a));dummy.scale.set(.89,.95+rnd()*.7,.8);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,new T.Color(clothing[i%clothing.length]));
 }scene.add(m);
 for(const [x,z] of [[49,51],[-49,51],[49,-70],[-49,-70]]){
  const tower=new T.Mesh(new T.CylinderGeometry(.15,.31,20,8),new T.MeshStandardMaterial({color:'#536474'}));tower.position.set(x,10,z);scene.add(tower);
  const rig=new T.Mesh(new T.BoxGeometry(4.1,1.45,.29),new T.MeshStandardMaterial({color:'#cbd4d3',emissive:'#b8babb',emissiveIntensity:.25}));rig.position.set(x,20,z);rig.rotation.y=Math.atan2(-x,-10-z);scene.add(rig);
 }
}
export async function createStage(host,match,{onCamera,onMoment,onLost}={}){
 const small=matchMedia('(max-width:650px)').matches;
 const opera=/\b(?:OPR|OPiOS|OPT)\//i.test(navigator.userAgent);
 const light=small||opera||matchMedia('(prefers-reduced-motion:reduce)').matches;
 const scene=new T.Scene();scene.background=new T.Color('#95b5be');scene.fog=new T.Fog('#95afb8',85,177);
 scene.add(new T.HemisphereLight('#e6f3ff','#72836e',1.84));
 const sun=new T.DirectionalLight('#fff0d5',2.50);
 sun.position.set(-18,32,17);sun.target.position.set(0,0,-9);sun.castShadow=true;
 sun.shadow.mapSize.set(light?512:1024,light?512:1024);
 Object.assign(sun.shadow.camera,{left:-22,right:22,top:22,bottom:-22,near:1,far:85});sun.shadow.normalBias=.025;sun.shadow.bias=-.00014;scene.add(sun,sun.target);
 const rim=new T.DirectionalLight('#dceaff',.47);rim.position.set(12,9,-28);scene.add(rim);
 stadium(scene,light);
 const camera=new T.PerspectiveCamera(25,1,.09,215);
 const renderer=new T.WebGLRenderer({antialias:!light,powerPreference:light?'default':'high-performance',alpha:false});
 renderer.setPixelRatio(Math.min(devicePixelRatio,light?1:1.4));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.01;
 host.replaceChildren(renderer.domElement);
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();onLost?.();});
 const ball=new T.Mesh(new T.SphereGeometry(.036,16,10),new T.MeshStandardMaterial({color:match.format==='test'?'#8a1526':'#f1eee0',roughness:.39}));
 ball.visible=false;ball.castShadow=true;scene.add(ball);
 let actors;
 try{actors=await createActors(scene,{...match,detail:light?1:0});}catch(err){renderer.dispose();host.replaceChildren();throw err;}
 const ballMaterial=ball.material,overview=v(.95,4.9,-38.5),look=v(-.10,1.01,-7.8),target=look.clone();
 function positionActors() {for(const n of roleNames){const [x,y,z,yaw]=MODELS[n],o=actors.roles[n]?.root;if(o){o.position.set(x,y,z);o.rotation.y=yaw;}}}
 positionActors();
 const fit=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
 const observer=new ResizeObserver(fit);observer.observe(host);fit();
 const lens=f=>Math.max(f,Math.atan(Math.tan(6*Math.PI/180)/camera.aspect)*360/Math.PI);
 const setCamera=(p=overview,t=look,fov=24)=>{camera.position.copy(p);camera.lookAt(t);camera.fov=lens(fov);camera.updateProjectionMatrix();};
 setCamera();
 let active=null,disposed=false,current='Bowler’s end',raf=0,prior=0,paint=0;
 function label(n){if(n!==current){current=n;onCamera?.(n);}}
 function home(z) {const o=actors.roles.bowler?.root;if(o)o.position.z=z;}
 function joint(role,name,fallback) {const o=actors.roles[role]?.model?.getObjectByName(name);return o?o.getWorldPosition(new T.Vector3()):fallback.clone();}
 function stickBall(s,a,b){
  if(!a||!b)return;
  ball.position.copy(a).lerp(b,clamp(s,0,1));
 }
 const revert=()=>{positionActors();for(const role of roleNames)actors.play(role,'idle',{loop:true});ball.visible=false;setCamera();label('Bowler’s end');};
 const tick=(dt)=>{
  const d=active;
  if(!d)return;
  const {event:e,beats:b}=d;
  d.t+=dt;
  const t=d.t;
  const when=(name,at,fn)=>{if(at===null||t<at||d.flags.has(name))return;d.flags.add(name);fn();};
  if(b.run&&t<b.approach)home(mix(b.startZ,-20.7,ease(t/b.approach)));
  when('bowling',b.bowlClip?b.approach:null,()=>{home(-20.7);actors.play('bowler',b.bowlClip);});
  when('take',b.keeperStart,()=>actors.play('keeper',e.keeperClip));
  when('bat',b.batStart,()=>actors.play('batter',e.batClip));
  when('release',b.release,()=>{
   scene.updateMatrixWorld(true);
   d.from=joint('bowler','hand_r',v(.40,1.77,-19.9));
   d.contact=v(.10,.54,-1.12);
   ball.visible=true;
  });
  if(d.from&&t<=b.contact){
   const f=clamp((t-b.release)/(b.contact-b.release),0,1);
   const bounce=v(.11,.038,-4.6);
   if(f<.77){const p=f/.77;stickBall(p,d.from,bounce);ball.position.y+=.20*Math.sin(p*Math.PI);}
   else stickBall((f-.77)/.23,bounce,d.contact);
  }
  when('contact',b.contact,()=>{
   d.out=ZONES[b.zone]?v(ZONES[b.zone][0],.09,ZONES[b.zone][1]):null;
   if(e.keeperClip) d.out=joint('keeper','hand_l',v(.19,.63,3.70));
   else if(e.kind==='dot'||e.kind==='wide')d.out=v(.35,.55,3.6);
  });
  if(t>b.contact&&b.contact!==null&&d.from){
   if(d.out){
    const span=b.camera==='tracked-outfield'&&!e.keeperClip?1.95:.24;
    stickBall((t-b.contact)/span,d.contact,d.out);
    if(span>1)ball.position.y+=.35*Math.sin(Math.PI*clamp((t-b.contact)/span,0,1));
    if(t>b.contact+span+.05)ball.visible=false;
   }else ball.visible=false;
  }
  when('call',b.reaction,()=>{
   onMoment?.(e);
   if(e.umpireClip)actors.play('umpire',e.umpireClip);
   if(e.fieldClip&&e.fielder)actors.play('fielder',e.fieldClip);
   if(e.celebrate)actors.play('bowler','Player_Celebration');
   if(e.runnerClip){actors.play('batter',e.runnerClip,{loop:true});actors.play('runner',e.runnerClip,{loop:true});}
  });
  if(e.runnerClip&&t>=b.reaction){
   const travelled=clamp((t-b.reaction)/3.65,0,d.runCount);
   const r=1-Math.abs(travelled%2-1),a=actors.roles.batter.root,n=actors.roles.runner.root;
   const outward=Math.min(d.runCount-1,Math.floor(travelled))%2===0;
   a.position.z=mix(-1.1,-18.1,r);n.position.z=mix(-18.1,-1.1,r);a.rotation.y=outward?Math.PI:0;n.rotation.y=outward?0:Math.PI;
  }
  if(b.camera==='tracked-outfield'&&d.out&&!e.keeperClip&&t>b.contact+.28){
   target.lerp(ball.position,.20);
   const track=v(d.out.x*.28,9,-22+d.out.z*.33);
   setCamera(overview.clone().lerp(track,ease((t-b.contact-.29)/1.18)),target,29);
   label('Verified outfield direction');
  }else if(e.keeperClip&&e.keeper&&b.receive!==null&&t>=b.receive+.18){
   const blend=ease((t-b.receive-.18)/.48);
   setCamera(overview.clone().lerp(v(6.7,2.35,-3.45),blend),look.clone().lerp(v(.1,.96,1.4),blend),mix(20,34,blend));
   label('Keeper at the crease');
  }else if(e.runnerClip&&t>=b.reaction+.25){
   const blend=ease((t-b.reaction-.25)/.55);
   setCamera(overview.clone().lerp(v(22,5.2,-10.2),blend),look.clone().lerp(v(0,.94,-10),blend),mix(20,48,blend));
   label('Running between wickets');
  }else{
   const zoom=b.release===null?.45:ease((t-.25)/(b.approach+.15));
   setCamera(overview,look,mix(30,19.2,zoom));
   label('Bowler’s end');
  }
  if(t>d.end){active=null;revert();d.resolve({shown:true});}
 };
 function frame(now){
  if(disposed)return;
  raf=requestAnimationFrame(frame);
  if(document.hidden){prior=now;return;}
  if(light&&now-paint<32)return;
  const dt=prior?Math.min(.055,(now-prior)/1000):0;prior=now;paint=now;
  actors.update(dt);tick(dt);renderer.render(scene,camera);
 }
 raf=requestAnimationFrame(frame);
 return {
  roles:actors.roles,
  async setMatch(m){ballMaterial.color.set(m.format==='test'?'#8a1526':'#f1eee0');await actors.setTeams(m);},
  play(event){
   if(disposed||active)return Promise.resolve({shown:false});
   const beats=deliveryBeats(event);
   revert();home(beats.startZ);target.copy(look);
   if(beats.run)actors.play('bowler',beats.run,{loop:true,speed:beats.run==='Batter_Run'?1.22:.91});
   const runCount=event.runnerClip?clamp(Math.trunc(+event.runs||1),1,3):0;
   return new Promise(resolve=>{active={event,beats,runCount,t:0,end:beats.reaction+(runCount?runCount*3.65+.2:2.25),flags:new Set(),resolve};});
  },
  debug(){return {time:active?.t??null,playing:active?.event.id??null,caption:current,ball:ball.visible};},
  dispose(){if(disposed)return;disposed=true;active?.resolve({shown:false});active=null;cancelAnimationFrame(raf);observer.disconnect();actors.dispose();
   scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();for(const m of [].concat(o.material??[])){m.map?.dispose();m.dispose();}}});renderer.dispose();host.replaceChildren();},
 };
}
