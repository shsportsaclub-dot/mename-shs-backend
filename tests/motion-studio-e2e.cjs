// Motion Studio end to end in a phone-size browser (CI): a video goes in, a 3D action comes out, it is saved, and the 3D match bowler plays it.
// 1. A test video of a known action: a known motion-capture clip played on a Rocketbox player and filmed side-on (ground truth known).
// 2. Each video (the test video and any real clips given in MS_VIDEOS) goes through the studio exactly as a phone user does it.
// 3. The known action is compared with what the studio read back (angle of every body segment).
// 4. It is saved through the admin API and the game's bowler is checked to play it in a delivery.
// Usage: node tests/motion-studio-e2e.cjs http://localhost:8095 <admin token>   (MS_VIDEOS="name|file|kind|arm,...")
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:8095', TOK = process.argv[3] || '', OUT = path.resolve('runtime-evidence/motion');
fs.mkdirSync(OUT, { recursive: true });
const report = { synthetic: null, videos: [], game: null, errors: [] };
const save = () => fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(t => { try { localStorage.setItem('sh.sess.v1', JSON.stringify({ tok: t, user: { role: 'admin', name: 'CI' } })); } catch {} }, TOK);
  const page = await ctx.newPage(); page.setDefaultTimeout(120000);
  page.on('pageerror', e => report.errors.push('studio: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 200)); });

  /* ---- 1. the test video of a known action ---- */
  await page.goto(BASE + '/motion-studio?test=1');
  const CLIP = process.env.MS_CLIP || 'Throw_Long';
  const synth = await page.evaluate(async (clipName) => {
    const THREE = await import('/vendor/three.module.js'), { GLTFLoader } = await import('/vendor/GLTFLoader.js'), SM = await import('/vendor/shmotion.js');
    const L = new GLTFLoader(), lib = await L.loadAsync('/vendor/sh_anim.glb'), bodyG = await L.loadAsync('/motion-studio/body-2.glb');
    const src = lib.scene, mx = new THREE.AnimationMixer(src), clips = Object.fromEntries(lib.animations.map(c => [c.name, c]));
    const pose = (n, t) => { mx.stopAllAction(); const a = mx.clipAction(clips[n]); a.reset(); a.play(); a.time = t; mx.update(0); src.updateMatrixWorld(true); };
    pose('A_TPose', 0); const DEF = SM.makeSolver(THREE, src);
    const c = clips[clipName], fps = 30, n = Math.floor(c.duration * fps), gt = [];
    for (let i = 0; i < n; i++) { pose(clipName, i / fps); gt.push(SM.synthLandmarks(THREE, DEF)); }
    // the known action on a real-looking player, facing across the picture (side-on camera, as the studio asks)
    const body = bodyG.scene, RB = SM.makeSolver(THREE, body), prep = SM.prepare(THREE, { fps, frames: gt }, {});
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9cc9ef); scene.add(new THREE.HemisphereLight(0xffffff, 0x507040, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 8, 6); scene.add(sun);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0x4f9a45 })); g.rotation.x = -Math.PI / 2; scene.add(g);
    const holder = new THREE.Group(); holder.add(body); holder.rotation.y = Math.PI / 2; scene.add(holder);   // facing +x: he moves across the picture, left to right
    const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540; const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); R.outputColorSpace = THREE.SRGBColorSpace;
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100); cam.position.set(0, 1.1, 5.5); cam.lookAt(0, 0.95, 0);
    const shots = [];
    for (let i = 0; i < n; i++) { RB.solve(prep.frames[i], { hipY: prep.hipY[i], legRef: prep.legRef }); holder.updateMatrixWorld(true); R.render(scene, cam); shots.push(cv.toDataURL('image/jpeg', 0.9)); }
    return { fps, n, shots, gt: gt.map(f => Array.from(f)) };
  }, CLIP);
  const sdir = path.join(OUT, 'synthetic-frames'); fs.mkdirSync(sdir, { recursive: true });
  synth.shots.forEach((d, i) => fs.writeFileSync(path.join(sdir, 'f' + String(i).padStart(4, '0') + '.jpg'), Buffer.from(d.split(',')[1], 'base64')));
  const synthVideo = path.join(OUT, 'synthetic-' + CLIP + '.webm');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(synth.fps), '-i', path.join(sdir, 'f%04d.jpg'), '-c:v', 'libvpx-vp9', '-b:v', '3M', '-pix_fmt', 'yuv420p', synthVideo]);
  console.log('test video', synthVideo, synth.n, 'frames');

  /* ---- 2. every video through the studio, like a phone user ---- */
  const videos = [{ name: 'synthetic-' + CLIP, file: synthVideo, kind: 'field-throw', arm: 'right', gt: synth.gt }, { name: 'synthetic-' + CLIP + '-best', file: synthVideo, kind: 'field-throw', arm: 'right', gt: synth.gt, model: 'heavy', nosave: true }];
  for (const v of String(process.env.MS_VIDEOS || '').split(',').filter(Boolean)) { const [name, file, kind, arm] = v.split('|'); if (fs.existsSync(file)) videos.push({ name, file, kind: kind || 'bowl-fast', arm }); }
  for (const v of videos) {
    const r = { name: v.name, kind: v.kind };
    try {
      await page.goto(BASE + `/motion-studio?test=1&auto=1&sport=cricket&kind=${v.kind}${v.arm ? '&arm=' + v.arm : ''}${v.model ? '&model=' + v.model : ''}`);
      await page.setInputFiles('#file', v.file);
      const t0 = Date.now();
      await page.waitForFunction(() => window.__MS && (__MS.state === 'done' || __MS.state === 'failed'), null, { timeout: 15 * 60000 });
      Object.assign(r, await page.evaluate(() => ({ state: __MS.state, found: __MS.found, n: __MS.n, analysis: __MS.analysis, delegate: __MS.delegate, model: __MS.model, error: __MS.error, msg: document.getElementById('msg').textContent })), { seconds: Math.round((Date.now() - t0) / 1000) });
      await page.screenshot({ path: path.join(OUT, v.name + '-page.png'), fullPage: true });
      if (r.state === 'done') {
        if (v.gt) Object.assign(r, await page.evaluate(async gt => { const THREE = await import('/vendor/three.module.js'), SM = await import('/vendor/shmotion.js');
          const A = SM.prepare(THREE, { fps: 30, frames: gt }, {}).frames, cmp = (tk, o = {}) => { const B = SM.prepare(THREE, tk, o).frames, n = Math.min(A.length, B.length); return SM.compareTakes(A.slice(0, n), B.slice(0, n)); };
          return { compare: cmp(__MS.take()), compareRaw: cmp(__MS.take(true)), compareMirrored: cmp(__MS.take(), { mirror: true }) }; }, v.gt));
        const n = r.n;
        for (const [lab, u] of [['start', 0.15], ['middle', 0.5], ['key', null], ['late', 0.85]]) {
          const i = u == null ? (r.analysis.key || 0) : Math.floor(n * u);
          for (const camv of ['side', 'front']) { await page.evaluate(m => __MS.cam(m), camv); await page.waitForTimeout(150); await page.evaluate(i => __MS.render(i), i); await page.waitForTimeout(250);
            await page.locator('#view').screenshot({ path: path.join(OUT, `${v.name}-${lab}-3d-${camv}.png`) }); }
          await page.locator('#frameCv').screenshot({ path: path.join(OUT, `${v.name}-${lab}-video.png`) });
        }
        if (v.gt && !v.nosave) {   // save through the admin API from the page (the Save button)
          await page.fill('#name', 'CI test action'); await page.fill('#player', '');
          await page.click('#save'); await page.waitForFunction(() => /Saved|Not saved|Log in/.test(document.getElementById('saveMsg').textContent), null, { timeout: 30000 });
          r.save = await page.evaluate(() => ({ msg: document.getElementById('saveMsg').textContent, id: __MS.saved || null, payload: __MS.payload }));
          v.payload = r.save.payload; delete r.save.payload;
          await page.waitForTimeout(800); await page.locator('#s4').screenshot({ path: path.join(OUT, 'library.png') });
        }
      }
    } catch (e) { r.error = String(e.message || e).slice(0, 300); try { await page.screenshot({ path: path.join(OUT, v.name + '-error.png'), fullPage: true }); } catch {} }
    report.videos.push(r); console.log(JSON.stringify({ ...r, analysis: r.analysis && { key: r.analysis.key, elbowExt: r.analysis.elbowExt } })); save();
  }

  /* ---- 3. the 3D match bowler plays a saved action ---- */
  const base = videos[0].payload;
  if (base && TOK) {
    const g = { saved: [] };
    for (const kind of ['bowl-fast', 'bowl-fastmed', 'bowl-medium', 'bowl-off', 'bowl-leg']) {   // one per bowler type, so whichever type this bowler is has an action
      const res = await page.evaluate(async ([b, kind, tok]) => { const r = await fetch('/api/motions', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ ...b, kind, name: 'CI ' + kind }) }); return r.json(); }, [base, kind, TOK]);
      g.saved.push(res.ok ? res.id : res.error);
    }
    const gp = await ctx.newPage({}); await gp.setViewportSize({ width: 915, height: 412 });
    gp.on('pageerror', e => report.errors.push('game: ' + e.message));
    await gp.goto(BASE + '/shb/game.html?umotest=1');
    await gp.waitForFunction(() => window.__shUMO && __shUMO.UMO.done, null, { timeout: 180000 });
    g.loaded = await gp.evaluate(() => ({ bowl: Object.fromEntries(Object.entries(__shUMO.UMO.bowl).map(([k, v]) => [k, v.length])), cel: __shUMO.UMO.cel.length, kind: __shUMO.bp().kind }));
    await gp.waitForTimeout(3000);
    await gp.evaluate(() => document.getElementById('bowl').click());
    const modes = new Set(); let shot = 0;
    for (let k = 0; k < 160; k++) { await gp.waitForTimeout(100); const m = await gp.evaluate(() => ({ mode: __shUMO.mode(), t: __shUMO.t(), p: __shUMO.plan() && { TA: __shUMO.plan().TA, TR: __shUMO.plan().TR } }));
      modes.add(m.mode); if (m.p && m.t > m.p.TA && shot < 6 && /moc:U_/.test(m.mode || '')) { await gp.screenshot({ path: path.join(OUT, `game-delivery-${shot++}.png`) }); }
      if (m.p && m.t > m.p.TR + 1.2) break; }
    g.modes = [...modes]; g.ownActionPlayed = g.modes.some(m => /moc:U_/.test(m || '')); report.game = g; console.log('game', JSON.stringify(g));
    await gp.screenshot({ path: path.join(OUT, 'game-after.png') });
  }
  save(); await browser.close();
  const syn = report.videos[0];
  const ok = syn && syn.state === 'done' && syn.compare && (!report.game || report.game.ownActionPlayed) && !report.errors.length;
  console.log(ok ? 'PASS motion studio' : 'CHECK motion studio', JSON.stringify({ compare: syn && syn.compare, errors: report.errors }));
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FAIL', e); report.errors.push(String(e.message || e)); save(); process.exit(1); });
