// Live 3D play checks, from the owner's feedback on the broadcast:
//  A. each bowler type has its own run-up and action (fast, off-spin, leg-spin): frames of the whole delivery, side on
//  B. both batters really run between the wickets (feet planted, no skating): frames + a foot-slide measure
//  C. the director's camera does not shake while the bowler walks back and runs in: camera jerk measure
//  D. the batter holds the bat in both gloved hands: close-ups + hand-to-handle distance
//  E. every player of a team wears the team's chosen jersey colour, also after new players come in
// Usage: node tests/players3d-live-play.cjs <base-url> <label>  -> runtime-evidence/play-<label>-*.jpg and "PLAY3D {...}" lines.
const fs = require('fs');
const { chromium } = require('playwright');
const base = (process.argv[2] || 'http://localhost:8092').replace(/\/$/, '');
const label = process.argv[3] || 'run';
fs.mkdirSync('runtime-evidence', { recursive: true });
const VARIANTS = { only3d: '/shb/game.html?mode=embed&faceid=1&motion=natural&look=natural', embed: '/shb/game.html?mode=embed' };
const BOWLERS = [['fast', 'Pace Bowler One', 'Right-arm fast'], ['off', 'Spin Bowler Two', 'Right-arm offbreak'], ['leg', 'Wrist Bowler Three', 'Legbreak googly'], ['medium', 'Medium Bowler Five', 'Right-arm medium'], ['unknown', 'Mystery Bowler Four', '']];

async function run(b, key) {
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + VARIANTS[key], { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.CRK && window.__shbShot && !document.getElementById('load'), null, { timeout: 120000 });
  await p.evaluate(() => { CRK.teams.A.col = '#c8102e'; CRK.teams.B.col = '#1d4ed8'; CRK.applyTeams() });
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });
  await p.waitForTimeout(6000);
  const out = { key, real };
  const shot = async n => { const d = await p.evaluate(() => { CRK.render(); return __shbShot('image/jpeg', 0.8) }); fs.writeFileSync(`runtime-evidence/play-${label}-${key}-${n}.jpg`, Buffer.from(d.split(',')[1], 'base64')) };
  await p.evaluate(() => {
    const T = window.THREE; CRK.manual = true;
    window.__wp = o => o.getWorldPosition(new T.Vector3());
    window.__step = (s, f) => { const n = Math.round(s * 60); for (let i = 0; i < n; i++) { CRK.tick(1 / 60); f && f() } };
    window.__waitIdle = () => { for (let i = 0; i < 60 * 30 && CRK.state().phase !== 'idle'; i++) CRK.tick(1 / 60) };
  });
  // E. jerseys: shirt colour of every player (team A = batters, team B = bowler and fielders)
  const kit = () => p.evaluate(() => { const col = r => { let shell = null, orig = null; r.root.traverse(m => { if (!m.material || !m.visible) return; const n = m.material.name || '', c = '#' + m.material.color.getHexString();
      if (m.name === 'sh-shirt-cloth') shell = shell || c; else if (/shirt|jersey/i.test(n)) orig = orig || c }); return shell || orig };
    const A = [CRK.batterRig(), ...(CRK.extras.filter(e => e.ns).map(e => e.rig))].map(col), B = [CRK.bowler.rig, ...CRK.fielders.map(f => f.rig)].map(col);
    return { A, B, sameA: new Set(A).size === 1, sameB: new Set(B).size === 1 } });
  out.kitStart = await kit();
  // A. bowling: each type, side-on frames through the run-up and delivery
  out.bowl = {};
  for (const [k, name, style] of BOWLERS) {
    const r = await p.evaluate(([name, style, spin]) => { __waitIdle(); CRK.setBowlType(spin); CRK.setLook('bowl', null, null, name, style ? { style } : { style: '' }); __step(1.5); CRK.auto = true; CRK.target('0'); return CRK.bowlerProfile() }, [name, style, k === 'unknown' ? null : k !== 'fast']);
    out.bowl[k] = r;
    await p.evaluate(() => { CRK.bowl(); for (let i = 0; i < 60 * 30 && !(CRK.state().phase === 'runup' && CRK.bw && CRK.bw.go); i++) CRK.tick(1 / 60) });   /* he walks back to his mark first, then sets off */
    out.bowl[k].phase = await p.evaluate(() => CRK.state().phase);
    for (let i = 0; i < 10; i++) { await p.evaluate(() => { const h = __wp(CRK.bowler.rig.b.hips); CRK.aim([h.x - 9, 1.9, h.z + 1], [h.x, 1.0, h.z]) }); await shot(`bowl-${k}-${i}`); await p.evaluate(dt => __step(dt), k === 'fast' ? 0.42 : 0.3) }
    await p.evaluate(() => __waitIdle());
  }
  out.kitAfterBowlers = await kit();
  // B. running two: side-on frames and a foot-slide measure on both runners
  await p.evaluate(() => { __waitIdle(); __step(2); CRK.auto = true; CRK.target('2'); CRK.aim([-15, 3.2, -10], [0, 0.9, -10]); CRK.bowl() });
  const slide = await p.evaluate(() => { const rs = () => [['striker', CRK.batterRig()], ['nonstriker', (CRK.extras.find(e => e.ns) || {}).rig]].filter(x => x[1]);
    const prev = {}, acc = {}; let ran = 0;
    for (let i = 0; i < 60 * 14; i++) { CRK.tick(1 / 60); const st = CRK.state();
      for (const [n, r] of rs()) { const hips = __wp(r.b.hips), fl = __wp(r.b.legL[r.b.legL.length - 1]), fr = __wp(r.b.legR[r.b.legR.length - 1]);
        if (prev[n]) { const v = Math.hypot(hips.x - prev[n].h.x, hips.z - prev[n].h.z) * 60, low = fl.y < fr.y ? fl : fr, pl = fl.y < fr.y ? prev[n].l : prev[n].r, fv = Math.hypot(low.x - pl.x, low.z - pl.z) * 60;
          if (v > 2) { const a = acc[n] || (acc[n] = { n: 0, slide: 0, maxV: 0, lift: 0 }); a.n++; a.maxV = Math.max(a.maxV, v); if (fv > 0.6 * v) a.slide++; a.lift = Math.max(a.lift, Math.abs(fl.y - fr.y)) } }
        prev[n] = { h: hips, l: fl, r: fr };
        if (i % 15 === 0 && (st.phase === 'hit' || st.phase === 'dead')) { const L = (window.__dbg = window.__dbg || []); if (L.length < 60) L.push([n, i, r.mode, +hips.x.toFixed(2), +hips.z.toFixed(2), +fl.y.toFixed(2), +fr.y.toFixed(2), r.b.legL.map(x => x.name).join('/')]) } } }
    acc.dbg = window.__dbg; acc.nsIndex = CRK.extras.findIndex(e => e.ns);
    for (const a of Object.values(acc)) { if (!a || a.n == null) continue; a.slideShare = +(a.slide / Math.max(1, a.n)).toFixed(2); a.maxV = +a.maxV.toFixed(1); a.lift = +a.lift.toFixed(2) } return acc });
  out.run = slide;
  await p.evaluate(() => { __waitIdle(); __step(2); CRK.auto = true; CRK.target('2'); CRK.bowl() });
  await p.evaluate(() => { for (let i = 0; i < 60 * 14 && !(CRK.state().phase === 'hit' || CRK.state().phase === 'dead'); i++) CRK.tick(1 / 60) });
  for (let i = 0; i < 10; i++) { await p.evaluate(() => { const a = __wp(CRK.batterRig().b.hips), ns = CRK.extras.find(e => e.ns), b = ns ? __wp(ns.rig.b.hips) : a, m = a.clone().add(b).multiplyScalar(0.5); CRK.aim([m.x - 11, 2.4, m.z], [m.x, 0.9, m.z]) }); await shot(`run-${i}`); await p.evaluate(() => __step(0.4)) }
  // C. director camera while the bowler walks back and runs in
  const cam = await p.evaluate(() => { __waitIdle(); CRK.camModeSet('auto'); const c = CRK.camera ? CRK.camera() : null, P = []; if (!c) return { na: true }; let shots = {};
    for (let i = 0; i < 60 * 9; i++) { CRK.tick(1 / 60); P.push(c.position.clone()) }
    CRK.bowl(); for (let i = 0; i < 60 * 3; i++) { CRK.tick(1 / 60); P.push(c.position.clone()) }
    const jerk = []; for (let i = 3; i < P.length; i++) { const a = P[i].clone().sub(P[i - 1].clone().multiplyScalar(3)).add(P[i - 2].clone().multiplyScalar(3)).sub(P[i - 3]).length() * 60 * 60 * 60; if (P[i].distanceTo(P[i - 1]) < 0.5) jerk.push(a) }
    jerk.sort((a, b) => a - b); return { p95: +(jerk[Math.floor(jerk.length * .95)] || 0).toFixed(0), p50: +(jerk[Math.floor(jerk.length * .5)] || 0).toFixed(0), n: jerk.length } });
  out.cam = cam;
  // D. the batter's hands on the handle, in his stance
  await p.evaluate(() => { __waitIdle(); __step(2); CRK.auto = true; CRK.target('0'); CRK.bowl(); for (let i = 0; i < 600 && CRK.state().phase !== 'runup'; i++) CRK.tick(1 / 60); __step(0.8) });   /* in his stance as the bowler runs in */
  out.grip = await p.evaluate(() => { const r = CRK.batterRig(), T = window.THREE, top = CRK.bat.localToWorld(new T.Vector3(0, 0.21, 0)), bot = CRK.bat.localToWorld(new T.Vector3(0, 0.03, 0)), ax = bot.clone().sub(top), L = ax.lengthSq();
    const d = h => { const t = Math.max(0, Math.min(1, h.clone().sub(top).dot(ax) / L)); return +h.distanceTo(top.clone().addScaledVector(ax, t)).toFixed(3) };
    return { left: d(__wp(r.b.armL[r.b.armL.length - 1])), right: d(__wp(r.b.armR[r.b.armR.length - 1])) } });
  await p.evaluate(() => { const h = CRK.bat.localToWorld(new window.THREE.Vector3(0, 0.12, 0)); CRK.aim([h.x - 0.75, h.y + 0.15, h.z - 0.75], [h.x, h.y, h.z]) }); await shot('grip-a');
  await p.evaluate(() => { const h = CRK.bat.localToWorld(new window.THREE.Vector3(0, 0.12, 0)); CRK.aim([h.x + 0.8, h.y + 0.1, h.z + 0.6], [h.x, h.y, h.z]) }); await shot('grip-b');
  await p.evaluate(() => { const h = __wp(CRK.batterRig().b.hips); CRK.aim([h.x - 1.4, h.y + 0.3, h.z - 3.2], [h.x, h.y - 0.1, h.z]) }); await shot('batter-full');
  // E again, after new players at the crease and a new bowler
  await p.evaluate(() => { for (const [w, n] of [['bat', 'Another Batter'], ['ns', 'Next Batter'], ['bowl', 'Change Bowler']]) { CRK.setLook(w, null, null, n); __step(0.5) } __step(2) });
  out.kitEnd = await kit();
  await p.evaluate(() => { CRK.camModeSet('free'); CRK.aim([0, 5, 14], [0, 1, -12]) }); await shot('teams');
  out.errs = errs; await p.close(); return out;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const k of Object.keys(VARIANTS)) { let r; try { r = await run(b, k) } catch (e) { r = { key: k, fail: String(e && e.stack || e).slice(0, 800) } } console.log('PLAY3D ' + label + ' ' + JSON.stringify(r)) }
  await b.close();
})();
