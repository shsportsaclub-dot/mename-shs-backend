const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { createReadStream, statSync } = require('node:fs');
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
    const errors = [];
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
    await page.goto(origin + '/virtual-live.html?id=motion-fixture&only3d=1&snd=0&ai=0', { waitUntil: 'domcontentloaded' });
    const frame = page.locator('iframe#sh3d');
    await frame.waitFor({ state: 'attached', timeout: 45000 });
    const native = new URL(await frame.getAttribute('src'), origin);
    assert.equal(native.searchParams.get('motion'), 'natural', '3D View requests the natural motion path');
    await page.goto(origin + native.pathname + native.search + '&sky=day', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.CRK, null, { timeout: 45000 });
    const results = await page.evaluate(async (useKit) => {
      const c = window.CRK, g = await import('https://unpkg.com/three@0.169.0/build/three.module.js');
      c.manual = true; c.setVoice(false); c.wicketShow(false); c.camModeSet('bowl');
      if (useKit) {
        await c.realPlayers({ base: '/vendor/' });
        if (!(c.bowler.rig.kitted && c.batterRig().kitted)) throw Error('no Rocketbox roles loaded');
      }
      // deterministic physics inputs; still exercises the production render/rig and sweep tests.
      let seed = 7;
      Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
      const dist = (a,b) => a.distanceTo(b), wp = o => o.getWorldPosition(new g.Vector3());
      const fixtures = [['Left-arm medium', 'full', 'cover'], ['Right-arm fast', 'pads', 'flick'], ['Right-arm offbreak', 'good', 'defend']];
      const out = [];
      for (const [style, type, shot] of fixtures) {
        c.setLook('bowl', null, null, `QA ${style}`, { style }); c.setBowlType(/offbreak/.test(style));
        c.setDelivery(type); c.setShot(shot); c.setLofted(false); c.target(1); c.bowl();
        let release, plantTravel, handover, timingError, batPlantTravel, wasHit = false, lastAnkle, maxAnkleStep = 0, maxRecoveryStep = 0, lastHip;
        for(let i = 0; i < 4200; i++) {
          c.tick(1 / 120);
          const { bw, bs, ball } = c;
          const p = bw.R, rig = c.bowler.rig;
          const a = wp(rig.b[p.side > 0 ? 'legL' : 'legR'][2]), hip = wp(rig.b.hips), t = bw.t;
          if (bw.go && t > p.TR - .14 && t < p.TR - .09 && lastAnkle) maxAnkleStep = Math.max(maxAnkleStep, dist(a,lastAnkle));
          if (bw.go && t > p.TR + .29 && t < p.TR + .42 && lastHip) maxRecoveryStep = Math.max(maxRecoveryStep, dist(hip,lastHip));
          lastAnkle = a; lastHip = hip;
          const h = rig.hand(p.arm), other = rig.hand(p.arm === 'armR' ? 'armL' : 'armR');
          if (bw.go && !bw.rel && t > p.TR - .05) { handover = { holding: dist(ball.p,h), wrong: dist(ball.p,other) }; plantTravel ??= a.clone(); }
          if (bw.rel && !release) release = { gap: dist(ball.p,h), wrong: dist(ball.p,other), plant: plantTravel ? dist(a,plantTravel) : null };
          if (bs.state === 'shot' && bs.plan?.arr != null && timingError == null) timingError = Math.abs(bs.plan.tImp - bs.plan.arr);
          if (bs.state === 'shot' && bs.plan?.moveFoot === 'front' && bs.plan?.arr != null) {
            const at = c.sim.t - bs.t0;
            if (at >= .195 && at <= .265) {
              const f = bs.P.footL;
              batPlantTravel ??= { p: f.clone(), max: 0 };
              batPlantTravel.max = Math.max(batPlantTravel.max, dist(f,batPlantTravel.p) + Math.abs(bs.P.liftL || 0));
            }
          }
          wasHit ||= !!ball.hit;
          if(i > 10 && c.sim.phase === 'idle') break;
        }
        out.push({ style, release, handover, timingError, batPlantTravel: batPlantTravel?.max,
          maxAnkleStep, maxRecoveryStep, wasHit, phase: c.sim.phase });
      }
      c.render();
      return out;
    }, process.env.SH_MOTION_KIT === '1');
    console.log(JSON.stringify(results));
    assert.deepEqual(errors, []);
    for (const x of results) {
      assert.ok(x.handover.holding < .11 && x.handover.wrong > .22, x.style + ': ball is held by the selected bowling hand');
      assert.ok(x.release.gap < .11 && x.release.wrong > .22, x.style + ': ball releases at the same palm');
      assert.ok(x.maxAnkleStep < .09, x.style + ': no foot teleport at the delivery stride');
      assert.ok(x.maxRecoveryStep < .13, x.style + ': no body teleport into recovery');
      assert.ok(x.timingError < .009, x.style + ': bat impact matches predicted arrival');
      assert.ok(x.batPlantTravel < .021, x.style + ': front foot stops before contact');
      assert.equal(x.phase,'idle',x.style + ': next delivery remains possible');
    }
    assert.ok(results.filter(r => r.wasHit).length >= 2, 'real swept bat contact across delivery styles');
  } finally { await browser.close(); server.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
