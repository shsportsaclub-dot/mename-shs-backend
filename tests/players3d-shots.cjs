// 3D players check: opens the broadcast game the way the live page does (real people from /vendor/), then photographs
// the kit close up and every bowling action family at its key moments (bound, coil, front-foot contact, release, follow-through).
// Opens the page with look=natural&motion=natural, as the live 3D View does (virtual-live.html).
// Usage: node tests/players3d-shots.cjs <base-url> <label>   -> runtime-evidence/p3d-<label>-*.png, one line "P3D {...}" per run.
const fs = require('fs');
const { chromium } = require('playwright');
const base = (process.argv[2] || 'http://localhost:8092').replace(/\/$/, '');
const label = process.argv[3] || 'run';
const mode = process.argv[4] || 'full';   // 'phone' = only the phone memory pass; 'kit' = only the kit close-ups of a bare-headed fielder
const { execSync } = require('node:child_process');
const rss = t => { try { return Math.round(execSync(`ps -eo rss=,args= | grep -- '--type=${t}' | grep -v grep || true`, { encoding: 'utf8' }).split('\n').filter(Boolean).reduce((a, l) => a + (+l.trim().split(/\s+/)[0] || 0), 0) / 1024) } catch { return null } };
async function phone(b) {   // iPhone-size touch screen, so the page takes the half-size phone bodies (…m.glb) as on a real phone
  const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage(), errs = [];p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/shb/game.html?look=natural&motion=natural', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.CRK && !document.getElementById('load'), null, { timeout: 120000 });
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });
  await p.evaluate(() => { try { CRK.bowl() } catch (e) {} }); await p.waitForTimeout(20000);
  const r = { real, heapMB: await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null), rendererMB: rss('renderer'), gpuMB: rss('gpu-process'), errs };
  try { const d = await p.evaluate(() => window.__shbShot('image/jpeg', 0.85)); fs.writeFileSync(out('phone').replace('.png', '.jpg'), Buffer.from(d.split(',')[1], 'base64')) } catch (e) { r.shot = e.message }
  await ctx.close(); return r;
}
// kit close-ups like the user's own check (front, back, side, collar, hair, whole body) on a bare-headed fielder, so the hair shows
async function kitClose(b) {
  const p = await b.newPage({ viewport: { width: 960, height: 600 } }), errs = [];p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/shb/game.html?look=natural&motion=natural', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.CRK && window.__shbShot && !document.getElementById('load'), null, { timeout: 120000 });
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });
  await p.waitForTimeout(3000);
  const at = await p.evaluate(() => { CRK.manual = true; for (let i = 0; i < 30; i++) CRK.tick(1 / 60);
    let o = Object.values(CRK.bowler.rig || {}).find(x => x && x.isObject3D); while (o && o.parent) o = o.parent; if (!o) return null;
    const shown = m => { for (let q = m; q; q = q.parent) if (!q.visible) return false; return true };
    let pick = null, cloth = 0, collar = 0; o.updateMatrixWorld(true);
    o.traverse(m => { if (!m.isSkinnedMesh || !m.material) return; if (/^sh-(shirt|trousers)-cloth$/.test(m.name)) cloth++; if (m.name === 'sh-collar') collar++;
      if (!pick && m.material.name === 'Hair' && shown(m)) pick = m });
    if (!pick) return { cloth, collar };
    const B = n => pick.skeleton.bones.find(x => x.name === n), V = pick.position.constructor;
    const h = B('Head').getWorldPosition(new V()), c = B('Spine2').getWorldPosition(new V()), hp = B('Hips').getWorldPosition(new V());
    const f = new V(0, -1, 0).transformDirection(pick.matrixWorld); f.y = 0; f.normalize(); const r = new V().crossVectors(f, new V(0, 1, 0)).normalize();
    const K = Math.max(.2, (h.y - hp.y) / .72);   /* scene units per metre of this body (hips to head is about 0.72 m) */
    const P = (v, ...k) => { const w = v.clone(); for (let i = 0; i < k.length; i += 2) w.addScaledVector(k[i], k[i + 1] * K); return w.toArray() }, up = new V(0, 1, 0);
    const mid = c.clone().lerp(hp, .5);
    const res = { dbg: { h: h.toArray().map(x => +x.toFixed(2)), c: c.toArray().map(x => +x.toFixed(2)), hp: hp.toArray().map(x => +x.toFixed(2)), f: f.toArray().map(x => +x.toFixed(2)) }, K, cloth, collar, soft: !!pick.material.userData.shSoftHair, views: [
      ['front', P(c, f, 1.9, up, .05), P(c, up, -.12)], ['back', P(c, f, -1.9, up, .05), P(c, up, -.12)], ['side', P(mid, r, 1.7, f, .3, up, .1), mid.toArray()],
      ['collar', P(c, f, .8, up, .25, r, .2), P(c, up, .2)], ['hair', P(h, f, .55, r, .3, up, .08), h.toArray()], ['full', P(hp, f, 3.2, r, .6, up, .2), P(hp, up, .05)]] };
    res.shots = res.views.map(([n, cam, tgt]) => { CRK.aim(cam, tgt); return [n, window.__shbShot('image/png')] });   /* same instant: fielders keep walking between calls */
    return res });
  if (at && at.views) for (const [n, d] of at.shots) fs.writeFileSync(out('close-' + n), Buffer.from(d.split(',')[1], 'base64'));
  await p.close(); return { real, errs, cloth: at && at.cloth, collar: at && at.collar, softHair: at && at.soft, K: at && at.K, dbg: at && at.dbg, views: at && at.views ? at.views.length : 0 };
}
fs.mkdirSync('runtime-evidence', { recursive: true });
const out = n => `runtime-evidence/p3d-${label}-${n}.png`;

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
  if (mode === 'phone') { console.log('P3D', JSON.stringify({ label, phone: await phone(b) })); await b.close(); return; }
  if (mode === 'kit') { console.log('P3D-KIT', JSON.stringify({ label, kit: await kitClose(b) })); await b.close(); return; }
  const p = await b.newPage({ viewport: { width: 960, height: 600 } });
  const errs = [], miss = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('response', r => { if (/\/vendor\//.test(r.url()) && r.status() >= 400) miss.push(r.status() + ' ' + r.url().replace(base, '')); });
  await p.goto(base + '/shb/game.html?look=natural&motion=natural', { waitUntil: 'load', timeout: 120000 });
  const cons = [];p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') cons.push(m.text().slice(0, 300)) });
  try { await p.waitForFunction(() => window.CRK && window.__shbShot && !document.getElementById('load'), null, { timeout: 120000 }) }
  catch (e) { console.log('P3D-LOAD', JSON.stringify({ errs, miss, cons: cons.slice(0, 20), st: await p.evaluate(() => ({ crk: !!window.CRK, shot: !!window.__shbShot, load: document.getElementById('load')?.textContent?.slice(0, 200) })) })); throw e }
  // the live page asks for the real people the same way (game-link.js)
  const shot = async n => { const d = await p.evaluate(() => window.__shbShot('image/png')); fs.writeFileSync(out(n), Buffer.from(d.split(',')[1], 'base64')); };
  const kit = async tag => {   // close-ups of the batter in the stance and the bowler at the mark
    await p.evaluate(() => { CRK.manual = true; for (let i = 0; i < 30; i++) CRK.tick(1 / 60) });
    await p.evaluate(() => { const h = CRK.batPos(); CRK.aim([h[0] - 4.6, h[1] + 0.3, h[2] - 7.4], [h[0], h[1] - 0.05, h[2]]) }); await shot(tag + '-batter');
    await p.evaluate(() => { const q = CRK.bowler.pos; CRK.aim([q.x + 5.6, 1.3, q.z + 6.8], [q.x, 0.95, q.z]) }); await shot(tag + '-bowler');
    await p.evaluate(() => { CRK.manual = false });
  };
  await p.waitForTimeout(1500);
  await kit('kit-before');   // what the page shows when the real people cannot load (the robot stand-in body)
  const real = await p.evaluate(async () => { try { await CRK.realPlayers({ base: '/vendor/' }); return 'ok' } catch (e) { return 'fail ' + e.message } });   // as game-link.js does on the live page
  await p.waitForTimeout(3000);
  await kit('kit-after');
  const info = await p.evaluate(() => { let rbx = 0; const seen = new Set(); CRK.bowler.rig && Object.values(CRK.bowler.rig).forEach(o => { if (o && o.isObject3D && o.traverse) o.traverse(m => { if (m.material && !seen.has(m.material.uuid)) { seen.add(m.material.uuid); if (m.material.normalMap && m.material.userData && m.material.userData.rbx) rbx++ } }) });
    return { clothMaps: rbx, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null } });
  // every bowling action family (found by name), right-arm and left-arm
  const fams = await p.evaluate(() => CRK.bowlFamilies ? CRK.bowlFamilies() : []);
  const rows = [];
  for (const f of fams) {
    const r = await p.evaluate(f => {
      CRK.setLook('bowl', null, null, f.name, { style: f.style });
      const prof = CRK.bowlerProfile(); if (prof.action !== f.id) return { id: f.id, skip: prof.action };
      CRK.manual = true; CRK.replay.auto = false; for (let i = 0; i < 3600 && (CRK.state().phase !== 'idle' || CRK.replay.on); i++) CRK.tick(1 / 60); CRK.bowl(); for (let i = 0; i < 1200 && !CRK.bw.go; i++) CRK.tick(1 / 60);
      return { id: f.id, prof };
    }, f);
    if (r.skip !== undefined) { rows.push(r); continue; }
    const marks = await p.evaluate(() => { for (let i = 0; i < 1200 && !CRK.bw.pl; i++) CRK.tick(1 / 60); const pl = CRK.bw.pl; return pl ? { TA: CRK.bw.R.TA, tBF: pl.tBF, tFF: pl.tFF, tR: pl.tR, tE: pl.tE } : null });
    if (!marks) { rows.push({ id: f.id, noplan: 1 }); continue; }
    const at = [['bound', marks.tBF * 0.45], ['coil', marks.tBF], ['ffc', marks.tFF], ['release', marks.tR], ['follow', marks.tR + (marks.tE - marks.tR) * 0.6]];
    for (const [k, ta] of at) {
      await p.evaluate(t => { let g = 0; while (CRK.bw.t - CRK.bw.R.TA < t && g++ < 4000) CRK.tick(1 / 120); const q = CRK.bowler.pos; CRK.aim([q.x + 8.5, 1.15, q.z + 0.6], [q.x, 1.0, q.z + 0.6]) }, ta);
      await shot(`act-${f.id}-${f.side}-${k}`);
    }
    for (let i = 0; i < 40; i++) { const ph = await p.evaluate(() => { for (let j = 0; j < 60; j++) CRK.tick(1 / 60); return CRK.state().phase }); if (ph === 'idle') break; }
    rows.push({ id: f.id, side: f.side, ok: 1 });
  }
  await p.close();
  const ph = await phone(b);
  console.log('P3D', JSON.stringify({ label, real, info, miss, errs, rows, phone: ph }));
  await b.close();
  if (errs.length) process.exit(1);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
