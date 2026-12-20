// Phone play modes (Bowl phone, Easy timing, Target chase) in the real 3D game page, in a real browser, with simulated phone sensors.
// The page's own devicemotion listeners receive DeviceMotionEvents built like a phone's; the 3D clock is stepped by hand (60 steps a second).
// Evidence (screenshots, frame strip for a video, results JSON) goes to runtime-evidence/swing-modes/.
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const ROOT = path.join(__dirname, '..', 'public'), OUT = path.join(__dirname, '..', 'runtime-evidence', 'swing-modes'), PORT = 18972;
const errors = [];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

// in-page phone: held upright facing the player (screen toward them), can be tipped, and swung like a bowling arm with a wrist roll
function installPhone() {
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const T = A => [0, 1, 2].map(i => [0, 1, 2].map(j => A[j][i]));
  const app = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const rot = (ax, a) => { const l = Math.hypot(...ax), [x, y, z] = ax.map(c => c / l), C = Math.cos(a), S = Math.sin(a), t = 1 - C; return [[t * x * x + C, t * x * y - S * z, t * x * z + S * y], [t * x * y + S * z, t * y * y + C, t * y * z - S * x], [t * x * z - S * y, t * y * z + S * x, t * z * z + C]]; };
  const LEVEL = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];   // device x -> world x, device y (up the screen) -> world up, device z (out of the screen) -> toward the player
  const P = window.__phone = { R: LEVEL, t: 0, sw: null, sent: 0 };
  P.level = () => { P.R = LEVEL; };
  P.tip = (forwardDeg, rightDeg = 0) => { P.R = mul(mul(LEVEL, rot([1, 0, 0], -forwardDeg * Math.PI / 180)), rot([0, 0, 1], -rightDeg * Math.PI / 180)); };
  P.start = (peak, ms, twist = 0) => { P.sw = { peak, ms, twist, t0: P.t }; };   // the arm turns about the world's side axis (overarm)
  P.step = dtMs => {
    P.t += dtMs; let wd = [(Math.random() - .5) * 6, (Math.random() - .5) * 6, (Math.random() - .5) * 6];
    if (P.sw) { const u = (P.t - P.sw.t0) / P.sw.ms; if (u >= 1) P.sw = null; else { const k = Math.sin(Math.PI * u) ** 2; wd = app(T(P.R), [P.sw.peak * k, 0, 0]); wd[1] += P.sw.twist * k; } }
    const up = app(T(P.R), [0, 0, 9.81]);
    const e = new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: wd[2], beta: wd[0], gamma: wd[1] }, accelerationIncludingGravity: { x: up[0], y: up[1], z: up[2] }, acceleration: { x: 0, y: 0, z: 0 }, interval: dtMs });
    Object.defineProperty(e, 'timeStamp', { value: P.t });
    window.dispatchEvent(e); P.sent++;
    const wW = app(P.R, wd), m = Math.hypot(...wW); if (m > 0 && P.sw) P.R = mul(rot(wW, m * Math.PI / 180 * dtMs / 1000), P.R);
  };
  P.still = n => { for (let i = 0; i < n; i++) P.step(1000 / 60); };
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
  const results = { scope: 'Real game page (public/shb/game.html) with simulated phone motion events; real phone hardware not available on the test machine' };

  const phoneCtx = { viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' };
  async function open(initScript) {
    const ctx = await browser.newContext(phoneCtx), page = await ctx.newPage();
    page.on('pageerror', e => { if (!errors.length) console.log('first page error stack:', String(e.stack || e).slice(0, 1500)); errors.push(e.message); }); page.on('console', m => { if (m.type() === 'error') console.log('console error:', m.text().slice(0, 300)); });
    if (initScript) await page.addInitScript(initScript);
    await page.goto(`http://127.0.0.1:${PORT}/shb/game.html?sky=night`);
    await page.waitForFunction(() => window.CRK && window.SHModes && window.SHModes.state && !document.getElementById('load'), null, { timeout: 120000 });
    return { ctx, page };
  }
  // stop the page's own clock and anything that bowls by itself; let any ball already in play finish
  const takeClock = page => page.evaluate(() => {
    const C = window.CRK; C.manual = true; for (const id of ['autoNext', 'autoRep']) { const b = document.getElementById(id); if (b.getAttribute('aria-pressed') === 'true') b.click(); }
    C.setVoice(false); C.wicketShow && C.wicketShow(false);
    for (let i = 0; i < 6000 && !C.canBowl(); i++) { C.tick(1 / 60); window.__phone && window.__phone.step(1000 / 60); }   // also waits out the players walking on
  });
  const finishBall = page => page.evaluate(() => { const C = window.CRK; let dead = null; for (let i = 0; i < 4000; i++) { C.tick(1 / 60); window.__phone && window.__phone.step(1000 / 60); const s = C.state(); dead = dead || s.dead; if (dead && C.canBowl()) break; } return { dead, info: C.state().info }; });
  try {
    // ================= Bowl phone with motion sensors =================
    {
      const { ctx, page } = await open();
      await page.evaluate(installPhone);
      await page.evaluate(() => { window.__still = setInterval(() => window.__phone.step(16.7), 17); });
      assert.ok(await page.isVisible('#bowlPhoneBtn')); assert.ok(await page.isVisible('#chaseBtn'));
      await page.click('#bowlPhoneBtn');
      await page.waitForFunction(() => window.SHModes.state().bowl.on, null, { timeout: 10000 });
      await page.evaluate(() => clearInterval(window.__still));
      await takeClock(page);
      const s0 = await page.evaluate(() => window.SHModes.state());
      assert.equal(s0.bowl.source, 'motion'); assert.equal(await page.getAttribute('#autoT', 'aria-pressed'), 'true', 'the batter bats by itself');
      assert.ok(await page.isVisible('#bwHud')); assert.ok(!(await page.isVisible('#shots')), 'shot buttons hidden while bowling');
      // aim: tip forward = fuller, tip back = shorter, tilt right = leg side
      const aimAt = (f, r) => page.evaluate(([f, r]) => { window.__phone.tip(f, r); window.__phone.still(40); window.CRK.render(); return window.SHModes.state().bowl.aim; }, [f, r]);
      const full = await aimAt(20, 0); await page.screenshot({ path: path.join(OUT, '01-bowl-aim-full.png') });
      const short = await aimAt(-20, 0); await page.screenshot({ path: path.join(OUT, '02-bowl-aim-short.png') });
      const leg = await aimAt(0, 15), off = await aimAt(0, -15);
      assert.ok(full.z > -3, 'tipped forward = full: ' + full.z); assert.ok(short.z < -9, 'tipped back = short: ' + short.z);
      assert.ok(leg.x < off.x - 0.5, `right = leg side (${leg.x}) vs left = off (${off.x})`);
      results.aim = { full, short, leg, off };
      // a wave of the hand bowls nothing
      const wave = await page.evaluate(() => { const P = window.__phone; P.tip(0, 0); P.still(40); P.start(300, 300); P.still(40); P.level(); P.still(30); return window.CRK.state().phase; });
      assert.equal(wave, 'idle', 'slow wave is not a ball');
      // a real bowling action: good length, wrist rolled -> the ball is bowled with the arm's pace and swing
      async function bowlBall(name, tipF, tipR, peak, twist, frames) {
        const r = await page.evaluate(async ([tipF, tipR, peak, twist, frames]) => {
          const C = window.CRK, P = window.__phone, M = window.SHModes; P.tip(tipF, tipR); P.still(40);
          const aim = M.state().bowl.aim, band = C.band(); P.start(peak, 420, twist);
          let phase = 'idle'; for (let i = 0; i < 60 && phase === 'idle'; i++) { P.step(1000 / 60); phase = C.state().phase; }
          P.level();
          const diag = { canBowl: C.canBowl(), phaseNow: C.state().phase, read: document.getElementById('bwRead').textContent, bowls: M.state().bowl.bowls, toss: C.tossCloseupState ? C.tossCloseupState() : null };
          const last = M.state().bowl.last; let dead = null, n = 0, info = '';
          for (let i = 0; i < 4000; i++) {
            C.tick(1 / 60); P.step(1000 / 60); const s = C.state(); dead = dead || s.dead; if (/km\/h/.test(s.info) && !info) info = s.info;
            if (frames && i % 2 === 0 && n < 260) { C.render(); n++; if (window.__grab) await window.__grab(n); }
            if (dead && C.canBowl()) break;
          }
          return { aim, band, phase, last, dead, info, frames: n, diag };
        }, [tipF, tipR, peak, twist, frames]);
        console.log(name, JSON.stringify(r)); return r;
      }
      fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });
      await page.exposeFunction('__grab', async n => { await page.screenshot({ path: path.join(OUT, 'frames', String(n).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 78 }); });
      const b1 = await bowlBall('good length, out-swing, video', 0, 0, 1000, 260, true);
      assert.equal(b1.phase, 'runup', 'the arm action starts the bowler'); assert.ok(b1.last, 'ball recorded');
      assert.ok(b1.last.k >= b1.band.k[0] - 12 && b1.last.k <= b1.band.k[1] + 2, 'pace inside the bowler range: ' + b1.last.k);
      assert.ok(Math.abs(b1.last.z - b1.aim.z) < 0.8, 'pitches where aimed'); assert.ok(b1.dead, 'ball played out');
      assert.match(b1.info, new RegExp(Math.round(b1.last.k) + ' km/h'), 'game shows the phone-bowled pace');
      if (!b1.band.spin) assert.ok(Math.abs(b1.last.sw) > 0.3, 'wrist roll swings it');
      const b2 = await bowlBall('yorker, flat out', 22, 0, 1350, 0, false);
      assert.ok(b2.last.k > b1.last.k, 'harder arm = quicker ball'); assert.equal(b2.last.wild, true, 'flat out flagged');
      const b3 = await bowlBall('bouncer, gentle arm', -22, 0, 520, 0, false);
      assert.ok(b3.last.z < -8, 'short ball'); assert.ok(b3.last.k < b1.last.k, 'gentle arm = slower ball');
      results.bowls = [b1, b2, b3].map(b => ({ ...b.last, info: b.info, dead: b.dead }));
      // bowling again while a ball is in play is refused
      const busy = await page.evaluate(() => { const C = window.CRK; window.SHModes.bowlNow({ peak: 900, twist: 0 }); const ph = C.state().phase; const again = window.SHModes.bowlNow({ peak: 900, twist: 0 }); return { ph, again, read: document.getElementById('bwRead').textContent }; });
      assert.equal(busy.again, null); assert.match(busy.read, /Wait/);
      await finishBall(page);

      // ================= Target chase while bowling: defend 12 off 6 =================
      await page.click('#chaseBtn'); assert.match(await page.textContent('#chPick h3'), /Defend/);
      await page.click('#chPick button[data-i="0"]');
      assert.match(await page.textContent('#chBar'), /They need 12 off 6/);
      const seq = [];
      for (let i = 0; i < 6; i++) {
        const st = await page.evaluate(() => window.SHModes.state().chase); if (st.over) break;
        await page.evaluate(i => { window.__phone.level(); window.__phone.still(10); window.SHModes.setAim({ x: 0.1, z: [-5.6, -1.6, -9.8][i % 3] }); window.SHModes.bowlNow({ peak: 950, twist: 0 }); }, i);
        const r = await finishBall(page); seq.push(r.dead);
        if (i === 1) { await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '03-defend-chase.png') }); }
      }
      const ch = await page.evaluate(() => window.SHModes.state().chase);
      assert.equal(ch.faced, seq.length, 'every ball counted once'); assert.equal(ch.runs, seq.reduce((a, d) => a + (d.r || 0), 0), 'runs add up');
      assert.ok(ch.over, 'chase decided'); assert.ok(await page.isVisible('#chEnd'), 'result card shown');
      await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '04-chase-result.png') });
      results.defend = { ...ch, seq };
      await page.click('#chEnd button[data-a="done"]');
      // turning the bat swing on turns phone bowling off
      await page.evaluate(() => { window.__still = setInterval(() => window.__phone.step(16.7), 17); });
      await page.click('#swingBtn'); await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
      await page.evaluate(() => clearInterval(window.__still));
      assert.equal((await page.evaluate(() => window.SHModes.state())).bowl.on, false, 'one phone mode at a time');
      await ctx.close();
    }

    // ================= Easy timing + target chase while batting (no sensor: swipe) =================
    {
      const { ctx, page } = await open();
      await page.click('#swingBtn'); await page.waitForFunction(() => window.SHSwing.state().on, null, { timeout: 10000 });
      assert.equal((await page.evaluate(() => window.SHSwing.state())).source, 'swipe');
      assert.equal(await page.evaluate(() => window.SHModes.state().easy), true, 'easy timing on by default');
      assert.match(await page.textContent('#swEasy'), /Easy timing: on/);
      await takeClock(page);
      // the cue says "Swing now!" as the ball comes
      const cue = await page.evaluate(async () => {
        const C = window.CRK, M = window.SHModes; C.setDelivery('good'); for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); }
        let sawNow = null, sawWait = false;
        for (let i = 0; i < 900; i++) { C.tick(1 / 60); const c = M.cueTick(); if (c && !c.now && c.eta > 0.4) sawWait = true; if (c && c.now && !sawNow) { sawNow = c; C.render(); break; } }
        return { sawNow, sawWait, text: document.getElementById('swCueT').textContent };
      });
      assert.ok(cue.sawWait && cue.sawNow, 'cue goes from Wait to Swing now'); assert.equal(cue.text, 'Swing now!');
      await page.screenshot({ path: path.join(OUT, '05-easy-timing-cue.png') });
      await finishBall(page);
      // an early swipe: with easy timing the bat meets the ball close to on time, without it the shot is early
      async function earlySwipe(easy) {
        await page.evaluate(easy => { window.SHSwing.assist.on = easy; const C = window.CRK; C.setDelivery('full'); for (let i = 0; i < 4000 && C.state().phase !== 'idle'; i++) C.tick(1 / 60); for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); } }, easy);
        const pre = await page.evaluate(() => { const C = window.CRK; for (let i = 0; i < 1500; i++) { C.tick(1 / 60); const s = C.state(); if (s.phase === 'delivery' && s.bs === 'trigger') { const eta = C.eta(); if (eta != null && eta <= 0.62) return { eta, t: C.sim.t }; } } return null; });
        assert.ok(pre, 'ball on its way');
        await page.mouse.move(206, 560); await page.mouse.down(); await page.mouse.move(206, 490, { steps: 2 }); await page.mouse.move(206, 340, { steps: 2 }); await page.mouse.up();
        const out = await page.evaluate(() => { const C = window.CRK; return { key: C.state().key, tImp: C.bs.plan ? C.bs.plan.tImp : null }; });
        const arrive = pre.t + pre.eta; const off = out.tImp == null ? null : out.tImp - arrive;
        const r = await finishBall(page); return { easy, eta: pre.eta, key: out.key, offMs: off == null ? null : Math.round(off * 1000), info: r.info, dead: r.dead };
      }
      const withEasy = await earlySwipe(true), without = await earlySwipe(false);
      console.log('early swipe', JSON.stringify({ withEasy, without }));
      assert.ok(withEasy.key && without.key, 'both swipes played a shot');
      assert.ok(Math.abs(withEasy.offMs) < Math.abs(without.offMs) * 0.5, `easy timing closer to the ball: ${withEasy.offMs} ms vs ${without.offMs} ms`);
      results.easy = { cue, withEasy, without };
      assert.ok(Math.abs(withEasy.offMs) <= 80, 'easy timing lands within 80 ms: ' + withEasy.offMs);
      await page.evaluate(() => { window.SHSwing.assist.on = true; });
      await page.click('#swEasy'); assert.match(await page.textContent('#swEasy'), /off/); assert.equal(await page.evaluate(() => localStorage.getItem('shSwingEasy')), '0', 'choice remembered');
      await page.click('#swEasy');
      // batting chase: 20 off 6 with any input (here the game's own auto shot on each ball)
      await page.evaluate(() => { window.__deadN = 0; window.addEventListener('shb:dead', () => window.__deadN++); });
      await page.click('#chaseBtn'); assert.match(await page.textContent('#chPick h3'), /Chase/);
      await page.click('#chPick button[data-i="1"]');
      assert.match(await page.textContent('#chBar'), /Need 20 off 6/);
      assert.equal(await page.getAttribute('#autoNext', 'aria-pressed'), 'true', 'balls keep coming during a chase');
      await takeClock(page);   // a ball the chase already bowled plays out here and counts
      const seq = [];
      for (let i = 0; i < 6; i++) {
        const st = await page.evaluate(() => window.SHModes.state().chase); if (st.over) break;
        await page.evaluate(() => { const C = window.CRK; C.auto = true; C.setShot('auto'); C.setDelivery('random'); for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); } });
        seq.push((await finishBall(page)).dead);
      }
      const ch = await page.evaluate(() => ({ ...window.SHModes.state().chase, deadN: window.__deadN }));
      assert.equal(ch.faced, Math.min(ch.deadN, ch.balls), 'every ball counted once'); assert.ok(ch.over); assert.ok(await page.isVisible('#chEnd'));
      await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '06-batting-chase-result.png') });
      results.batChase = { ...ch, seq };
      await ctx.close();
    }

    // ================= iPhone: permission from the tap; refused -> drag to aim, flick to bowl =================
    {
      const { ctx, page } = await open(() => { window.__asked = 0; window.DeviceMotionEvent.requestPermission = async () => { window.__asked++; return 'granted'; }; });
      await page.evaluate(installPhone); await page.evaluate(() => { window.__still = setInterval(() => window.__phone.step(16.7), 17); });
      await page.click('#bowlPhoneBtn'); await page.waitForFunction(() => window.SHModes.state().bowl.on, null, { timeout: 10000 });
      const s = await page.evaluate(() => ({ asked: window.__asked, ...window.SHModes.state().bowl })); assert.equal(s.asked, 1); assert.equal(s.source, 'motion');
      results.iphoneGranted = { asked: s.asked, source: s.source };
      await ctx.close();
    }
    {
      const { ctx, page } = await open(() => { window.DeviceMotionEvent.requestPermission = async () => 'denied'; });
      await page.click('#bowlPhoneBtn'); await page.waitForFunction(() => window.SHModes.state().bowl.on, null, { timeout: 10000 });
      assert.equal((await page.evaluate(() => window.SHModes.state().bowl)).source, 'touch'); assert.match(await page.textContent('#bwRead'), /not allowed/i);
      await takeClock(page);
      const a0 = await page.evaluate(() => window.SHModes.state().bowl.aim);
      // slow drag up the screen: moves the ring fuller, bowls nothing
      await page.mouse.move(200, 560); await page.mouse.down();
      for (let k = 1; k <= 8; k++) { await page.mouse.move(200, 560 - k * 10); await page.waitForTimeout(60); }
      await page.waitForTimeout(150); await page.mouse.up();
      const a1 = await page.evaluate(() => ({ aim: window.SHModes.state().bowl.aim, phase: window.CRK.state().phase }));
      assert.ok(a1.aim.z > a0.z + 2, `drag moves the ring fuller (${a0.z} -> ${a1.aim.z})`); assert.equal(a1.phase, 'idle', 'a slow drag only aims');
      await page.evaluate(() => window.CRK.render()); await page.screenshot({ path: path.join(OUT, '07-touch-aim.png') });
      // quick flick up: bowls
      await page.mouse.move(200, 580); await page.mouse.down(); await page.mouse.move(200, 520, { steps: 2 }); await page.mouse.move(200, 300, { steps: 2 }); await page.mouse.up();
      const f = await page.evaluate(() => ({ phase: window.CRK.state().phase, last: window.SHModes.state().bowl.last }));
      assert.equal(f.phase, 'runup', 'flick bowls'); assert.ok(f.last && f.last.k > 0);
      results.touch = { a0, a1, flick: f.last };
      // switching it off gives the normal controls back
      await page.click('#bowlPhoneBtn'); assert.ok(!(await page.isVisible('#bwHud'))); assert.ok(await page.isVisible('#shots'));
      await ctx.close();
    }
    assert.deepEqual(errors, [], 'no page errors');
    results.errors = errors; results.pass = true;
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
    await browser.close(); server.close();
  }
})().catch(e => { console.error(e); console.error('page errors:', JSON.stringify(errors || [])); process.exitCode = 1; });
