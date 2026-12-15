const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const web='https://kit-studio.sh.test';
const pub=path.resolve(__dirname,'../public');
const cdn='https://unpkg.com/three@0.169.0/';
const MIME={'.html':'text/html','.js':'application/javascript','.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.SH_CHROMIUM||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  for(const width of [390,1280]){
   if(process.env.SH_STUDIO_WIDTH&&width!==+process.env.SH_STUDIO_WIDTH)continue;
   const page=await browser.newPage({viewport:{width,height:width===390?844:720},isMobile:width===390,hasTouch:width===390});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(m.text()))errors.push(m.text())});
   await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{}});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    try{
     if(u.href.startsWith(cdn))return await route.fulfill({path:path.join(process.env.SH_THREE_DIST,u.href.slice(cdn.length)),contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}});
     if(u.origin!==web)return await route.abort();
     if(u.pathname.startsWith('/api/'))return await route.fulfill({status:404,body:''});
     const file=path.resolve(pub,'.'+u.pathname);
     if(!file.startsWith(pub+path.sep))return await route.abort();
     return await route.fulfill({path:file,contentType:MIME[path.extname(file)]||'application/octet-stream'});
    }catch{return route.fulfill({status:404,body:''}).catch(()=>{})}
   });
   const q='/shb/game.html?look=natural&motion=natural&sky=day&snd=0&kitstudio=1';
   await page.goto(web+q,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.CRK,null,{timeout:60000,polling:100});
   await page.waitForFunction(()=>document.querySelector('#studioKitA')?.disabled===false,null,{timeout:60000,polling:100});
   const state=await page.evaluate(async()=>{
    const c=window.CRK; c.manual=true;c.setVoice(false);

    const actor=c.batterRig(),keeper=c.fielders[0].rig, select=document.querySelector('#studioKitA');
    if(!select||!actor.kitted||!keeper.kitted)throw Error('expected existing 3D kit studio');
    const get=(r,name)=>r.root.getObjectByName(name);
    const shirt=get(actor,'sh-shirt-cloth'), pants=get(actor,'sh-trousers-cloth'), collar=get(actor,'sh-collar');
    if(!shirt||!pants||!collar)throw Error('fitted studio garment pieces missing');
    const original=shirt.material.color.getHexString(), other=get(keeper,'sh-shirt-cloth').material.color.getHexString();
    const change=id=>{select.value=id;select.dispatchEvent(new Event('change'));};
    change('studio-sh');c.tick(1/60);c.render();
    const colored=[shirt.material.userData.shFixtureKit,collar.material.userData.shStudioKit,shirt.material.color.getHexString(),
      get(keeper,'sh-shirt-cloth').material.color.getHexString()];
    const geometry=collar.geometry.attributes.shCollarFall.count;
    const roles=[c.bowler.rig,keeper,...c.fielders.slice(1).map(f=>f.rig),actor,c.extras.find(e=>e.ns).rig];
    const dressed=roles.filter(r=>[get(r,'sh-shirt-cloth'),get(r,'sh-collar'),get(r,'sh-trousers-cloth')]
      .every(m=>m?.material.userData.shStudioDetail));
    const sleeveState={body:c.fielders[1].rig.bodyIx,fixes:[],keeper:0,bat:0};
    c.fielders[1].rig.root.traverse(m=>{if(m.material?.userData.shSleeveRepair)sleeveState.fixes.push(m.material.userData.shSleeveRepair)});
    keeper.root.traverse(m=>{if(m.material?.userData.shSleeveRepair)sleeveState.keeper++});
    actor.root.traverse(m=>{if(m.material?.userData.shSleeveRepair)sleeveState.bat++});
    const fielderPants=get(c.fielders[1].rig,'sh-trousers-cloth').geometry.userData.shTailoredShin;
    change('studio-whites');c.tick(1/60);c.render();
    const whites=[shirt.material.color.getHexString(),pants.material.color.getHexString(),collar.material.color.getHexString()];
    change('');c.tick(1/60);c.render();
    const restored=shirt.material.color.getHexString(), cleared=collar.material.userData.shStudioDetail==='studio-current';
    change('studio-sh');c.tick(1/60);c.render();
    return {sleeveState,original,other,colored,whites,geometry,restored,cleared,dressed:dressed.length,roles:roles.length,fielderPants,sameActor:actor===c.batterRig(),persisted:localStorage.getItem('crkTeams')};
   });
   assert.deepEqual(state.colored,['studio-sh','studio-sh','0b1d3a',state.other]);
   assert.deepEqual(state.whites,['f8f7f0','f1f0e9','eeece4']);
   assert.ok(state.geometry>30&&state.cleared&&state.sameActor&&!state.persisted);
   assert.equal(state.restored,state.original);
   assert.equal(state.dressed,state.roles,'both batters and all 11 fielding roles have detail');
   assert.deepEqual(state.sleeveState.fixes,['Right'],JSON.stringify(state.sleeveState)+' first slip right forearm gap');
   assert.equal(state.sleeveState.keeper+state.sleeveState.bat,0,'keeper and batter sleeve/cuff fit stays unchanged');
   assert.equal(state.fielderPants,true,'stander/fielders use the tailored trouser silhouette');
   if(process.env.SH_JERSEY_STILL)await page.screenshot({path:process.env.SH_JERSEY_STILL+'-'+width+'.png'});
   const gear=await page.evaluate(async()=>{
    const T=await import('https://unpkg.com/three@0.169.0/build/three.module.js');
    const rig=CRK.batterRig(),head=rig.root.getObjectByName('cricket_helmet_mesh');
    const peak=head.getObjectByName('sh-helmet-peak'),upper=head.getObjectByName('sh-helmet-upper-wire');
    const meshEdge=(m,lower)=>{
      const a=m.geometry.attributes.position,y=[];
      for(let i=0;i<a.count;i++)if(Math.abs(a.getX(i)+m.position.x)<.049&&a.getZ(i)+m.position.z>.105)y.push(a.getY(i)+m.position.y);
      if(!y.length)throw Error('eye opening test samples missing');
      return lower?Math.min(...y):Math.max(...y);
    };
    const pads=['l','r'].map((side,i)=>{
      const p=rig.root.getObjectByName('sh-pro-pad-'+side),j=rig.b[i?'legR':'legL'];
      const ankle=j[2].getWorldPosition(new T.Vector3()), knee=j[1].getWorldPosition(new T.Vector3()), axis=knee.clone().sub(ankle).normalize();
      const height=y=>p.localToWorld(new T.Vector3(0,y,0)).sub(ankle).dot(axis);
      return [height(-.29),height(.31)-knee.distanceTo(ankle)];
    });
    return {opening:meshEdge(peak,true)-meshEdge(upper,false),pads};
   });
   assert.ok(gear.opening>.054,JSON.stringify(gear)+' helmet sight slot');
   assert.ok(gear.pads.every(([bottom,top])=>bottom>.010&&bottom<.020&&top>.032&&top<.046),JSON.stringify(gear)+' pad endpoints');
   const restAngles=await page.evaluate(async()=>{
    const T=await import('https://unpkg.com/three@0.169.0/build/three.module.js'),c=CRK;
    const v=o=>o.getWorldPosition(new T.Vector3()),bend=a=>v(a[1]).sub(v(a[0])).angleTo(v(a[2]).sub(v(a[1])))*180/Math.PI;
    // Sample the same native actors from the rear preview while the ball is held.
    let settled=0;
    for(let i=0;i<1020&&settled<12;i++){
     const mark=c.bowler.pos.clone();
     c.tick(1/60);
     settled=i>90&&mark.distanceTo(c.bowler.pos)<.0001&&c.fielders.every(f=>f.state==='set'&&!f.homing)?settled+1:0;
    }
    if(c.sim.phase!=='idle'||settled<12)throw Error('Field did not come to rest');
    for(let i=0;i<30;i++)c.tick(1/60);
    const wrist=side=>c.fielders[1].rig.b['arm'+side][2].quaternion.clone();
    const finger=side=>c.fielders[1].rig.fing[side].find(ch=>ch.f==='Index').c[0].quaternion.clone();
    const start=['L','R'].map(side=>[wrist(side),finger(side)]);
    const motion=start.map(()=>[0,0]);
    for(let i=0;i<48;i++){
     c.tick(1/60);
     ['L','R'].forEach((side,j)=>[wrist(side),finger(side)].forEach((q,k)=>{
      motion[j][k]=Math.max(motion[j][k],q.angleTo(start[j][k])*180/Math.PI);
     }));
    }
    return {motion,poses:[c.fielders[0],c.fielders[1],c.fielders[4],c.bowler].map(f=>({
      name:f.name,state:f.state,alert:f.cr??0,
      knees:[bend(f.rig.b.legL),bend(f.rig.b.legR)],
      elbows:[bend(f.rig.b.armL),bend(f.rig.b.armR)],
      digits:['L','R'].map(side=>Object.fromEntries(f.rig.fing[side].map(ch=>[ch.f,
        ch.c[0].quaternion.angleTo(ch.q0[0])*180/Math.PI])))
    }))};
   });
   for(const pose of restAngles.poses){
    assert.ok(pose.knees.every(a=>a<24),JSON.stringify(pose)+' neutral knee bend');
    assert.ok(pose.elbows.every(a=>a<38),JSON.stringify(pose)+' neutral elbow bend');
   }
   // At rest, the fingers must not form four identical hooks or a straight block.
   for(const pose of restAngles.poses.slice(1,3))for(const hand of pose.digits){
    assert.ok(hand.Index>3&&hand.Index<13&&hand.Ring>hand.Index+5&&hand.Pinky>hand.Ring+2&&
      hand.Pinky<25&&hand.Thumb<12,JSON.stringify(pose)+' graduated relaxed fingers');
   }
   for(const [wrist,finger] of restAngles.motion){
    assert.ok(wrist>.07&&wrist<9&&finger>.05&&finger<2,JSON.stringify(restAngles.motion)+' subtle idle motion');
   }
   console.log(width+'px idle knee/elbow angles: '+JSON.stringify(restAngles));
   if(process.env.SH_GEAR_STILLS){
    for(const angle of (process.env.SH_HAND_STILL?['slip']:['body','field','slip'])){
     await page.evaluate(async angle=>{
      const T=await import('https://unpkg.com/three@0.169.0/build/three.module.js'),c=CRK,r=c.batterRig();
      const at=r.b.hips.getWorldPosition(new T.Vector3()), hd=r.b.head;
      const front=r.headFwd.clone().applyQuaternion(hd.getWorldQuaternion(new T.Quaternion())).setY(0).normalize();
      const side=new T.Vector3().crossVectors(new T.Vector3(0,1,0),front);
      // Use the existing spectator renderer. These viewpoints are test-only, not a new demo.
      if(angle==='body'){
       const target=at.clone().setY(.92);
       window.DCAM=[target.clone().addScaledVector(front,4.9).addScaledVector(side,2.3).setY(1.30).toArray(),target.toArray(),32];
      }else if(angle==='slip'){
       const slip=c.fielders[1].rig,hips=slip.b.hips.getWorldPosition(new T.Vector3());
       const h=slip.b.head,f=slip.headFwd.clone().applyQuaternion(h.getWorldQuaternion(new T.Quaternion())).setY(0).normalize();
       const s=new T.Vector3().crossVectors(new T.Vector3(0,1,0),f), target=hips.clone().setY(1.02);
       window.DCAM=[target.clone().addScaledVector(f,-5.4).addScaledVector(s,1.4).setY(1.4).toArray(),target.toArray(),30];
      }else{
       const keeper=c.fielders[0].rig.b.hips.getWorldPosition(new T.Vector3()),target=at.clone().lerp(keeper,.66).setY(.72);
       window.DCAM=[target.clone().addScaledVector(side,8.6).addScaledVector(front,-3.5).setY(3.4).toArray(),target.toArray(),38];
      }
      c.tick(1/60);c.render();
     },angle);
     const png=await page.evaluate(()=>window.__shbShot('image/png'));
     await fs.writeFile(process.env.SH_GEAR_STILLS+'-'+angle+'-'+width+'.png',Buffer.from(png.split(',')[1],'base64'));
    }
   }
   await page.goto(web+q+'&mode=embed',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.CRK,null,{timeout:60000,polling:100});
   assert.equal(await page.locator('#studioKitA').count(),0);
   assert.deepEqual(errors,[]);
   console.log(width+'px: native studio compiled both looks; same actors, whites preserved, no control in embed');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
