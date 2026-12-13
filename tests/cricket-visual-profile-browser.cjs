const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { createReadStream, statSync, writeFileSync } = require('node:fs');
const { once } = require('node:events');
const path = require('node:path');
const root = path.resolve(__dirname, '../public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp' };

(async () => {
  const server = createServer((req, res) => {
    const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
    try {
      if (!file.startsWith(root + path.sep) || !statSync(file).isFile()) throw Error();
      res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      createReadStream(file).pipe(res);
    } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const th = 'https://unpkg.com/three@0.169.0/';
  const browser = await chromium.launch({ ...(process.env.SH_CHROMIUM ? { executablePath: process.env.SH_CHROMIUM } : {}),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 860, height: 540 } });
    const errors = [], gpuErrors = [];
    page.on('console', m=>{ if(m.type()==='error' && /WebGL|Shader|THREE/i.test(m.text())) gpuErrors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const u = route.request().url();
      if (u.startsWith(origin + '/api/')) return route.fulfill({ json: {} });
      if (u.startsWith(origin + '/')) return route.continue();
      if (u.startsWith(th) && process.env.SH_THREE_DIST) {
        return route.fulfill({ path: path.join(process.env.SH_THREE_DIST, u.slice(th.length)), contentType: 'text/javascript',
          headers: { 'access-control-allow-origin': '*' } });
      }
      return u.startsWith(th) ? route.continue() : route.abort();
    });

    const pictures = process.env.SH_LOOK_CAPTURES;
    const captures = [];
    for (const viewport of [{width:1000,height:565}, {width:412,height:732}]) {
      await page.setViewportSize(viewport);
      for (const look of ['legacy','natural']) {
        await page.goto(origin + '/shb/game.html?mode=embed&ground=70&motion=natural&look='+look, {waitUntil:'commit',timeout:90000});
        await page.waitForFunction(()=> window.CRK, null, {timeout:90000});
        console.log('Capturing', viewport.width, look);
        const info = await page.evaluate(async (mobile) => {
          const c=window.CRK;
          c.manual=true; c.setVoice(false); c.wicketShow(false); c.setMood('day');
          Object.assign(c.teams.A,{name:'Maldives',col:'#c8102e'});
          Object.assign(c.teams.B,{name:'Thailand',col:'#142bb5'}); c.applyTeams();
          await c.realPlayers({more:false, moc:false, base:'/vendor/'});
          c.bowler.pos.set(.45,0,-23);
          let walkGap=0;
          for(let i=0;i<27;i++){
            c.tick(1/60);
            const r=c.bowler.rig;
            const feet=['L','R'].map(side=>r.b['leg'+side][2].getWorldPosition(r.root.position.clone()).y-r['ank'+side]);
            walkGap=Math.max(walkGap,Math.min(...feet));
          }
          const r=c.bowler.rig, p=r.b.hips.getWorldPosition(r.root.position.clone()), x=p.x, z=p.z;
          window.DCAM=[[x+2.4,1.55,z+5.5],[x,1.0,z],mobile?33:24];
          c.tick(1/60);c.render();
          const materials=[];
          r.root.traverse(o=>{if(o.material&&o.isSkinnedMesh) materials.push([o.material.name,o.material.color?.getHexString(),o.material.userData.shCloth||null,!!o.material.map,!!o.geometry.userData.shSleeveFit])});
          return {kitted:r.kitted&&c.batterRig().kitted,materials,canvas:[document.querySelector('#stage canvas').width,document.querySelector('#stage canvas').height], state:c.state().phase, walkGap};
        },viewport.width<500);
        if(pictures) {
          const snap=await page.evaluate(()=>window.__shbShot('image/png'));
          writeFileSync(pictures+'/'+viewport.width+'-'+look+'-bowler.png',Buffer.from(snap.split(',')[1],'base64'));
          const crease=await page.evaluate(()=>{window.DCAM=null; CRK.camModeSet('bowl'); CRK.tick(1/60);return window.__shbShot('image/png')});
          writeFileSync(pictures+'/'+viewport.width+'-'+look+'-crease.png',Buffer.from(crease.split(',')[1],'base64'));
        }
        const entry={width:viewport.width, look,...info};
        captures.push(entry);
        // Fail on the first real comparison instead of spending time on all viewports.
        assert.equal(entry.materials.find(m=>m[0]==='Football shirt')?.[2], look==='natural'?'natural':null,
          'shirt uses native cloth profile only');
      }
    }
    for(const x of captures){
      assert.ok(x.kitted && x.canvas[0]>=x.width,'actual WebGL with clothed Rocketbox players');
      assert.equal(x.state,'idle','comparison is during a break, with no fake delivery');
      if(x.look==='natural') assert.ok(x.walkGap<.025,'bowler keeps one foot grounded returning to his mark: '+x.walkGap);
      const shirt=x.materials.find(m=>m[0]==='Football shirt'),pants=x.materials.find(m=>m[0]==='Trousers');
      assert.ok(shirt&&pants&&shirt[3]&&pants[3],'original cloth maps remain attached');
      assert.equal(shirt[2],x.look==='natural'?'natural':null,'shirt uses native cloth profile only');
      assert.equal(pants[2],x.look==='natural'?'natural':null,'trousers use native cloth profile only');
      assert.equal(shirt[4],x.look==='natural','the shirt geometry, not just the color, is fitted on the native profile');
    }
    for(const w of [1000,412]){
      const a=captures.find(x=>x.width===w&&x.look==='natural'),b=captures.find(x=>x.width===w&&x.look==='legacy');
      assert.notEqual(a.materials.find(m=>m[0]==='Trousers')[1],b.materials.find(m=>m[0]==='Trousers')[1],'trousers keep more of the team hue');
    }
    assert.deepEqual(errors,[]);
    assert.deepEqual(gpuErrors,[]);
    console.log(JSON.stringify(captures));
  } finally { await browser.close(); server.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
