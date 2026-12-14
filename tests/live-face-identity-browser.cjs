const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {createServer}=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const sharp=require('sharp');
(async()=>{
 const sock=createServer().listen(0,'127.0.0.1');await once(sock,'listening');const port=sock.address().port;await new Promise(r=>sock.close(r));
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'sh-face-web-')), base='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,[path.resolve(__dirname,'../server.js')],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,PORT:String(port),SESSION_SECRET:'qa',TRACKER:'0',DATA_FILE:path.join(dir,'db.json')},stdio:'ignore'});
 const ended=once(child,'exit');let browser;
 try{
  for(let n=0;n<40;n++){if(await fetch(base+'/health').then(x=>x.ok,()=>false))break;await new Promise(r=>setTimeout(r,120))}
  const tex=await sharp({create:{width:52,height:52,channels:3,background:'#ce958e'}}).jpeg().toBuffer();
  browser=await chromium.launch({...(process.env.SH_CHROMIUM?{executablePath:process.env.SH_CHROMIUM}:{}),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:460,height:390}});
  // Run one real frame on demand, instead of making software WebGL draw during every assertion.
  await page.addInitScript(()=>{if(location.pathname.includes('/game.html')){window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{}}});
  const err=[];page.on('pageerror',e=>{err.push(e.message);console.error(e.message)});page.on('console',m=>{if(/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(m.text()))err.push(m.text())});
  await page.route('**/*',r=>{
   const href=r.request().url(),u=new URL(href);
   if(href===base+'/face-qa')return r.fulfill({contentType:'text/html',body:`<iframe width="440" height="380" src="/shb/game.html?mode=embed&faceid=1&look=natural"></iframe><script>
     addEventListener('message',e=>{if(e.data?.shb3d==='ready')e.source.postMessage({shb3d:'teams',A:{name:'Test Team A',col:'#123abc'},B:{name:'Test Team B',col:'#bc3456'},fixture:{type:'test'}},location.origin)});
     window.confirmRole=(id)=>document.querySelector('iframe').contentWindow.postMessage({shb3d:'look',who:'bat',name:'Same Test Name',playerId:id,strictFace:true},location.origin);
     window.statureFixture=(id)=>document.querySelector('iframe').contentWindow.postMessage({shb3d:'teams',A:{name:'Dubai Capitals',col:'#17449b'},B:{name:'Abu Dhabi Knight Riders',col:'#3a225d'},fixture:{id,type:'t20'}},location.origin);
     window.bowlerId=(id,fixtureId)=>document.querySelector('iframe').contentWindow.postMessage({shb3d:'look',who:'bowl',name:'Same display name',playerId:id,strictFace:true,fixtureId},location.origin);
     </script>`});
   if(href.startsWith(base+'/api/avatar-face?')){
    const id=u.searchParams.get('playerId');
    if(!['ykfirst','ykslow','yknew'].includes(id))return r.fulfill({status:404,body:''});
    const send=()=>r.fulfill({status:200,body:tex,contentType:'image/jpeg',headers:{'x-face-revision':id}});
    return id==='ykslow'?new Promise(res=>setTimeout(()=>res(send()),1200)):send();
   }
   if(href.startsWith(base+'/'))return r.continue();
   const pre='https://unpkg.com/three@0.169.0/';
   if(!href.startsWith(pre)||!process.env.SH_THREE_DIST)return r.abort();
   return fs.readFile(path.join(process.env.SH_THREE_DIST,href.slice(pre.length))).then(body=>r.fulfill({body,contentType:'application/javascript',headers:{'access-control-allow-origin':'*'}}),()=>r.abort());
  });
  await page.goto(base+'/face-qa',{waitUntil:'domcontentloaded'});
  const handle=await page.locator('iframe').elementHandle({timeout:25000});
  const f=await handle.contentFrame();
  await f.waitForFunction(()=>window.CRK?.batterRig()?.bodyIx==='face-compatible',null,{timeout:30000,polling:90});
  const pair=await f.evaluate(()=>[CRK.teams.A.col,CRK.teams.B.col]);
  assert.deepEqual(pair,['#f8f7f0','#f8f7f0']);
  const fit=await f.evaluate(()=>{
     const roles=[CRK.batterRig(),CRK.bowler.rig];
     return roles.map(r=>{let skirt=false,pants=null;r.root.traverse(o=>{
       if(o.material?.name==='Football shirt')skirt ||= o.geometry?.userData?.shMatchDrape===true;
       if(o.material?.name==='Trousers')pants='#'+o.material.color.getHexString();
     });return {skirt,pants}});
  });
  assert.deepEqual(fit,[{skirt:true,pants:'#f1f0e9'},{skirt:true,pants:'#f1f0e9'}]);
  const wait=async(id,applied)=>f.waitForFunction(({id,applied})=>{const a=CRK.matchFaceState().bat;return a?.id===id&&a?.applied===applied;},{id,applied},{timeout:10000,polling:50});
  const set=id=>page.evaluate(i=>confirmRole(i),id);
  await set('ykfirst');await wait('ykfirst',true);
  await set('ykslow');await wait('ykslow',false);
  assert.ok(!await f.evaluate(()=>Boolean(CRK.batterRig().root.userData.clearFacePatch)));
  await set('yknew');await wait('yknew',true);
  await page.waitForTimeout(1350);
  assert.deepEqual(await f.evaluate(()=>CRK.matchFaceState().bat),{id:'yknew',applied:true});
  await set('ykmissing');await wait('ykmissing',false);
  assert.ok(!await f.evaluate(()=>Boolean(CRK.batterRig().root.userData.clearFacePatch)));
  const setBowler=async id=>{
    await page.evaluate(i=>bowlerId(i),id);
    await f.waitForFunction(i=>CRK.matchFaceState().bowl?.id===i,id);
  };
  const head=()=>f.evaluate(()=>{
    CRK.tick(.016);
    const r=CRK.bowler.rig;
    CRK.render();
    return {y:r.b.head.getWorldPosition(r.root.position.clone()).y,
      measured:r.root.userData.shVerifiedStatureCm||null,face:CRK.matchFaceState().bowl?.applied};
  });
  await page.evaluate(()=>statureFixture('ykm70b73b6564'));
  await setBowler('ykunknown');
  const neutral=await head();
  await setBowler('ykp7eda546d6d');
  const holder=await head();
  assert.equal(holder.measured,200.66);
  assert.ok(holder.y>neutral.y+.12,'verified stature raises actual rendered head position');
  assert.equal(holder.face,false,'height is not portrait approval');
  for(let n=0;n<4;n++)await head();
  await setBowler('ykother');
  const switched=await head();
  assert.equal(switched.measured,null,'other player cannot inherit stature by name');
  assert.ok(Math.abs(switched.y-neutral.y)<.025);
  await page.evaluate(()=>statureFixture('another-fixture'));
  await f.waitForFunction(()=>CRK.matchFaceState().bowl?.id==='');
  await page.evaluate(()=>{bowlerId('ykp7eda546d6d','another-fixture');bowlerId('ykoldqueued','ykm70b73b6564');});
  await f.waitForFunction(()=>CRK.matchFaceState().bowl?.id==='ykp7eda546d6d');
  await page.waitForTimeout(80);
  assert.equal(await f.evaluate(()=>CRK.matchFaceState().bowl?.id),'ykp7eda546d6d','late roles from previous fixture must not overwrite the current actor');
  assert.equal((await head()).measured,null,'pilot is bound to the exact fixture');
  assert.deepEqual(err,[]);
  console.log('Browser verified: actual embedded 3D actor, Test whites, stale faces rejected, verified Holder stature changes the rig and resets on swap.');
 }finally{if(browser)await browser.close();child.kill();await ended;await fs.rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
