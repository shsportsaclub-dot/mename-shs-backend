const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:net');
const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

const fixture='ykme965c08864', wa='Western Australia Women', sa='SA Scorpions Women';
const repository = path.resolve(__dirname, '..');
(async () => {
  let batting=wa;
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const temp = await mkdtemp(path.join(tmpdir(), 'sh-wncl-qa-'));
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, [path.join(repository, 'server.js')], {
    cwd: temp, env: { PATH: process.env.PATH, HOME: temp, PORT: String(port), TRACKER: '0', DATA_FILE: path.join(temp, 'db.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(server, 'exit');
  const fixtureApi = url => {
    const id = url.searchParams.get('id');
    if (url.pathname === '/api/live') return { matches: ['another-wncl-match'].map(id => ({
      id, name: sa + ' vs ' + wa, type: 'odi', venue: 'Karen Rolton Oval', started: true, women:true,
      ended: false, teams: [{ name: sa, short:'SA-W' }, { name: wa, short:'WA-W' }],
    })) };
    if (url.searchParams.get('ep') === 'match_scorecard') return { ok: true, data: {
      scorecard: [{ inning: batting + ' Inning 1', totals: { r: 12, w: 0, o: 2, rr: 6 }, batting: [], bowling: [] }],
    }};
    if (url.searchParams.get('ep') === 'match_info') return { ok: true, data: { id, name: sa + ' vs ' + wa, matchType: 'odi', venue: 'Karen Rolton Oval', score:[{inning:batting+' Inning 1',r:12,w:0,o:2}]}};
    return {};
  };
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 35; i++) {
      ready = await fetch(origin + '/health').then(v => v.ok, () => false);
      if (ready) break;
      await new Promise(r => setTimeout(r, 150));
    }
    assert.ok(ready, 'Scoring Heroes HTTP server is running');
    const mod = await fetch(origin + '/vendor/shfixturekits.js');
    assert.equal(mod.status, 200, 'the actual server serves the new module');
    assert.match(mod.headers.get('content-type'), /javascript/);
    browser = await chromium.launch({ ...(process.env.SH_CHROMIUM ? { executablePath: process.env.SH_CHROMIUM } : {}),
      args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 850, height: 510 } });
    const errors = [];
    await page.addInitScript(()=>{if(location.pathname.includes('/game.html')){window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{}}});
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    page.on('console', m => { if (/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(m.text())) errors.push(m.text()); });
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/api/')) return route.fulfill({ json: fixtureApi(new URL(url)) });
      if (url.startsWith(origin + '/')) return route.continue();
      const prefix = 'https://unpkg.com/three@0.169.0/';
      if (!url.startsWith(prefix)) return route.abort();
      if (!process.env.SH_THREE_DIST) return route.continue();
      return route.fulfill({ path: path.join(process.env.SH_THREE_DIST, url.slice(prefix.length)), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
    });
    const load = async id => {
      await page.goto(origin + '/virtual-live?id=' + id + '&snd=0&ai=0&only3d=1');
      const handle = await page.locator('iframe#sh3d').elementHandle({ timeout: 20000 });
      const frame = await handle.contentFrame();
      await frame.waitForFunction(() => {
        const c = window.CRK;
        if (!c || !c.batterRig() || !c.batterRig().kitted || !c.bowler.rig.kitted) return false;
        c.manual = true;
        return true;
      }, null, { timeout: 45000,polling:120 });
      return frame;
    };
    const materialState = async frame => frame.evaluate(() => {
      const c = window.CRK;
      const get = (rig, name) => {
        let value = null;
        rig.root.traverse(m => {
          if (m.material?.name === name) value = { id: m.material.userData.shFixtureKit || null, color: '#' + m.material.color.getHexString(), fit:m.geometry?.userData?.shMatchFit || null };
        });
        return value;
      };
      return {
        bat: get(c.batterRig(), 'Football shirt'),
        bowl: get(c.bowler.rig, 'Football shirt'),
        batPants: get(c.batterRig(), 'Trousers'),
        bowlPants: get(c.bowler.rig, 'Trousers'),
        keeperKit: c.fielders.filter(x=>x.kind==='k').flatMap(({rig})=>{
          const values=[];rig.root.traverse(m=>{if(m.name==='sh-shirt-cloth')values.push(m.material.userData.shFixtureKit||null)});return values;
        }),
        head: (()=>{let shell=null;c.batterRig().root.traverse(m=>{if(m.userData?.shFixtureShell)shell=m.userData.shFixtureShell});return shell})(),

      };
    });
    const snap = async (frame, name) => {
      const png = await frame.evaluate(() => {
        for (let i = 0; i < 8; i++) window.CRK.tick(1/60);
        return window.__shbShot('image/png');
      });
      assert.ok(png.startsWith('data:image/png;base64,') && png.length > 10000, '3D canvas renders a frame');
      if (process.env.SH_KIT_SHOTS) await require('node:fs/promises').writeFile(path.join(process.env.SH_KIT_SHOTS, name + '.png'), Buffer.from(png.split(',')[1], 'base64'));
      return png;
    };
    let frame=await load(fixture), mat=await materialState(frame);
    assert.deepEqual(mat.bat,{id:'wncl-wa-1214',color:'#edbd29',fit:'clean-waist'});
    assert.deepEqual(mat.bowl,{id:'wncl-sa-1214',color:'#c72237',fit:'clean-waist'});
    assert.equal(mat.batPants.color,'#19202a');
    assert.equal(mat.bowlPants.color,'#17243e');
    assert.equal(mat.head,'#19202a');
    assert.deepEqual(mat.keeperKit,['wncl-sa-1214']);
    const first=await snap(frame,'wa-batting');
    batting=sa;
    await frame.waitForFunction(()=>CRK.teams.A.fixtureKit==='wncl-sa-1214',null,{timeout:25000,polling:120});
    mat=await materialState(frame);
    assert.equal(mat.bat.id,'wncl-sa-1214'); assert.equal(mat.bowl.id,'wncl-wa-1214');
    assert.equal(mat.batPants.color,'#17243e'); assert.equal(mat.bowlPants.color,'#19202a');
    assert.deepEqual(mat.keeperKit,['wncl-wa-1214']);
    assert.equal(mat.head,'#c72237');
    assert.notEqual(await snap(frame,'sa-batting'),first);
    await page.setViewportSize({width:390,height:760});
    frame=await load(fixture);
    assert.equal((await materialState(frame)).bat.id,'wncl-sa-1214');
    await snap(frame,'sa-mobile');
    frame=await load('another-wncl-match');
    assert.equal((await materialState(frame)).bat.id,null);
    assert.equal((await materialState(frame)).head,null);
    assert.deepEqual(errors,[]);
    console.log('WNCL 3D jerseys verified: two innings, both model rigs, waist fit, helmet, mobile, and isolation.');
  } finally { if (browser) await browser.close(); server.kill(); await exited; await rm(temp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
