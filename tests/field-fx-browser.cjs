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

    // ---------- 6. left-handed batter: mirrored stance, grip, shots and running; the field mirrored for him (ICC 28.4: leg side max 5, max 2 behind square) ----------
    if (!LIVE) {
      const handWait = () => page.evaluate(() => { const C = window.CRK; for (let i = 0; i < 1500 && C.hand().pend != null; i++) C.tick(1 / 60); for (let i = 0; i < 1500 && C.batDbg().settle; i++) C.tick(1 / 60); });
      const FRONT = [[0.0, 1.55, -7.2], [0, 1.0, -1.3], 34], BEHIND = [[0, 1.9, 6.5], [0, 1.0, -1.3], 30], SIDE = [[-6.5, 1.5, -1.6], [0, 1.0, -1.3], 36];
      await page.evaluate(() => { const C = window.CRK; C.target(null); C.wantHow(''); C.setField({ fmt: 't20', overs: 20, balls: 40, spin: false, lh: false }); }); await settle(); await handWait(); await step(0.5);
      const rh = await page.evaluate(() => ({ hand: window.CRK.hand(), plan: window.CRK.fieldPlan(), bat: window.CRK.batPos() }));
      assert.equal(rh.hand.lh, false, 'right-hander first');
      for (const [n, c] of [['front', FRONT], ['behind', BEHIND], ['side', SIDE]]) await shot('hand-rhb-' + n, c);
      await shot('hand-rhb-field', TOP);
      await page.evaluate(() => window.CRK.setField({ fmt: 't20', overs: 20, balls: 40, spin: false, lh: true }));
      const moving = await page.evaluate(() => window.CRK.fieldShow());
      await settle(); await handWait(); await step(0.5);
      const lh = await page.evaluate(() => ({ hand: window.CRK.hand(), plan: window.CRK.fieldPlan(), bat: window.CRK.batPos(), state: window.CRK.batDbg() }));
      assert.equal(lh.hand.lh, true, 'left-hander on strike ' + JSON.stringify(lh.hand));
      assert.equal(lh.hand.mir, true, 'drawn as a left-hander in his stance ' + JSON.stringify(lh.hand) + JSON.stringify(lh.state));
      assert.ok(lh.hand.at[0] > 0.3 && rh.hand.at[0] < -0.3, 'he takes guard on the other side of the stumps: ' + lh.hand.at + ' / ' + rh.hand.at);
      assert.ok(lh.bat[0] > 0 && rh.bat[0] < 0, 'his body is there too: ' + lh.bat + ' / ' + rh.bat);
      assert.ok(lh.plan.check.ok, 'LHB field legal: ' + lh.plan.check.errors);
      assert.ok(lh.plan.check.legSide <= 5 && lh.plan.check.behindLeg <= 2, 'LHB leg-side limits');
      const byName = Object.fromEntries(rh.plan.fielders.map(f => [f.name, f.home]));
      let mirrored = 0; for (const f of lh.plan.fielders) { const r = byName[f.name]; if (r && Math.abs(f.home[0] + r[0]) < 0.8 && Math.abs(f.home[1] - r[1]) < 0.8) mirrored++; }
      assert.ok(mirrored >= 9, 'field is the right-hander\'s field in a mirror: ' + mirrored + ' of 10');
      assert.ok(Math.sign(lh.plan.fielders[0].home[0]) !== Math.sign(rh.plan.fielders[0].home[0]) || Math.abs(lh.plan.fielders[0].home[0]) < 0.2, 'keeper on his side');
      const slips = lh.plan.fielders.filter(f => /slip|gully/i.test(f.name));
      for (const f of slips) assert.ok(f.home[0] < 0, 'LHB ' + f.name + ' on the off side (x<0): ' + f.home);
      for (const [n, c] of [['front', FRONT], ['behind', BEHIND], ['side', SIDE]]) await shot('hand-lhb-' + n, c);
      await shot('hand-lhb-field', TOP);
      results.checks.push({ name: 'left-handed batter', fieldMovedOnChange: moving, guardRHB: rh.hand.at, guardLHB: lh.hand.at, mirroredSpots: mirrored, legSide: lh.plan.check.legSide, behindSquareLeg: lh.plan.check.behindLeg, slipsLHB: slips.map(f => [f.name, f.home]), keeperLHB: lh.plan.fielders[0].home });
      // his strokes: the same stroke goes to the other side of the ground; the ball lines are set against him (outside off is x<0)
      const strokes = [];
      for (const [hand, del, sh] of [[true, 'full', 'cover'], [true, 'bouncer', 'pull'], [true, 'shortwide', 'cut'], [false, 'full', 'cover'], [false, 'bouncer', 'pull']]) {
        await page.evaluate(l => window.CRK.setField({ fmt: 't20', overs: 20, balls: 40, spin: false, lh: l }), hand); await settle(); await handWait();
        const r = await page.evaluate(async ([del, sh, hand]) => {
          const C = window.CRK; window.DCAM = null; C.target(null); C.wantHow(''); C.setDelivery(del); C.setShot(sh); C.setLofted(false); C.auto = true;
          for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); }
          const o = { hand, del, sh, line: C.bw.del.x, v: null, info: '', mirDuring: null, phases: {}, frames: 0 };
          for (let i = 0; i < 1500 && C.state().phase !== 'dead'; i++) { C.tick(1 / 60); const ph = C.state().phase; o.phases[ph] = (o.phases[ph] || '') + (C.hand().mir ? 'M' : '-').slice(0, 1); if (ph === 'delivery' && o.mirDuring !== false) o.mirDuring = C.hand().mir;
            if (C.state().phase === 'hit' && !o.v) { o.v = C.ball.v.toArray().map(x => +x.toFixed(2)); o.info = C.state().info; }
            if (hand && sh === 'cover' && !['idle', 'runup'].includes(C.state().phase) && i % 2 === 0 && o.frames < 70) { window.DCAM = [[0.0, 1.7, -8.5], [0.2, 0.9, -1.3], 38]; C.render(); await window.__grab2('lhb-cover'); o.frames++; } }
          window.DCAM = null; return o; }, [del, sh, hand]);
        strokes.push(r);
      }
      results.checks.push({ name: 'left-hander strokes', strokes });
      for (const r of strokes) {
        assert.ok(r.hand ? r.line < 0.35 : r.line > -0.35, 'ball line set against the batter ' + JSON.stringify(r));
        if (r.hand) assert.equal(r.mirDuring, true, 'left-hander through the delivery');
        if (!r.v || /edge|Blocked|defence/i.test(r.info)) continue;   // an edge or a block flies where the bat face sends it
        const offSide = r.hand ? r.v[0] < 0 : r.v[0] > 0;
        if (r.sh === 'cover' || r.sh === 'cut') assert.ok(offSide, `${r.hand ? 'LHB' : 'RHB'} ${r.sh} goes to the off side: ${JSON.stringify(r)}`);
        if (r.sh === 'pull') assert.ok(!offSide, `${r.hand ? 'LHB' : 'RHB'} pull goes to the leg side: ${JSON.stringify(r)}`);
      }
      // a run and a dismissal for the left-hander: running lane, the field and the out on his side
      await page.evaluate(() => window.CRK.setField({ fmt: 't20', overs: 20, balls: 40, spin: false, lh: true })); await settle(); await handWait();
      const run = await page.evaluate(async () => { const C = window.CRK; window.DCAM = null; C.setDelivery('good'); C.setShot('straight'); C.auto = true; C.target('2'); C.wantHow('');
        for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); }
        const o = { xs: [], result: null }; for (let i = 0; i < 1200 && C.state().phase !== 'dead'; i++) { C.tick(1 / 60); const ri = C.runsInfo(); if (ri && i % 20 === 0) { const b = C.batPos(); o.xs.push(b[0]); } }
        o.result = C.state().dead; C.target(null); return o; });
      assert.ok(run.xs.length > 3 && run.xs.every(x => x > 0.2), 'left-hander runs on his side of the pitch: ' + run.xs);
      results.checks.push({ name: 'left-hander running', xs: run.xs, result: run.result });
      for (const [how, del, sh] of [['caught-keeper', 'shortwide', 'cut'], ['lbw', 'pads', 'leave'], ['stumped', 'shortwide', 'leave']]) {
        await settle();
        const r = await page.evaluate(async ([how, del, sh]) => { const C = window.CRK; window.DCAM = null; C.setDelivery(del); C.setShot(sh); C.setLofted(false); C.auto = true; C.target('W'); C.wantHow(how);
          for (let i = 0; i < 600 && C.state().phase === 'idle'; i++) { C.bowl(); C.tick(1 / 60); }
          const o = { how, catcher: null, n: 0 }; for (let i = 0; i < 1500 && C.state().phase !== 'dead'; i++) { C.tick(1 / 60); if (C.catcher && !o.catcher) o.catcher = C.catcher();
            if (!['idle', 'runup'].includes(C.state().phase) && i % 2 === 0 && o.n < 100) { C.render(); await window.__grab2('lhb-' + how); o.n++; } }
          o.result = C.state().dead && C.state().dead.how; o.hand = C.hand(); o.keeper = C.fielders[0].home.toArray().map(v => +v.toFixed(2)); C.target(null); C.wantHow(''); return o; }, [how, del, sh]);
        await shot('out-lhb-' + how);
        results.dismissals.push({ ...r, lh: true });
        assert.match(r.result || '', { 'caught-keeper': /Caught/, lbw: /LBW/, stumped: /Stumped/ }[how], 'LHB ' + how + ': ' + r.result);
        if (how === 'stumped') assert.ok(r.keeper[0] < 0, 'keeper up on the left-hander\'s off side: ' + r.keeper);
      }
      // strike back to a right-hander: everything flips back
      await page.evaluate(() => window.CRK.setField({ fmt: 't20', overs: 20, balls: 40, spin: false, lh: false })); await settle(); await handWait(); await step(0.5);
      const back = await page.evaluate(() => ({ hand: window.CRK.hand(), plan: window.CRK.fieldPlan() }));
      assert.equal(back.hand.lh, false); assert.equal(back.hand.mir, false); assert.ok(back.plan.check.ok);
      await shot('hand-rhb-again-front', FRONT);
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
