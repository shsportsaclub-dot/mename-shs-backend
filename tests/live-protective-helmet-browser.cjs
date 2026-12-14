const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const path = require('node:path');
const pub = path.resolve(__dirname, '../public');
const origin = 'https://scoring-heroes-helmet.test';
const th = 'https://unpkg.com/three@0.169.0/';
const MIME = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml'};

(async () => {
  assert.ok(process.env.SH_THREE_DIST, 'Install Three.js 0.169.0 locally and set SH_THREE_DIST');
  const browser = await chromium.launch({executablePath:process.env.SH_CHROMIUM||undefined,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
      userAgent:'Mozilla/5.0 (Linux; Android 14; wv) ScoringHeroesApp Mobile'});
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{}});
    await page.route('**/*', async route=>{
      const u=new URL(route.request().url());
      if(u.href.startsWith(th))return route.fulfill({path:path.join(process.env.SH_THREE_DIST,u.pathname.slice('/three@0.169.0/'.length)),
        contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
      if(u.origin!==origin)return route.abort();
      if(u.pathname.startsWith('/api/'))return route.fulfill({status:404,body:''});
      const p=path.resolve(pub,'.'+u.pathname);
      if(!p.startsWith(pub+path.sep))return route.abort();
      try {return await route.fulfill({body:await fs.readFile(p),contentType:MIME[path.extname(p)]??'application/octet-stream'})}
      catch {return route.fulfill({status:404,body:''})}
    });
    await page.goto(origin+'/shb/game.html?mode=embed&faceid=1&motion=natural&look=natural&sky=day&snd=0');
    await page.waitForFunction(()=>window.CRK, null,{timeout:35000});
    const actual=await page.evaluate(async()=>{
      CRK.manual=true;
      await CRK.realPlayers({base:'/vendor/',moc:false,more:false});
      const visibleHelmet = rig=>{
        let h=rig.root.getObjectByName('cricket_helmet_mesh');
        if(!h||!h.children.some(x=>x.isMesh||x.isGroup))return false;
        for(;h;h=h.parent)if(!h.visible)return false;
        return true;
      };
      const modes=[];
      for(const spin of [false,true,false]){
        CRK.setBowlType(spin);
        CRK.tick(1/60);CRK.render();
        modes.push({spin,striker:visibleHelmet(CRK.batterRig()),nonStriker:visibleHelmet(CRK.extras.find(e=>e.ns).rig),
          keeper:visibleHelmet(CRK.fielders.find(f=>f.kind==='k').rig),bowler:visibleHelmet(CRK.bowler.rig)});
      }
      return modes;
    });
    assert.deepEqual(errors,[]);
    assert.deepEqual(actual,[
      {spin:false,striker:true,nonStriker:true,keeper:false,bowler:false},
      {spin:true,striker:true,nonStriker:true,keeper:true,bowler:false},
      {spin:false,striker:true,nonStriker:true,keeper:false,bowler:false},
    ],'default live batters keep the SH grille helmet across bowling changes; close keeper gets it only when standing up');
    console.log('390px Android: real rig renders SH helmets on both batters, plus keeper only for stand-up position');
    const fit=await page.evaluate(async()=>{
      const T=await import('https://unpkg.com/three@0.169.0/build/three.module.js');
      const c=CRK, rig=c.batterRig(), p=o=>o.getWorldPosition(new T.Vector3());
      const pocketL=rig.root.getObjectByName('sh-bat-grip-l'),pocketR=rig.root.getObjectByName('sh-bat-grip-r');
      const shirtProfiles=[];
      rig.root.traverse(m=>{if(m.material?.name==='Football shirt')shirtProfiles.push(m.geometry.userData.shSleeveFit||null)});
      if(!pocketL||!pocketR)return {missingGrip:true,shirtProfiles};
      const shots=[];
      c.setVoice(false);c.wicketShow(false);c.setLofted(false);c.camModeSet('bowl');
      let seed=37; Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      for(const [shot,ball,spin] of [['defend','good',true],['cover','full',false],['flick','pads',false]]){
        c.setBowlType(spin);c.setDelivery(ball);c.setShot(shot);c.target(1);
        const max={l:0,r:0},seen=new Set(),bands={guard:0,impact:0,finish:0};let worst;
        const gap=(pocket,y)=>p(pocket).distanceTo(c.bat.localToWorld(new T.Vector3(0,y,0)));
        const sample=()=>{
          if(!pocketL.userData.shHolding||!pocketR.userData.shHolding)return;
          rig.dress.update({t:c.sim.t});
          seen.add(c.bs.state);
          const time=c.sim.t-c.bs.t0;
          if(c.bs.state==='stance')bands.guard++;
          if(c.bs.state==='shot' && time>=.23 && time<=.30)bands.impact++;
          if(c.bs.state==='shot' && time>=.31 && time<=.57)bands.finish++;
          max.l=Math.max(max.l,gap(pocketL,.21));const gr=gap(pocketR,.07);if(gr>max.r){max.r=gr;worst=[c.sim.phase,c.bs.state,+(c.sim.t-c.bs.t0).toFixed(3)]}
        };
        c.tick(1/120);sample();c.bowl();
        for(let i=0;i<3400;i++){
          c.tick(1/120);
          if(c.sim.phase==='runup'||(c.bs.state==='shot' && c.sim.t-c.bs.t0 <= .62))sample();
          if(i>15&&c.sim.phase==='idle')break;
        }
        c.render();shots.push({shot,max,seen:[...seen],phase:c.sim.phase,worst,bands});
      }
      return {missingGrip:false,shirtProfiles,shots};
    });
    assert.equal(fit.missingGrip,false,'both rendered glove pockets must have contact markers');
    assert.ok(fit.shirtProfiles.includes('athletic-seam'),'fit applied to the on-field live shirt');
    console.log(JSON.stringify(fit));
    for(const s of fit.shots){
      assert.equal(s.phase,'idle',s.shot+' finished');
      assert.ok(s.seen.includes('shot')&&s.bands.guard>2&&s.bands.impact>2&&s.bands.finish>2,s.shot+' exercised guard, contact and follow-through: '+JSON.stringify(s.bands));
      assert.ok(s.max.l<.032&&s.max.r<.032,s.shot+' visible pocket/handle contact gap: '+JSON.stringify(s));
    }
    assert.deepEqual(errors,[]);
    if(process.env.SH_GEAR_SCREEN) await page.screenshot({path:process.env.SH_GEAR_SCREEN});
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
