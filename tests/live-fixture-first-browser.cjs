const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:net');
const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

(async () => {
  const listener = createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port = listener.address().port, origin = 'http://127.0.0.1:'+port;
  await new Promise(resolve => listener.close(resolve));
  const tmp = await mkdtemp(path.join(tmpdir(),'sh-live-fixture-first-'));
  const child = spawn(process.execPath,[path.resolve(__dirname,'../server.js')],{cwd:tmp,env:{
    PATH:process.env.PATH, HOME:tmp, PORT:String(port), SESSION_SECRET:'qa-generated',
    TRACKER:'0', DATA_FILE:path.join(tmp,'db.json')
  },stdio:'ignore'});
  const ended = once(child,'exit');
  let browser;
  try {
    for(let i=0;i<50;i++){
      if(await fetch(origin+'/health').then(r=>r.ok,()=>false))break;
      await new Promise(r=>setTimeout(r,100));
    }
    browser=await chromium.launch(process.env.SH_CHROMIUM?{executablePath:process.env.SH_CHROMIUM}:{});
    const page=await browser.newPage({ viewport:{width:390,height:720} });
    const id='ykmqa-fixture-1', p='ykpqa-bowler-1', sk='ykpqa-striker-1';
    const m={id,name:'QA India vs QA Australia',type:'t20',teams:[
      {name:'QA India',short:'QIN'},{name:'QA Australia',short:'QAU'}
    ],venue:'QA Ground',started:true,status:'Match live',score:[{inning:'QA India Inning 1',r:20,w:0,o:2}]};
    const inning={inning:'QA India Inning 1',totals:{r:20,w:0,o:2,rr:10},extras:{},partnerships:[],
      batting:[{batsman:{id:sk,name:'QA Striker'},r:20,b:12,strike:'S',on:true,'dismissal-text':'not out'}],
      bowling:[{bowler:{id:p,name:'QA Bowler'},r:20,o:2,w:0,eco:10}]};
    await page.route('**/*', async route => {
      const u=new URL(route.request().url());
      if(u.origin!==origin) return route.abort();
      if(u.pathname==='/shb/game.html')return route.fulfill({contentType:'text/html',body:`<!doctype html><script>
        window.messages=[];
        addEventListener('message',e=>{if(e.source===parent && e.origin===location.origin)messages.push(e.data)});
        setTimeout(()=>parent.postMessage({shb3d:'ready'},location.origin),250);
      </script>`});
      if(u.pathname==='/api/live')return route.fulfill({json:{ok:true,matches:[m]}});
      if(u.pathname.startsWith('/api/')){
        const ep=u.searchParams.get('ep');
        return route.fulfill({json:{ok:true,data:ep==='match_scorecard'?{scorecard:[inning]}:
          ep==='match_bbb'?{bbb:[{id:'1.1.6',inning:1,over:1,ball:6,runs:1,batsman:'QA Striker',bowler:'QA Bowler',score:'20/0',team:'QA India'}]}:
            ep==='match_info'?m:null}});
      }
      return route.continue();
    });
    await page.goto(origin+'/virtual-live?id='+id+'&snd=0&ai=0&only3d=1');
    const frame=await (await page.locator('iframe#sh3d').elementHandle({timeout:12000})).contentFrame();
    await frame.waitForFunction(b=>window.messages?.some(m=>m.shb3d==='teams')&&
      window.messages.some(m=>m.shb3d==='look'&&m.playerId===b),p,{timeout:12000});
    const messages=await frame.evaluate(()=>window.messages);
    const setup=messages.findIndex(m=>m.shb3d==='teams'&&m.fixture?.id===id);
    const actor=messages.findIndex(m=>m.shb3d==='look'&&m.playerId===p);
    assert.ok(setup>=0 && actor>setup,'fixture context must reach the child before the exact player');
    assert.equal(messages[actor].fixtureId,id,'strict turns carry the exact fixture with the player');
    assert.ok(messages.some(m=>m.shb3d==='look'&&m.playerId===sk&&m.fixtureId===id),
      'the same contract holds for the striker as well as the bowler');
    console.log('Live 3D initial handshake sends exact fixture before exact actors.');
  } finally {
    if(browser)await browser.close();
    child.kill(); await ended; await rm(tmp,{recursive:true,force:true});
  }
})().catch(error=>{ console.error(error);process.exitCode=1 });
