const assert=require('node:assert/strict');
const {chromium}=require(process.env.SH_PLAYWRIGHT_MODULE||'playwright');
const BASE=process.env.SH_HUMAN_PREVIEW_URL||'http://127.0.0.1:4174';
const chromiumArgs=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'];

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:chromiumArgs});
 try {
   for(const viewport of [{width:1280,height:720},{width:390,height:780}]){
    const page=await browser.newPage({viewport});
    const problems=[];
    page.on('pageerror',e=>problems.push(e.message));
    page.on('requestfailed',r=>{if(r.url().match(/three.module|presentation.mjs/))problems.push(r.url()+': '+r.failure().errorText);});
    try {
      await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:25000});
      await page.getByRole('button',{name:'Play one over'}).isEnabled({timeout:25000}).catch(()=>false);
      await page.waitForFunction(()=>document.querySelector('[data-scene=reference]')?.disabled===false,{},{timeout:30000});
      const frame=page.frames().find(f=>f.url().includes('/shb/game.html?'));
      assert.ok(frame);
      await frame.waitForFunction(()=>window.__shHumanReview&&window.SH_HUMAN_ADAPTER,{},{timeout:12000});
      const init=await frame.evaluate(()=>window.__shHumanReview.state().score);
      await page.getByRole('button',{name:'Play one over'}).click({force:true,timeout:20000});
      await frame.waitForFunction(()=>window.__shHumanReview.state().trace.some(c=>c.phase==='release'),{},{timeout:35000});
      const sample=await frame.evaluate(()=>({state:window.__shHumanReview.state(),body:document.body.className,
        canvas:[...document.querySelectorAll('canvas')].some(c=>c.width>200&&c.height>180)}));
      assert.equal(sample.body.includes('embed'),true);assert.ok(sample.canvas);
      const first=sample.state.trace.find(c=>c.phase==='release');
      assert.ok(first.rig?.active && first.rig.ball.every(Number.isFinite));
      assert.deepEqual(sample.state.score,init);
      if(process.env.SH_HUMAN_CAPTURE_DIR)await page.screenshot({path:`${process.env.SH_HUMAN_CAPTURE_DIR}/human-${viewport.width}.png`});
      if(viewport.width===1280){
        await page.getByText('Rehearsal complete').waitFor({timeout:170000});
        const state=await frame.evaluate(()=>window.__shHumanReview.state());
        assert.equal(state.trace.filter(c=>c.phase==='release').length,6);
        assert.equal(new Set(state.trace.filter(c=>c.phase==='release').map(c=>c.eventId)).size,6);
        assert.equal(state.trace.filter(c=>c.phase==='boundary').length,2);
        assert.deepEqual(state.score,init);
        assert.match(await frame.locator('#sh-human-result').textContent(),/^12\/0 · 1\.0 OV/);
        await page.getByRole('button',{name:'Replay last ball'}).click({force:true,timeout:20000});
        await page.getByText('Replay complete · score unchanged').waitFor({timeout:40000});
        assert.match(await frame.locator('#sh-human-result').textContent(),/^12\/0 · 1\.0 OV/);
        assert.deepEqual(await frame.evaluate(()=>window.__shHumanReview.state().score),init);
        await page.getByRole('button',{name:'Play variations'}).click({force:true,timeout:20000});
        await frame.waitForFunction(()=>window.__shHumanReview.state().trace.some(c=>c.phase==='grounding'),{},{timeout:80000});
        const run=await frame.evaluate(()=>window.__shHumanReview.state().trace);
        const ball=run.find(c=>c.phase==='grounding').eventId;
        const cues=run.filter(c=>c.eventId===ball);
        for(const [phase,ownership] of Object.entries({release:'free',pickup:'fielder',throw:'free',receive:'keeper'})){
          const sample=cues.find(c=>c.phase===phase)?.rig;
          assert.equal(sample?.ownership,ownership,phase+': '+JSON.stringify(sample));
          assert.ok(sample.ball.every(Number.isFinite),phase);
        }
        const tips=cues.find(c=>c.phase==='grounding').rig.groundTips;
        console.log('Rehearsal single contacts', JSON.stringify({pickup:cues.find(c=>c.phase==='pickup').rig.ball, tips}));
        assert.ok(tips.striker[1]>=-.02&&tips.striker[1]<=.055,JSON.stringify(tips));
        assert.ok(tips.nonStriker[1]>=-.02&&tips.nonStriker[1]<=.055,JSON.stringify(tips));
        assert.ok(tips.striker[2]<tips.creases[0]&&tips.nonStriker[2]>tips.creases[1],JSON.stringify(tips));
      }
      assert.deepEqual(problems,[]);
      console.log(`Human Mode rehearsal ${viewport.width}px passed`);
    } finally {if(problems.length)console.error(viewport.width,problems);await page.close();}
   }
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
