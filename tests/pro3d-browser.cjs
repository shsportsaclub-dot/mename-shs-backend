const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const origin='https://scoring-heroes-pro3d.test';
const pub=path.resolve(process.env.SH_PRO_PUBLIC||path.join(__dirname,'../public'));
const three='https://unpkg.com/three@0.169.0/';
const mime={'.html':'text/html','.js':'text/javascript','.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.css':'text/css'};
const ROOT='/virtual-live.html?id=pro3d-fixture&only3d=1&snd=0&ai=0';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.SH_CHROMIUM||undefined,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox']});
 try{
  for(const width of [390,1280]){
   if(process.env.SH_PRO_WIDTH&&width!==+process.env.SH_PRO_WIDTH)continue;
   const page=await browser.newPage({viewport:{width,height:width===390?844:720},isMobile:width===390,hasTouch:width===390});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{}});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.href.startsWith(three))return route.fulfill({path:path.join(process.env.SH_THREE_DIST,u.pathname.slice('/three@0.169.0/'.length)),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
    if(u.origin!==origin)return route.abort();
    if(u.pathname==='/api/cric'&&u.searchParams.get('ep')==='players_info'){
     const id=u.searchParams.get('id');
     const json={ok:true,data:{battingStyle:'Left hand Bat'}};
     if(id==='yk-role-stall')await new Promise(resolve=>setTimeout(resolve,5200));
     return route.fulfill({status:id==='yk-role-404'?404:id==='yk-role-500'?500:200,json:id==='yk-role-empty'?{ok:true,data:{role:'Batter'}}:json}).catch(()=>{});
    }
    if(u.pathname.startsWith('/api/'))return route.fulfill({status:404,body:''});
    const p=path.resolve(pub,'.'+u.pathname);
    if(!p.startsWith(pub+path.sep))return route.abort();
    try{
     let body=await fs.readFile(p);
     if(u.pathname==='/virtual-live.html')body=body.toString().replace('window.__vl=S;',
       'window.__qaSetRole=(...args)=>ROLELOOK.set(...args);window.__qaRoleReady=()=>!!ROLELOOK;window.__vl=S;');
     return await route.fulfill({body,contentType:mime[path.extname(p)]||'application/octet-stream'});
    }catch{return route.fulfill({status:404,body:''})}
   });
   const started=Date.now();
   await page.goto(origin+ROOT,{waitUntil:'domcontentloaded'});
   const iframe=page.locator('iframe#sh3d');
   await iframe.waitFor({state:'attached',timeout:25000});
   const native=new URL(await iframe.getAttribute('src'),origin);
   assert.equal(native.searchParams.get('motion'),'natural');
   if(!process.env.SH_PRO_BASELINE){
    await page.waitForFunction(()=>document.querySelector('iframe#sh3d')?.contentWindow?.SHB,null,{timeout:60000,polling:100});
    const state=await page.evaluate(async()=>{
     const f=document.querySelector('iframe#sh3d'),win=f.contentWindow;
     const tell=async(playerId,meta)=>{
      const event=new Promise(resolve=>win.addEventListener('message',resolve,{once:true}));
      win.postMessage({shb3d:'look',who:'bat',strictFace:true,playerId,name:'Shared display name',meta},location.origin);
      await event;return win.CRK.pro3dState().hand;
     };
     return [await tell('test-left-player',{battingStyle:'Left hand Bat'}),await tell('test-unknown-player',null)];
    });
    assert.deepEqual(state,['left','right'],'Live 3D role bridge maps only confirmed style and clears it for a different exact player ID');
    await page.waitForFunction(()=>window.__qaRoleReady?.(),null,{polling:100});
    const fallbacks=await page.evaluate(async()=>{
     const w=document.querySelector('#sh3d').contentWindow, results=[];
     for(const id of ['yk-role-known','yk-role-404','yk-role-500','yk-role-empty','yk-role-stall']){
      const start=performance.now();
      await window.__qaSetRole('bat',{id,name:'Same Test Batter'});
      await new Promise(resolve=>setTimeout(resolve,70));
      results.push([w.CRK.pro3dState().hand,performance.now()-start]);
     }
     return results;
    });
    assert.deepEqual(fallbacks.map(v=>v[0]),['left','right','right','right','right'],'Live 3D uses generic pose on HTTP error, missing style and timed-out role feeds');
    assert.ok(fallbacks[4][1]<4300,JSON.stringify(fallbacks)+' role timeout');
    if(process.env.SH_PRO_BRIDGE_ONLY){assert.deepEqual(errors,[]);console.log(width+'px Live 3D handedness bridge passed');await page.close();continue}
   }

   await page.goto(native.href+'&sky=day&snd=0',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.CRK,null,{timeout:60000,polling:100});
   const qa=await page.evaluate(async({baseline,filter})=>{
    const c=CRK,T=await import('https://unpkg.com/three@0.169.0/build/three.module.js'),V=()=>new T.Vector3();
    c.manual=true;c.setVoice(false);c.wicketShow(false);
    await c.realPlayers({base:'/vendor/',moc:false,more:false});
    if(!c.batterRig().kitted||!c.fielders[0].rig.kitted)throw Error('three-dimensional batting and keeping rigs did not load');
    const keeperRig=c.fielders[0].rig;
    const keeperCuts=['sh-shirt-cloth','sh-trousers-cloth'].map(name=>keeperRig.root.getObjectByName(name)?.geometry?.userData?.shKeeperCut);
    const batCuts=['sh-shirt-cloth','sh-trousers-cloth'].map(name=>c.batterRig().root.getObjectByName(name)?.geometry?.userData?.shKeeperCut);
    if(!baseline&&keeperCuts.some(v=>v!==true))throw Error('keeper cloth cut not bound to both native garment shells: '+JSON.stringify(keeperCuts));
    if(batCuts.includes(true))throw Error('keeper cut leaked into batting kit');
    performance.mark('sample');
    const ms=[];
    for(let i=0;i<22;i++){const t=performance.now();c.tick(1/60);c.render();if(i>=6)ms.push(performance.now()-t)}
    ms.sort((a,b)=>a-b);
    const perf={p50:ms[ms.length>>1],p90:ms[Math.ceil(ms.length*.9)-1],load:performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,rigReady:performance.now()};
    if(baseline){
     c.camModeSet('auto');c.setShot('cover');c.setDelivery('full');c.bowl();
     for(let i=0;i<70;i++)c.tick(1/60);
     c.render();return {perf};
    }
    if(typeof c.pro3dState!=='function')throw Error('Expected production rig to expose Pro3D QA state');
    let seed=37;Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    const wp=m=>m.getWorldPosition(V()), px=(r,n)=>r.root.getObjectByName(n);
    const rig=c.batterRig(),l=px(rig,'sh-bat-grip-l'),r=px(rig,'sh-bat-grip-r');
    const rounds=[];
    for(const [shot,delivery,spin,hand] of [['defend','good',true,'right'],['cover','full',false,'right'],['flick','pads',false,'right'],['pull','bouncer',false,'right'],['cover','full',false,'left']].filter(([shot,_d,_s,hand])=>!filter||shot+'-'+hand===filter)){
     c.setLook('bat',null,null,'SH PRO QA',{battingStyle:hand==='left'?'Left hand Bat':'Right hand Bat'});
     c.camModeSet('auto');c.setBowlType(spin);c.setDelivery(delivery);c.setShot(shot);c.setLofted(false);c.target(1);
     for(let i=0;i<1200&&c.sim.phase!=='idle';i++)c.tick(1/30);
     if(c.sim.phase!=='idle')throw Error('previous delivery did not settle: '+c.sim.phase);
     c.tick(1/120);c.bowl();
     if(c.sim.phase!=='runup')throw Error('fixture did not start');
     let max=0,axis=1,shift=0,fitSamples=0,look=new Set(),plant,plantTravel=0,contact=false,gloveFrames=0;
     for(let i=0;i<3600;i++){
      const time=c.sim.t-c.bs.t0, fine=c.sim.phase==='delivery'||(c.bs.state==='shot'&&time<.58);
      c.tick(fine?1/120:(c.sim.phase==='hit'||c.sim.phase==='dead'?1/30:1/60));
      const s=c.pro3dState(),at=c.sim.t-c.bs.t0;
      if(s.angle?.kind==='delivery')look.add(s.angle.id);
      contact||=c.ball.hit;
      if(i%4===0){
       rig.dress.update({t:c.sim.t});
       const pad=px(rig,'sh-pro-pad-l');
       if(pad){const k=wp(rig.b.legL[1]),ank=wp(rig.b.legL[2]),y=V().set(0,1,0).applyQuaternion(pad.getWorldQuaternion(new T.Quaternion()));
        axis=Math.min(axis,y.dot(k.clone().sub(ank).normalize()));shift=Math.max(shift,wp(pad).distanceTo(k.lerp(ank,.5)));fitSamples++}
       if(l?.userData.shHolding&&r?.userData.shHolding&&(c.bs.state==='stance'||(c.bs.state==='shot'&&at>=.17&&at<=.53))){
        gloveFrames++;max=Math.max(max,wp(l).distanceTo(c.bat.localToWorld(V().set(0,hand==='left'?.07:.21,0))),wp(r).distanceTo(c.bat.localToWorld(V().set(0,hand==='left'?.21:.07,0))));
       }
       if(c.bs.state==='shot'&&c.bs.plan.moveFoot==='front'&&at>=.195&&at<=.265){
        const an=wp(rig.b[hand==='left'?'legR':'legL'][2]);plant??=an.clone();plantTravel=Math.max(plantTravel,an.distanceTo(plant));
       }
      }
      if(i>30&&c.sim.phase==='idle')break;
     }
     rounds.push({shot,hand,max,axis,shift,fitSamples,look:[...look],plantTravel,contact,gloveFrames,phase:c.sim.phase});
    }
    const catches=[];
    c.setLook('bat',null,null,'SH PRO QA',{battingStyle:'right'});
    for(const spin of filter?[]:[true,false]){
     c.setBowlType(spin);c.camModeSet('bowl');c.setDelivery('shortwide');c.setShot('leave');c.target(null);
     for(let j=0;j<300;j++)c.tick(1/120);
     c.bowl();const phases=new Set();let drift=0,last,reachGap=null,sec=false,lastFree=null,before=0,worstWrist=0,wristCount=0,worstTurn=0,lastQ=null;
     for(let i=0;i<3200;i++){
      c.tick(1/120);const s=c.pro3dState().keeper;
      phases.add(s.stage);if(s.stage==='receive'){lastFree=c.ball.p.clone();before++}
      assertFinite(c.ball.p);
      if(s.stage==='receive'||s.stage==='secure'){
       const kr=c.fielders[0].rig;kr.dress.update({t:c.sim.t});
       for(const [key,side] of [['armL','l'],['armR','r']]){
        const pocket=px(kr,'sh-pro-keeper-'+side);
        if(pocket&&pocket.parent){
         const q=pocket.parent.getWorldQuaternion(new T.Quaternion());
         const fore=wp(kr.b[key][2]).sub(wp(kr.b[key][1])).normalize();
         const glove=V().set(0,1,0).applyQuaternion(q);
         worstWrist=Math.max(worstWrist,glove.angleTo(fore));wristCount++;
         if(side==='l'){if(lastQ)worstTurn=Math.max(worstTurn,lastQ.angleTo(q));lastQ=q}
        }
       }
      }
      if(s.stage==='secure'&&s.capture){
       if(!sec&&lastFree)drift=c.ball.p.distanceTo(lastFree);
       sec=true;
       if(i%6===0){const kr=c.fielders[0].rig;kr.dress.update({t:c.sim.t});
        const a=px(kr,'sh-pro-keeper-l'),b=px(kr,'sh-pro-keeper-r');
        if(a&&b)reachGap=wp(a).lerp(wp(b),.5).distanceTo(c.ball.p)}
       if(reachGap!==null&&before>0&&i>10&&s.secureAge>.22){c.render();break}
      }
      if(i>30&&c.sim.phase==='idle')break;
     }
     let recoverFrames=0,opened=false,reset=false,previousWidth=0;
     for(let i=0;i<840;i++){
      c.tick(1/120);const s=c.pro3dState().keeper;
      if(s.stage==='recover'){
       recoverFrames++;
       if(recoverFrames>1&&s.pose.pocketWidth>previousWidth+.00005)opened=true;
       previousWidth=s.pose.pocketWidth;
      }
      if(recoverFrames&&s.stage==='ready'){reset=s.pose.closure===0&&s.pose.pocketWidth>.22;break}
     }
     catches.push({spin,phases:[...phases],drift,reachGap,before,last,worstWrist,worstTurn,wristCount,recoverFrames,opened,reset});
    }
    function assertFinite(v){if(!v.toArray().every(Number.isFinite))throw Error('invalid ball coordinates')}
    c.camModeSet('auto');c.setShot('cover');c.setDelivery('full');c.bowl();
    for(let i=0;i<500;i++){c.tick(1/120);if(c.pro3dState().angle?.kind==='delivery')break}
    c.render();
    return {perf,rounds,catches};
   },{baseline:!!process.env.SH_PRO_BASELINE,filter:process.env.SH_PRO_SHOT_FILTER||''});
   console.log(JSON.stringify({width,wallMs:Date.now()-started,...qa}));
   assert.deepEqual(errors,[]);
   if(!process.env.SH_PRO_BASELINE){
    assert.equal(qa.rounds.length,process.env.SH_PRO_SHOT_FILTER?1:5);
    for(const o of qa.rounds){
     assert.ok(o.gloveFrames>10&&o.max<.032,JSON.stringify(o)+' grip');
     assert.ok(o.fitSamples>15&&o.axis>.995&&o.shift<.095,JSON.stringify(o)+' pad');
     assert.ok(o.look.length===1,JSON.stringify(o)+' stable camera');
     if(o.shot!=='pull')assert.ok(o.plantTravel<.025,JSON.stringify(o)+' planted foot');
    }
    assert.ok(qa.rounds.filter(o=>o.contact).length>=(process.env.SH_PRO_SHOT_FILTER?1:4),'swept bat contact');
    for(const o of qa.catches){
     assert.deepEqual(o.phases,['ready','receive','secure']);
     assert.ok(o.wristCount>12&&o.worstWrist<1.2&&o.worstTurn<.6,JSON.stringify(o)+' keeper wrist motion');
     assert.ok(o.recoverFrames>24&&o.opened&&o.reset,JSON.stringify(o)+' keeper recovery');
     assert.ok(o.before>2&&o.drift<.42&&o.reachGap<.16&&o.reachGap!=null,JSON.stringify(o)+' keeper');
    }
    if(process.env.SH_PRO_IMAGE_PREFIX)await page.screenshot({path:process.env.SH_PRO_IMAGE_PREFIX+'-'+width+'.png'});
   }else if(process.env.SH_PRO_IMAGE_PREFIX)await page.screenshot({path:process.env.SH_PRO_IMAGE_PREFIX+'-'+width+'.png'});
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
