// "Swing phone" play mode in the real 3D game page, in a real browser, with simulated phone sensors.
// The page's own devicemotion listener receives DeviceMotionEvents built like a phone's (gyro + gravity, the phone turning in the hand).
// The 3D clock is stepped by hand (60 steps a second) so every swing lands at a known moment, whatever the test machine's speed.
// Evidence (screenshots, frame strips for a video, results JSON) goes to runtime-evidence/swing-bat/.
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..', 'public'), OUT = path.join(__dirname, '..', 'runtime-evidence', 'swing-bat'), PORT = 18971;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

// in-page phone simulator: a phone held in some grip, swung about a world axis (x = off side, y = toward the bowler, z = up)
function installPhone() {
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const T = A => [0, 1, 2].map(i => [0, 1, 2].map(j => A[j][i]));
  const app = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const rot = (ax, a) => { const l = Math.hypot(...ax), [x, y, z] = ax.map(c => c / l), C = Math.cos(a), S = Math.sin(a), t = 1 - C; return [[t * x * x + C, t * x * y - S * z, t * x * z + S * y], [t * x * y + S * z, t * y * y + C, t * y * z - S * x], [t * x * z - S * y, t * y * z + S * x, t * z * z + C]]; };
  const P = window.__phone = { R: mul(rot([1, 0.2, 0], 1.2), rot([0, 0, 1], 0.7)), t: 0, sw: null, sent: 0 };
  P.start = (axis, peak, ms) => { P.sw = { axis, peak, ms, t0: P.t }; };
  P.step = dtMs => {   // one sensor reading, sent through the page's real devicemotion listener
    P.t += dtMs; let w = [(Math.random() - .5) * 6, (Math.random() - .5) * 6, (Math.random() - .5) * 6];   // a still hand: a few deg/s of tremor
    if (P.sw) { const u = (P.t - P.sw.t0) / P.sw.ms; if (u >= 1) P.sw = null; else { const k = P.sw.peak * Math.sin(Math.PI * u) ** 2 / Math.hypot(...P.sw.axis); w = P.sw.axis.map(c => c * k); } }
    const wd = app(T(P.R), w), up = app(T(P.R), [0, 0, 9.81]);
    const e = new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: wd[2], beta: wd[0], gamma: wd[1] }, accelerationIncludingGravity: { x: up[0], y: up[1], z: up[2] }, acceleration: { x: 0, y: 0, z: 0 }, interval: dtMs });
    Object.defineProperty(e, 'timeStamp', { value: P.t });
    window.dispatchEvent(e); P.sent++;
    const m = Math.hypot(...w); if (m > 0) P.R = mul(rot(w, m * Math.PI / 180 * dtMs / 1000), P.R);
  };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('{}'); }
    res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = { scope: 'Real game page (public/shb/game.html) with simulated phone motion events; real phone hardware not available on the test machine', scenarios: [] };
  const errors = [];
  const phoneCtx = { viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' };
  async function open(initScript) {
    const ctx = await browser.newContext(phoneCtx), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    if (initScript) await page.addInitScript(initScript);
    await page.goto(`http://127.0.0.1:${PORT}/shb/game.html?sky=night`);
    await page.waitForFunction(() => window.CRK && window.SHSwing && !document.getElementById('load'), null, { timeout: 120000 });
    return { ctx, page };
  }
  try {
    // ---------------- phone with motion sensors (Android-style: no permission prompt) ----------------
    const { ctx, page } = await open();
    await page.evaluate(installPhone);
    // a still phone keeps sending readings while the button checks for sensors
    await page.evaluate(() => { window.__still = setInterval(() => window.__phone.step(16.7), 17); });
    await page.click('#swingBtn');
    await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
    await page.evaluate(() => clearInterval(window.__still));
    const st0 = await page.evaluate(() => window.SHSwing.state());
    assert.equal(st0.source, 'motion', 'sensors found'); assert.ok(st0.motionEvents > 2);
    assert.equal(await page.getAttribute('#swingBtn', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#autoT', 'aria-pressed'), 'false', 'manual timing: the swing is the timing');
    assert.equal(await page.getAttribute('#autoNext', 'aria-pressed'), 'true', 'next ball comes by itself while swinging');
    assert.ok(await page.isVisible('#swHud')); assert.ok(await page.isVisible('#swTip'));
    await page.screenshot({ path: path.join(OUT, '01-swing-mode-on.png') });
    // deterministic from here: stop the page's own clock, no auto replays, no auto next ball (the test bowls each ball)
    await page.evaluate(() => { const C = window.CRK; C.manual = true; for (const id of ['autoNext', 'autoRep']) { const b = document.getElementById(id); if (b.getAttribute('aria-pressed') === 'true') b.click(); } C.setVoice(false); C.wicketShow(false); });
    await page.evaluate(() => { for (let i = 0; i < 600 && window.CRK.state().phase !== 'idle'; i++) { window.CRK.tick(1 / 60); window.__phone.step(1000 / 60); } });

    // one ball: bowl, start the swing when the ball is `lead` s from the bat, step until the ball is over
    async function ball(name, o) {
      const r = await page.evaluate(async o => {
        const C = window.CRK, P = window.__phone, dt = 1 / 60; C.setDelivery(o.delivery);
        for (let i = 0; i < 1500 && C.state().phase !== 'idle'; i++) { C.tick(dt); P.step(dt * 1000); }
        C.bowl(); let deadAt = null, started = false, key = null, info = '', hit = false, loftAtHit = null, powAtHit = null, frames = [], soonMsg = '';
        for (let i = 0; i < 2400; i++) {
          const s = C.state();
          if (o.early && !started && s.phase === 'runup' && i > 30) { P.start(o.axis, o.peak, o.ms || 160); started = true; }
          if (!started && s.phase === 'delivery' && C.ball.v.z > 0 && (o.zc < -1.5 || C.ball.bounces > 0)) {   // short balls: judge after the bounce, as a batter does
            const tArr = (o.zc - C.ball.p.z) / C.ball.v.z; if (tArr <= o.lead) { P.start(o.axis, o.peak, o.ms || 160); started = true; } }
          C.tick(dt); P.step(dt * 1000);
          const s2 = C.state();
          if (o.early && started && !soonMsg && document.getElementById('swRead').textContent.startsWith('Too soon')) soonMsg = 'Too soon';
          if (s2.key && !key) key = s2.key;
          if (!hit && C.ball.hit) { hit = true; loftAtHit = C.swing.loft; powAtHit = C.swing.pow; info = s2.info; }
          if (o.frames && i % 2 === 0 && s2.phase !== 'idle') { C.render(); frames.push(i); if (window.__grab) await window.__grab(frames.length); }
          if (s2.phase === 'dead' && !o.frames) break;
          if (o.frames && (s2.phase === 'dead' || s2.phase === 'idle')) { deadAt = deadAt ?? frames.length; if (frames.length - deadAt > 75 || s2.phase === 'idle') break; }
        }
        const s = C.state();
        return { key, hit, info: info || s.info, loftAtHit, powAtHit, dead: s.dead, toast: s.toast, soonMsg, read: document.getElementById('swRead').textContent, frames: o.frames ? frames.length : 0 };
      }, o);
      results.scenarios.push({ name, ...o, ...r }); console.log(name, JSON.stringify(r));
      return r;
    }
    const UPRIGHT = [1, 0, 0], PULL = [0, 0, 1], CUT = [0, 0, -1];
    // too early: a swing during the run-up plays no shot
    const early = await ball('swing during run-up', { delivery: 'good', axis: UPRIGHT, peak: 900, early: true, zc: -1.9, lead: 0.1 });
    assert.equal(early.key, null, 'no shot from a swing before the ball'); assert.equal(early.soonMsg, 'Too soon');
    // drive on a full ball outside off
    let drive; for (const lead of [0.1, 0.12, 0.08, 0.11, 0.09]) { drive = await ball('upright swing, full ball', { delivery: 'full', axis: UPRIGHT, peak: 900, zc: -1.95, lead }); if (drive.hit && !/edge/i.test(drive.info)) break; }
    assert.ok(['cover', 'straight', 'flick'].includes(drive.key), 'a drive: ' + drive.key); assert.ok(drive.hit, 'bat met ball'); assert.match(drive.info, /timing|Early|Late|edge/i);
    await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '02-drive-result.png') });
    // pull on a bouncer, cut on short and wide: flat swings turning opposite ways
    let pull; for (const lead of [0.1, 0.12, 0.08, 0.14]) { pull = await ball('flat swing (anticlockwise), bouncer', { delivery: 'bouncer', axis: PULL, peak: 850, zc: -1.1, lead }); if (pull.hit) break; }
    assert.equal(pull.key, 'pull');
    await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '03-pull-result.png') });
    let cut; for (const lead of [0.1, 0.12, 0.08, 0.14]) { cut = await ball('flat swing (clockwise), short and wide', { delivery: 'shortwide', axis: CUT, peak: 850, zc: -1.0, lead }); if (cut.hit) break; }
    assert.equal(cut.key, 'cut');
    // gentle swing = defence
    let def; for (const lead of [0.16, 0.19, 0.13]) { def = await ball('gentle swing, good length', { delivery: 'good', axis: UPRIGHT, peak: 300, ms: 240, zc: -1.9, lead }); if (def.hit) break; }
    assert.equal(def.key, 'defend');
    // very hard swing lifts the ball; power above normal
    let big, bigLead = 0.1; for (const lead of [0.1, 0.12, 0.08]) { bigLead = lead; big = await ball('very hard upright swing, full ball', { delivery: 'full', axis: UPRIGHT, peak: 1250, zc: -1.95, lead }); if (big.hit) break; }
    assert.ok(big.hit); assert.equal(big.loftAtHit, true, 'lofted'); assert.ok(big.powAtHit > 1, 'harder than normal: ' + big.powAtHit);
    // a soft drive and a hard drive off the same ball: the hard one leaves the bat faster
    const kmh = s => +((/(\d+) km\/h off the bat/.exec(s.info) || [])[1] || 0);
    results.offTheBat = { normal: kmh(drive), hard: kmh(big) };

    // frame strip of one hard swing for the preview video
    let n = 0; await page.exposeFunction('__grab', async () => { n++; await page.screenshot({ path: path.join(OUT, 'frames', String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 80 }); });
    fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
    await ball('video: hard drive', { delivery: 'full', axis: UPRIGHT, peak: 1100, zc: -1.95, lead: bigLead, frames: true });
    await ctx.close();

    // ---------------- iPhone: permission asked from the tap, then granted ----------------
    {
      const { ctx, page } = await open(() => { window.__asked = 0; window.DeviceMotionEvent.requestPermission = async () => { window.__asked++; return 'granted'; }; });
      await page.evaluate(installPhone); await page.evaluate(() => { window.__still = setInterval(() => window.__phone.step(16.7), 17); });
      await page.click('#swingBtn'); await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
      const s = await page.evaluate(() => ({ asked: window.__asked, ...window.SHSwing.state() }));
      assert.equal(s.asked, 1); assert.equal(s.source, 'motion'); results.iphoneGranted = s;
      await ctx.close();
    }
    // ---------------- iPhone: permission refused -> swipe instead, and say how to allow it ----------------
    {
      const { ctx, page } = await open(() => { window.DeviceMotionEvent.requestPermission = async () => 'denied'; });
      await page.click('#swingBtn'); await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
      const s = await page.evaluate(() => window.SHSwing.state()); assert.equal(s.source, 'swipe');
      assert.match(await page.textContent('#swTip'), /not allowed/i); results.iphoneDenied = s;
      await page.screenshot({ path: path.join(OUT, '04-motion-refused-swipe.png') });
      await ctx.close();
    }
    // ---------------- no sensor at all (laptop): swipe the screen as the swing ----------------
    {
      const { ctx, page } = await open();
      await page.click('#swingBtn'); await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
      assert.equal((await page.evaluate(() => window.SHSwing.state())).source, 'swipe');
      await page.evaluate(() => { const C = window.CRK; C.manual = true; for (const id of ['autoNext', 'autoRep']) { const b = document.getElementById(id); if (b.getAttribute('aria-pressed') === 'true') b.click(); } C.setVoice(false); C.setDelivery('bouncer'); for (let i = 0; i < 4000 && C.state().phase !== 'idle'; i++) C.tick(1 / 60); for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); } });   // the page may already have a ball in play from before the test took over the clock: let it finish first
      // step until the ball is close, then swipe to the right (toward the leg side) fast
      await page.evaluate(() => { const C = window.CRK; for (let i = 0; i < 1500; i++) { C.tick(1 / 60); if (C.state().phase === 'delivery' && !C.ball.held && C.ball.v.z > 0 && C.ball.p.z < -1.1 && -1.1 - C.ball.p.z < 4.2) break; } });   // about a tenth of a second out, measured by distance (a bouncer slows after it pitches)
      const pre = await page.evaluate(() => ({ phase: window.CRK.state().phase, del: document.getElementById('delivery').value }));
      assert.equal(pre.phase, 'delivery', 'swipe test: the bouncer should be on its way before the swipe ' + JSON.stringify(pre));
      await page.mouse.move(120, 500); await page.mouse.down(); await page.mouse.move(200, 498, { steps: 2 }); await page.mouse.move(330, 494, { steps: 2 }); await page.mouse.up();
      const sw = await page.evaluate(() => { const C = window.CRK; let key = C.state().key; for (let i = 0; i < 400 && C.state().phase !== 'dead'; i++) { C.tick(1 / 60); key = key || C.state().key; } return { key, read: document.getElementById('swRead').textContent, tip: document.getElementById('swTip').textContent, info: C.state().info }; });
      console.log('swipe', JSON.stringify(sw));
      assert.equal(sw.key, 'pull', 'sideways swipe toward the leg side = pull'); results.swipe = sw;
      await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '05-swipe-pull.png') });
      // switching it off gives the normal controls back
      await page.click('#swingBtn'); assert.equal(await page.getAttribute('#swingBtn', 'aria-pressed'), 'false'); assert.ok(!(await page.isVisible('#swHud')));
      await ctx.close();
    }
    assert.deepEqual(errors, [], 'no page errors');
    results.errors = errors; results.pass = true;
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
    await browser.close(); server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
