// Live 3D checks for three things the owner saw on the live broadcast:
//  1. head gear: a cap or helmet must never grow (it became a giant dome over the pitch after a new batter came in)
//  2. motion: no player stands frozen between balls or in a stoppage (injury, drinks, review…); fielders gather and go back
//  3. equipment: our own bat, stumps and ball, close up
// Opens the game the two ways the live page does (plain embed, and the 3D-only view with faceid + natural look and motion).
// Usage: node tests/players3d-live-bugs.cjs <base-url> <label>  -> runtime-evidence/live-<label>-*.jpg and one "LIVE3D {...}" line per variant.
const fs = require('fs');
const { chromium } = require('playwright');
const base = (process.argv[2] || 'http://localhost:8092').replace(/\/$/, '');
const label = process.argv[3] || 'run';
fs.mkdirSync('runtime-evidence', { recursive: true });
const save = (name, d) => fs.writeFileSync(`runtime-evidence/live-${label}-${name}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
const VARIANTS = { embed: '/shb/game.html?mode=embed', only3d: '/shb/game.html?mode=embed&faceid=1&motion=natural&look=natural' };

async function run(b, key) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }), errs = [], bad404 = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('response', r => { if (r.status() >= 400 && /\/vendor\//.test(r.url())) bad404.push(r.status() + ' ' + r.url().replace(base, '')) });
  await p.goto(base + VARIANTS[key], { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.CRK && window.__shbShot && !document.getElementById('load'), null, { timeout: 120000 });
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });
  await p.waitForTimeout(6000);   // motion clips load alongside the bodies
  const out = { key, real, errs, bad404 };
  // one page-side helper set, kept on window
  await p.evaluate(() => {
    const T = window.THREE;
    window.__rigs = () => [['bat', CRK.batterRig()], ['bowl', CRK.bowler.rig], ...CRK.fielders.map((f, i) => ['f' + i, f.rig]), ...CRK.extras.map((e, i) => ['x' + i, e.rig])].filter(r => r[1] && r[1].root);
    window.__gear = () => { const res = { max: 0, worst: null, per: {} }, bx = new T.Box3(), sz = new T.Vector3();
      for (const [n, r] of __rigs()) { r.root.updateMatrixWorld(true); let m = 0, w = null;
        r.root.traverse(o => { if (!o.isMesh || o.isSkinnedMesh) return; for (let q = o; q; q = q.parent) if (!q.visible) return;
          bx.setFromObject(o); bx.getSize(sz); const d = Math.max(sz.x, sz.y, sz.z); if (d > m) { m = d; w = (o.name || o.geometry.type) + '<' + (o.parent && (o.parent.name || o.parent.type)) } });
        res.per[n] = +m.toFixed(2); if (m > res.max) { res.max = +m.toFixed(2); res.worst = n + ' ' + w } }
      return res };
    window.__wp = o => o && o.getWorldPosition ? o.getWorldPosition(new T.Vector3()) : null;
    window.__probe = r => { const b = r.b || {}, last = a => Array.isArray(a) ? a[a.length - 1] : a; return [b.head, last(b.armL), last(b.armR), b.hips].map(__wp).filter(Boolean) };
  });
  // ---- 1. head gear before and after the people at the crease change (new batter, new bowler, pace <-> spin)
  out.gearStart = await p.evaluate(() => { CRK.manual = true; for (let i = 0; i < 60; i++) CRK.tick(1 / 60); return __gear() });
  out.gearAfter = await p.evaluate(() => {
    const names = [['bat', 'Velic S'], ['ns', 'Indah Agustina R'], ['bowl', 'Keawjumpol K'], ['bat', 'New Batter Nine'], ['ns', 'Last Batter Ten']];
    for (const [w, n] of names) { CRK.setLook(w, null, null, n); for (let i = 0; i < 20; i++) CRK.tick(1 / 60) }
    CRK.setBowlType(true); for (let i = 0; i < 20; i++) CRK.tick(1 / 60); CRK.setBowlType(false); for (let i = 0; i < 60; i++) CRK.tick(1 / 60);
    return __gear() });
  // the same player's face re-seeded in place (what happens on the live page when a new batter or bowler comes in): head gear must keep its size
  out.gearReseed = await p.evaluate(() => { for (const [n, r] of __rigs()) { try { r.dress && r.dress.setFace && r.dress.setFace('Reseed ' + n) } catch (e) {} }
    for (let i = 0; i < 30; i++) CRK.tick(1 / 60); return __gear() });
  const shot = async n => { const d = await p.evaluate(() => { CRK.render(); return __shbShot('image/jpeg', 0.82) }); save(key + '-' + n, d) };
  await p.evaluate(() => { CRK.camModeSet('top'); for (let i = 0; i < 90; i++) CRK.tick(1 / 30) }); await shot('drone');
  await p.evaluate(() => { const h = __wp(CRK.batterRig().b.head); CRK.aim([h.x - 2.2, h.y + 0.6, h.z - 5.5], [h.x, h.y - 0.4, h.z]) }); await shot('batter');
  // ---- 2. motion between balls: every player's head, hands and hips over 6 s of an idle gap
  const sample = () => p.evaluate(() => __rigs().map(([n, r]) => [n, __probe(r).map(v => v.toArray())]));
  const seq = [];
  await p.evaluate(() => { const f = CRK.fielders[3] || CRK.fielders[0], q = f.pos; CRK.aim([q.x + 7, 2.6, q.z + 7], [q.x, 1.0, q.z]) });
  for (let s = 0; s <= 6; s++) { seq.push(await sample()); if (s < 6) { await shot('idle' + s); await p.evaluate(() => { for (let i = 0; i < 30; i++) CRK.tick(1 / 30) }) } }
  const motion = {};
  for (const [n] of seq[0]) { let mx = 0; const a0 = seq[0].find(x => x[0] === n)[1];
    for (const fr of seq) { const a = fr.find(x => x[0] === n)[1]; a.forEach((v, i) => { if (a0[i]) mx = Math.max(mx, Math.hypot(v[0] - a0[i][0], v[1] - a0[i][1], v[2] - a0[i][2])) }) }
    motion[n] = +mx.toFixed(3) }
  out.motion = motion; out.frozen = Object.entries(motion).filter(([, v]) => v < 0.02).map(([n]) => n);
  // the striker between balls over 20 s: where his hips are and what drives him (settle routine, stance, entry, ...)
  out.batIdle = await p.evaluate(() => { const L = []; for (let k = 0; k < 40; k++) { for (let i = 0; i < 30; i++) CRK.tick(1 / 60);
      const h = __wp(CRK.batterRig().b.hips), d = CRK.batDbg ? CRK.batDbg() : {}; L.push([+h.x.toFixed(2), +h.z.toFixed(2), d.settle ? 1 : 0, d.idleT, d.phase, d.bs, d.ent ? 'ent' : '', d.wkc ? 'wkc' : '', d.kitted ? 'k' : 'nok', d.replay ? 'rep' : '', d.matchOver ? 'over' : ''].join(' ')) } return L });
  // photos of the striker through one between-ball gap, from a fixed camera (the view that used to leave him frozen)
  await p.evaluate(() => { const h = __wp(CRK.batterRig().b.hips); CRK.aim([h.x - 4.2, 1.9, h.z - 6.5], [h.x + 0.3, 0.9, h.z]) });
  for (let s = 0; s < 6; s++) { await shot('batgap' + s); await p.evaluate(() => { for (let i = 0; i < 40; i++) CRK.tick(1 / 30) }) }
  out.moc = await p.evaluate(() => Object.keys(CRK.mocClips() || {}).length);
  // ---- 3. a stoppage (injury break): fielders walk in and gather, then go back
  out.hasBreak = await p.evaluate(() => typeof CRK.setBreak === 'function');
  const homeDist = () => p.evaluate(() => CRK.fielders.map(f => +f.pos.distanceTo(f.home).toFixed(1)));
  if (out.hasBreak) {
    await p.evaluate(() => { CRK.setBreak('injury'); CRK.camModeSet('top') });
    for (let s = 0; s < 4; s++) { await p.evaluate(() => { for (let i = 0; i < 120; i++) CRK.tick(1 / 30) }); await shot('brk' + s) }
    out.inBreak = await homeDist();
    await p.evaluate(() => { CRK.camModeSet('free'); CRK.aim([8.6, 1.6, -5.4], [5.2, 0.5, -8.4]) }); await shot('huddle-a');
    await p.evaluate(() => { CRK.aim([-8.6, 1.6, -15.2], [-5.2, 0.5, -12.2]) }); await shot('huddle-b');
    out.crouch = await p.evaluate(() => CRK.fielders.filter(f => f.rig && f.rig.mName === 'Crouch_Idle_Loop').length);
    await p.evaluate(() => { const f = CRK.fielders[1], h = __wp(f.rig.b.armR[f.rig.b.armR.length - 1]); CRK.aim([h.x + 0.28, h.y + 0.05, h.z + 0.28], [h.x, h.y - 0.05, h.z]) }); await shot('hand');
    await p.evaluate(() => CRK.camModeSet('top'));
    out.gearBreak = await p.evaluate(() => __gear());
    await p.evaluate(() => { CRK.setBreak(''); for (let i = 0; i < 30 * 25; i++) CRK.tick(1 / 30) });
    out.afterBreak = await homeDist(); await shot('back');
  }
  // ---- 4. equipment close-ups: stumps, bat, ball
  await p.evaluate(() => { CRK.camModeSet('free') });
  const eq = async (n, fn) => { await p.evaluate(fn); await shot('eq-' + n) };
  await eq('stumps', () => { const s = CRK.stumpPos()[1]; CRK.aim([s[0] + 0.55, 0.62, s[2] + 1.05], [s[0], 0.42, s[2]]) });
  await eq('bat-face', () => { const b = CRK.bat; b.position.set(1.4, 0.75, -4); b.quaternion.set(0, 0, 0, 1); b.updateMatrixWorld(true); CRK.aim([1.4, 0.5, -3.05], [1.4, 0.45, -4]) });
  await eq('bat-back', () => { CRK.aim([1.75, 0.5, -4.85], [1.4, 0.45, -4]) });
  await eq('ball', () => { let o = null; CRK.bat.parent.traverse(m => { if (!o && (m.name === 'sh-cricket-ball' || (m.isMesh && m.geometry && m.geometry.parameters && Math.abs((m.geometry.parameters.radius || 0) - 0.036) < 1e-4 && m.geometry.type === 'SphereGeometry'))) o = m });
    if (!o) return; o.visible = true; o.position.set(-1.2, 0.036, -4); o.rotation.set(0.4, 0.6, 0); o.updateMatrixWorld(true); CRK.aim([-1.2 + 0.17, 0.1, -4 + 0.17], [-1.2, 0.036, -4]) });
  out.errs = errs; await p.close(); return out;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const k of Object.keys(VARIANTS)) { let r; try { r = await run(b, k) } catch (e) { r = { key: k, fail: String(e && e.stack || e).slice(0, 600) } } console.log('LIVE3D ' + label + ' ' + JSON.stringify(r)) }
  await b.close();
})();
