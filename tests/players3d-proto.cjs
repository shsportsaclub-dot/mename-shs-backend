// Side-by-side for the owner's choice: the current 3D players (A) and prototype B (?proto=b: natural glances and
// listening nods ported from 3DHumanAvatar, Apache-2.0). Same page, same script, same moments, same cameras.
// Usage: node tests/players3d-proto.cjs <base-url>  -> runtime-evidence/proto-{a,b}-*.jpg and "PROTO {...}" lines.
const fs = require('fs');
const { chromium } = require('playwright');
const base = (process.argv[2] || 'http://localhost:8092').replace(/\/$/, '');
fs.mkdirSync('runtime-evidence', { recursive: true });
const URL = '/shb/game.html?mode=embed&faceid=1&motion=natural&look=natural';
async function run(b, v) {
  const p = await b.newPage({ viewport: { width: 800, height: 450 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + URL + (v === 'b' ? '&proto=b' : '&proto=a'), { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.CRK && window.__shbShot && !document.getElementById('load'), null, { timeout: 120000 });
  await p.evaluate(() => { CRK.teams.A.col = '#c8102e'; CRK.teams.B.col = '#1d4ed8'; CRK.applyTeams() });
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });
  await p.waitForTimeout(6000);
  const shot = async n => { const d = await p.evaluate(() => { CRK.render(); return __shbShot('image/jpeg', 0.82) }); fs.writeFileSync(`runtime-evidence/proto-${v}-${n}.jpg`, Buffer.from(d.split(',')[1], 'base64')) };
  await p.evaluate(() => { const T = window.THREE; CRK.manual = true; window.__wp = o => o.getWorldPosition(new T.Vector3()); window.__step = s => { for (let i = 0, n = Math.round(s * 60); i < n; i++) CRK.tick(1 / 60) } });
  const out = { v, real, proto: await p.evaluate(() => CRK.proto ? CRK.proto() : false) };
  // 1. between balls: one fielder's head and shoulders, 6 frames 1 s apart
  await p.evaluate(() => __step(4));
  const headTurn = [];
  for (let i = 0; i < 6; i++) {
    await p.evaluate(() => { const f = CRK.fielders[2], h = __wp(f.rig.b.head), F = { x: Math.sin(f.yaw), z: Math.cos(f.yaw) }; CRK.aim([h.x + F.x * 1.6 + F.z * 0.5, h.y + 0.05, h.z + F.z * 1.6 - F.x * 0.5], [h.x, h.y - 0.12, h.z]) });
    await shot('head' + i);
    headTurn.push(await p.evaluate(() => { const h = CRK.fielders[2].rig.b.head, q = h.getWorldQuaternion(new window.THREE.Quaternion()); return [q.x, q.y, q.z, q.w].map(x => +x.toFixed(3)) }));
    await p.evaluate(() => __step(1));
  }
  out.headTurn = headTurn;
  // 2. a stoppage: the group beside the pitch, 6 frames 1.2 s apart
  await p.evaluate(() => { CRK.setBreak && CRK.setBreak('drinks'); __step(16) });
  for (let i = 0; i < 6; i++) { await p.evaluate(() => CRK.aim([8.4, 1.75, -5.6], [5.2, 1.3, -8.4])); await shot('group' + i); await p.evaluate(() => __step(1.2)) }
  out.errs = errs; await p.close(); return out;
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const v of ['a', 'b']) { let r; try { r = await run(b, v) } catch (e) { r = { v, fail: String(e && e.stack || e).slice(0, 600) } } console.log('PROTO ' + JSON.stringify(r)) }
  await b.close();
})();
