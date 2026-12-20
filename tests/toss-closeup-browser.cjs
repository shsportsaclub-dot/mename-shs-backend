const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:net');
const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, rm, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

(async () => {
  const id='sh-toss-local-test', name='India vs Bangladesh';
  const teams=[{name:'India',short:'IND'},{name:'Bangladesh',short:'BAN'}];
  const listener=createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port=listener.address().port;
  await new Promise(r=>listener.close(r));
  const tmp=await mkdtemp(path.join(tmpdir(),'sh-toss-qa-'));
  const origin='http://127.0.0.1:'+port;
  const server=spawn(process.execPath,[path.resolve(__dirname,'../server.js')],{cwd:tmp,env:{
    PATH:process.env.PATH, HOME:tmp, PORT:String(port), TRACKER:'0', DATA_FILE:path.join(tmp,'db.json'),
  },stdio:['ignore','pipe','inherit']});
  const exited=once(server,'exit');
  let browser;
  try{
    for(let i=0;i<40;i++){
      if(await fetch(origin+'/health').then(r=>r.ok,()=>false))break;
      await new Promise(r=>setTimeout(r,150));
    }
    assert.equal((await fetch(origin+'/vendor/shtoss-closeup.js')).headers.get('content-type'),'text/javascript; charset=utf-8');
    browser=await chromium.launch({ ...(process.env.SH_CHROMIUM?{executablePath:process.env.SH_CHROMIUM}:{}),
      args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-sandbox'] });
    const page=await browser.newPage({viewport:{width:1100,height:620}});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    page.on('console',m=>{if(/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(m.text()))errors.push(m.text());});
    let confirmed=true, innings=[];
    const fixture=()=>({id,name,type:'t20',teams,venue:'Wankhede Stadium',started:true,ended:false,score:[],
      status:confirmed?'India elected to bat first':'Match ready',time:'2026-12-14T08:30:00'});
    await page.addInitScript(()=>{
      if(location.pathname.includes('/game.html')){
        window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};
      }
    });
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin===origin&&u.pathname.startsWith('/api/')){
        if(u.pathname==='/api/live')return route.fulfill({json:{ok:true,matches:[fixture()]}});
        const ep=u.searchParams.get('ep');
        return route.fulfill({json:{ok:true,data:ep==='match_info'?{
          ...fixture(),tossWinner:null,tossChoice:null
        }:ep==='match_scorecard'?{scorecard:innings}:ep==='match_bbb'?{bbb:[]}:null}});
      }
      if(u.origin===origin)return route.continue();
      const prefix='https://unpkg.com/three@0.169.0/';
      if(!u.href.startsWith(prefix))return route.abort();
      if(!process.env.SH_THREE_DIST)return route.continue();
      return route.fulfill({path:path.join(process.env.SH_THREE_DIST,u.href.slice(prefix.length)),contentType:'text/javascript',
        headers:{'access-control-allow-origin':'*'}});
    });
    const load=async(opt='')=>{
      await page.goto(origin+'/virtual-live?id='+id+'&snd=0&ai=0&only3d=1'+opt);
      const f=await (await page.locator('iframe#sh3d').elementHandle({timeout:15000})).contentFrame();
      await f.waitForFunction(()=>!!window.CRK?.batterRig()?.dress&&!!CRK.bowler.rig?.dress,null,{timeout:35000,polling:100});
      return f;
    };
    const check=async (size,filename)=>{
      await page.setViewportSize(size);
      const frame=await load();
      await frame.waitForFunction(()=>{
        window.CRK.tick(1/60);
        return window.CRK.tossCloseupState().active;
      },null,{timeout:7000,polling:125});
      const {state,shot}=await frame.evaluate(()=>({state:CRK.tossCloseupState(),shot:__shbShot('image/png')}));
      assert.deepEqual(state,{active:true,models:[1,2]});
      assert.ok(shot.startsWith('data:image/png;base64,')&&shot.length>12000);
      assert.match(await page.locator('#board').innerText(),/India[\s\S]*bat first/i);
      if(process.env.SH_TOSS_SHOTS) {
        await writeFile(path.join(process.env.SH_TOSS_SHOTS,filename+'.png'),Buffer.from(shot.split(',')[1],'base64'));
        // Render the real scene again along with the toss graphic.
        await frame.evaluate(()=>{window.__shbShot('image/png');});
      }
      return frame;
    };
    await check({width:1100,height:620},'toss-desktop');
    let frame=await check({width:390,height:720},'toss-phone');
    await page.evaluate(()=>document.querySelector('#sh3d').contentWindow.postMessage({shb3d:'ball',k:'4'},location.origin));
    await frame.waitForFunction(()=>!CRK.tossCloseupState().active&&CRK.state().phase==='runup',null,{timeout:3500,polling:60});
    let delivery;
    for(let k=0;k<4&&!delivery;k++){
      delivery=await frame.evaluate(()=>{
        for(let i=0;i<110;i++)CRK.tick(1/30);
        return CRK.score.balls>0?{runs:CRK.score.runs,balls:CRK.score.balls}:null;
      });
    }
    assert.deepEqual(delivery,{runs:4,balls:1});
    innings=[{inning:'India Inning 1',totals:{r:4,w:0,o:.1,rr:24},batting:[],bowling:[]}];
    frame=await load();
    assert.equal(await frame.evaluate(()=>{CRK.tick(1/60);return CRK.tossCloseupState().active}),false);
    assert.equal(await page.locator('body.sh-toss-shot').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Two distinct human rigs rendered on desktop/phone; first live event preempted the toss and scored four; no toss after play.');
  } finally{
    if(browser)await browser.close();
    server.kill();await exited;await rm(tmp,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
