// Field changes, LED stumps, flame cannons and the way each dismissal is acted out, in the real 3D game page in a real browser.
// The 3D clock is stepped by hand (60 steps a second), so every check lands at a known moment whatever the test machine's speed.
// Evidence (screenshots, a run-out video strip, results JSON) goes to runtime-evidence/field-fx/.
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
// LIVE_BASE=https://… runs only the dismissal scenes against the deployed site (what is live now), its evidence in runtime-evidence/field-fx-live/
const LIVE = process.env.LIVE_BASE || '';
const ROOT = path.join(__dirname, '..', 'public'), OUT = path.join(__dirname, '..', 'runtime-evidence', LIVE ? 'field-fx-live' : 'field-fx'), PORT = 18972;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.json': 'application/json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const BOWL_POP = -18.9;

(async () => {
  fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'fframes'), { recursive: true });
  const server = http.createServer((req, res) => {
    if (LIVE) { res.statusCode = 404; return res.end(); }
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('{}'); }
    res.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const results = { scope: 'Real game page public/shb/game.html in Chromium (software GL), phone-sized window, clock stepped by hand', checks: [], dismissals: [], perf: null };
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const shot = async (name, cam) => { await page.evaluate(c => { window.DCAM = c || null; window.CRK.tick(1 / 600); window.CRK.render(); }, cam || null); await page.screenshot({ path: path.join(OUT, name + '.png') }); };
  const step = (sec) => page.evaluate(n => { for (let i = 0; i < n; i++) window.CRK.tick(1 / 60); }, Math.round(sec * 60));
  const settle = () => page.evaluate(() => { const C = window.CRK; for (let i = 0; i < 2400 && (C.state().phase !== 'idle' || C.busy()); i++) C.tick(1 / 60); for (let i = 0; i < 2400; i++) { C.tick(1 / 60); if (C.fielders.every(f => f.state === 'set' || Math.hypot(f.pos.x - f.home.x, f.pos.z - f.home.z) < 0.5)) break; } });
  const TOP = [[0, 175, -9.9], [0, 0, -10.06], 62];
  try {
    await page.goto(LIVE ? `${LIVE}/shb/game.html?sky=night` : `http://127.0.0.1:${PORT}/shb/game.html?sky=night`);
    await page.waitForFunction(() => window.CRK && window.CRK.fieldPlan && !document.getElementById('load'), null, { timeout: 120000 });
    results.base = LIVE || 'this branch';
    if (!LIVE) {
    await page.evaluate(() => { const C = window.CRK; C.manual = true; for (const id of ['autoNext', 'autoRep']) { const b = document.getElementById(id); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); } C.setVoice(false); C.audio.set(false); C.wicketShow(true); });
    await settle();

    // ---------- 1. field by stage of the innings (ICC 28.7) and bowler type ----------
    const plans = {};
    for (const [name, st] of [['powerplay-pace', { fmt: 't20', overs: 20, balls: 3, spin: false }], ['middle-spin', { fmt: 't20', overs: 20, balls: 50, spin: true }], ['death-pace', { fmt: 't20', overs: 20, balls: 110, spin: false }], ['odi-middle-pace', { fmt: 'odi', overs: 50, balls: 120, spin: false }]]) {
      await page.evaluate(s => window.CRK.setField(s), st);
      const moving = await page.evaluate(() => window.CRK.fieldShow());
      await step(2.2); await shot(`field-${name}-moving`);
      if (name === 'death-pace') { const fm = await page.evaluate(() => document.getElementById('fmap').classList.contains('show')); assert.ok(fm, 'field map on screen while the field changes');
        for (let i = 0; i < 70; i++) { await page.evaluate(() => { const C = window.CRK; for (let j = 0; j < 4; j++) C.tick(1 / 60); C.render(); }); await page.screenshot({ path: path.join(OUT, 'fframes', String(i + 1).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 72 }); } }
      await settle();
      const p = await page.evaluate(() => window.CRK.fieldPlan());
      plans[name] = p;
      assert.ok(p.check.ok, name + ': ' + p.check.errors);
      const wanted = { 'powerplay-pace': 2, 'middle-spin': 5, 'death-pace': 5, 'odi-middle-pace': 4 }[name];
      assert.equal(p.maxOut, wanted, name + ' max outside');
      assert.ok(p.check.outside <= wanted && p.check.legSide <= 5 && p.check.behindLeg <= 2, name + ' rules');
      for (const f of p.fielders) assert.ok(Math.hypot(f.pos[0] - f.home[0], f.pos[1] - f.home[1]) < 1.0, `${name}: ${f.name} reached his spot`);
      if (name === 'middle-spin') assert.ok(p.fielders[0].home[1] < 2, 'keeper up to the stumps for spin');
      else assert.ok(p.fielders[0].home[1] > 8, 'keeper back for pace');
      await shot(`field-${name}`, TOP);
      results.checks.push({ name: 'field ' + name, stage: p.stage, maxOut: p.maxOut, outside: p.check.outside, legSide: p.check.legSide, behindSquareLeg: p.check.behindLeg, droneDuringChange: moving, fielders: p.fielders.map(f => f.name) });
    }
    assert.notDeepEqual(plans['powerplay-pace'].fielders.map(f => f.name), plans['death-pace'].fielders.map(f => f.name), 'powerplay and death fields differ');
    // back to the 3D's own ball count for the dismissals
    await page.evaluate(() => window.CRK.setField({ fmt: 't20', overs: 20, balls: 40, spin: false })); await settle();

    // ---------- 2. LED stumps: every event its own pattern (bowler's end, close) ----------
    const STUMPCAM = [[1.25, 0.85, -18.4], [0, 0.42, -20.12], 38];
    const leds = {};
    for (const k of ['wicket', 'four', 'six', 'noball', 'wide', 'over']) {
      await page.evaluate(n => window.CRK.fx(n), k);
      await step(k === 'wicket' ? 1.6 : 0.5);
      const L = await page.evaluate(() => { const C = window.CRK, l = C.led(); return { bat: l.bat, bowl: l.bowl, s0: [0, 2, 4, 6].map(i => l.sample(0, i)), s1: [0, 3, 6].map(i => l.sample(1, i)) }; });
      assert.equal(L.bowl, k, 'bowler-end stumps play ' + k); assert.equal(L.bat, k, 'striker-end stumps play ' + k);
      assert.ok(L.s0.some(Boolean) || L.s1.some(Boolean), k + ' lights on');
      leds[k] = L; await shot('led-' + k, STUMPCAM);
      await step(7);
    }
    const sig = k => JSON.stringify(leds[k].s0.map(c => c && [c.r, c.g, c.b].map(v => Math.round(v * 4))));
    assert.equal(new Set(Object.keys(leds).map(sig)).size, Object.keys(leds).length, 'every LED pattern looks different');
    results.checks.push({ name: 'LED stumps patterns', patterns: Object.keys(leds), distinct: true });

    // ---------- 3. flame cannons ----------
    for (const [k, at, cam] of [['six', { x: -66, z: -10 }, [[-10, 11, -10], [-67, 5, -10], 55]], ['four', { x: 0, z: -76 }, [[0, 11, -22], [0, 5, -76.8], 55]], ['wicket', null, [[0.5, 6.2, -42], [0, 3, 10], 44]]]) {
      await page.evaluate(([n, a]) => window.CRK.fx(n, a || undefined), [k, at]);
      await step(k === 'six' ? 0.9 : 0.6);
      const P = await page.evaluate(() => window.CRK.pyro());
      assert.ok(P.live > 20, k + ' flames in the air: ' + P.live);
      await shot('fire-' + k, cam);
      results.checks.push({ name: 'flame cannons ' + k, particles: P.live, jetsFired: P.fired });
      await step(4);
    }

    }   // end of the field / lights / fire checks (not run against the live site)
    // ---------- 4. each dismissal acted out its own way (ICC Laws 25.4, 32-40) ----------
    const KINDS = [['run-out', 'pads', 'flick', false], ['stumped', 'shortwide', 'leave', false], ['hit-wicket', 'bouncer', 'pull', false], ['bowled', 'yorker', 'leave', false]];
    if (!LIVE) KINDS.push(['caught', 'full', 'cover', true], ['caught', 'bouncer', 'pull', true], ['caught-keeper', 'shortwide', 'cut', false], ['caught-bowler', 'good', 'straight', false], ['lbw', 'pads', 'leave', false],
      ['obstructing', 'pads', 'flick', false], ['handled', 'yorker', 'leave', false], ['hit-twice', 'good', 'defend', false], ['retired-out'], ['timed-out']);
    const clipN = {}; await page.exposeFunction('__grab2', async how => { clipN[how] = (clipN[how] || 0) + 1; const d = path.join(OUT, 'clip-' + how); fs.mkdirSync(d, { recursive: true }); await page.screenshot({ path: path.join(d, String(clipN[how]).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 70 }); });
    let frameN = 0; await page.exposeFunction('__grab', async () => { frameN++; await page.screenshot({ path: path.join(OUT, 'frames', String(frameN).padStart(4, '0') + '.jpg'), type: 'jpeg', quality: 72 }); });
    const seen = {};
    for (const [how, del, sh, loft] of KINDS) {
      await settle();
      const tag = how + (seen[how] = (seen[how] || 0) + 1 > 1 ? '-' + seen[how] : '');
      if (!del) {   // no ball bowled: retired out / timed out
        const r = await page.evaluate(async how => { const C = window.CRK; window.DCAM = null; const o = { how, started: C.noBallOut(how), clock: null, frames: [] };
          for (let i = 0; i < 60 * 9 && !(C.state().dead && C.state().phase === 'dead'); i++) { C.tick(1 / 60); if (i === 180) { o.clock = (document.getElementById('toClock') || {}).textContent || null; o.clockShown = document.getElementById('toClock').classList.contains('show'); } }
          const st = C.state(); o.result = st.dead && st.dead.how; o.balls = st.score.balls; o.led = C.led(); return o; }, how);
        if (how === 'timed-out') { await shot('out-timed-out-after'); }
        for (let i = 0; i < 3; i++) { await step(1.2); }
        await shot('out-' + tag);
        results.dismissals.push(r);
        assert.ok(r.started, how + ' started');
        assert.match(r.result || '', how === 'timed-out' ? /Timed out/ : /Retired out/, how + ' result ' + r.result);
        if (how === 'timed-out') { assert.ok(r.clockShown, 'the new batter\'s clock is on screen'); assert.match(r.clock, /1:30|1:[0-2]\d|0:\d\d/); }
        if (how === 'retired-out') assert.equal(r.led.bat, null, 'retired out: no wicket lights');
        continue;
      }
      const r = await page.evaluate(async ([how, del, sh, loft]) => {
        const C = window.CRK; window.DCAM = null; C.setDelivery(del); C.setShot(sh); C.setLofted(loft); C.auto = true; C.target('W'); C.wantHow(how);
        for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); }
        const o = { how, breakAt: null, batAtBreak: null, maxAdv: 0, runs: null, ledAtBreak: null, ledLater: null, catcher: null, shots: [] };
        for (let i = 0; i < 1500 && C.state().phase !== 'dead'; i++) {
          C.tick(1 / 60); o.maxAdv = Math.max(o.maxAdv, C.batAdv());
          if (how === 'run-out' && C.state().phase === 'hit' && i % 3 === 0) { C.render(); await window.__grab(); }
          const sa = C.stumpAct && C.stumpAct(); if (sa && sa.hit && o.breakAt == null) { o.breakAt = C.sim.t; o.batAtBreak = C.batPos(); o.runs = C.runsInfo(); }
          if (C.catcher && !o.catcher) o.catcher = C.catcher();
          if (['obstructing', 'handled', 'hit-twice', 'caught', 'caught-keeper', 'caught-bowler'].includes(how) && !['idle', 'runup'].includes(C.state().phase) && i % 2 === 0 && o.shots.length < (how === "obstructing" ? 260 : 120)) { C.render(); await window.__grab2(how); o.shots.push(i); }
        }
        const st = C.state(); o.result = st.dead && st.dead.how; o.ledAtBreak = C.led(); o.runsAtEnd = C.runsInfo && C.runsInfo();
        if (how === 'run-out') for (let i = 0; i < 70; i++) { C.tick(1 / 60); if (i % 3 === 0) { C.render(); await window.__grab(); } }
        else for (let i = 0; i < 110; i++) { C.tick(1 / 60); if (['obstructing', 'handled', 'hit-twice', 'caught', 'caught-keeper', 'caught-bowler'].includes(how) && i % 3 === 0) { C.render(); await window.__grab2(how); } }
        o.ledLater = C.led(); return o;
      }, [how, del, sh, loft]);
      await shot('out-' + tag);
      results.dismissals.push(r);
      const want = { 'run-out': /Run out/, stumped: /Stumped/, 'hit-wicket': /Hit wicket/, bowled: /Bowled|Played on/, caught: /Caught · (?!Bowler|Keeper)/, 'caught-keeper': /Caught/, 'caught-bowler': /Caught/, lbw: /LBW/,
        obstructing: /Obstructing the field$/, handled: /handled the ball/, 'hit-twice': /Hit the ball twice/ }[how];
      if (how === 'obstructing') assert.ok(r.runsAtEnd && r.runsAtEnd.veer, 'obstructing: he changed his line into the throw ' + JSON.stringify(r.runsAtEnd));
      if (how === 'caught-bowler') assert.equal(r.catcher, 'Bowler', 'caught and bowled: the bowler takes it');
      if (how === 'caught-keeper') assert.equal(r.catcher, 'Keeper', 'caught behind: the keeper takes it');
      assert.match(r.result || '', want, how + ' result ' + r.result);
      if (how === 'run-out') { assert.ok(r.breakAt != null, 'run out: wicket put down by hand'); assert.ok(r.runs && r.runs.ro, 'batters were running');
        if (r.ledAtBreak.bowl === 'wicket') assert.ok(r.batAtBreak[2] > BOWL_POP + 0.6 && r.batAtBreak[2] < BOWL_POP + 6, 'bowler\'s end: striker short of his ground, but near it: z ' + r.batAtBreak[2]);
        else assert.equal(r.ledAtBreak.bat, 'wicket', 'keeper\'s end: striker-end LEDs fire at the break'); }
      if (how === 'stumped') { assert.ok(r.breakAt != null, 'stumped: keeper breaks the wicket'); assert.ok(r.maxAdv > 1.2, 'batter out of his ground: ' + r.maxAdv); assert.equal(r.ledAtBreak.bat, 'wicket'); }
      if (how === 'hit-wicket' || how === 'bowled') assert.equal(r.ledAtBreak.bat, 'wicket', how + ' striker-end LEDs at the bails');
      if (how === 'caught') assert.equal(r.ledAtBreak.bowl, 'wicket', 'caught: both ends light as the catch is held');
      if (how === 'lbw') assert.equal(r.ledLater.bat, 'wicket', 'lbw: lights with the umpire\'s finger');
    }

    // ---------- 5. phone cost of the effects ----------
    if (!LIVE) results.perf = await page.evaluate(() => { const C = window.CRK; window.DCAM = [[0.5, 6.2, -42], [0, 3, 10], 44]; C.fx('six', { x: 0, z: 55 }); C.fx('wicket');
      const t0 = performance.now(); for (let i = 0; i < 120; i++) { C.tick(1 / 60); C.render(); } const ms = (performance.now() - t0) / 120; window.DCAM = null;
      return { msPerFrameSoftwareGL: +ms.toFixed(1), particles: C.pyro().live, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null }; });
    if (!LIVE) await shot('fire-six-tv-camera', [[0.5, 6.2, -42], [0, 3, 10], 44]);
    assert.deepEqual(errors, [], 'no page errors');
    results.ok = true;
  } catch (e) {
    results.ok = false; results.error = String(e && e.stack || e); results.pageErrors = errors;
    try { await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }); } catch (_) {}
    console.error(e);
  } finally {
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
    console.log(JSON.stringify({ ok: results.ok, checks: results.checks.length, dismissals: results.dismissals.map(d => [d.how, d.result]), perf: results.perf, error: results.error }, null, 1));
    await browser.close(); server.close();
    process.exit(results.ok ? 0 : 1);
  }
})();
