// Records real 3D match clips from the app's own 3D View (public/shb/game.html) for the reels:
// the licensed human players (Rocketbox bodies, CC0 / CMU mocap motion), real run-ups, bowling
// actions and shots, rendered frame by frame in headless Chromium (software WebGL).
//
//   node reels/capture3d.cjs scenes.json out/_3d
//
// scenes.json: [{id, scene:{bowler, delivery, shot, lofted, mood, bat:{name,col}, bowl:{name,col},
//                seed, takes:[{cam, speed, after}]}}]
// cam: auto (the app's broadcast director) | bowl | batter_front | bowler_front | side | wide
// Writes <out>/<id>/<take>/0000.jpg ... and <out>/<id>/meta.json.
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { createReadStream, statSync, writeFileSync, mkdirSync, readFileSync } = require('node:fs');
const { once } = require('node:events');
const path = require('node:path');

const root = path.resolve(__dirname, '../public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.css': 'text/css' };
const FPS = 30;

(async () => {
  const [specFile, outDir] = process.argv.slice(2);
  const scenes = JSON.parse(readFileSync(specFile, 'utf8'));
  if (!scenes.length) return;
  const server = createServer((req, res) => {
    const file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    try {
      if (!file.startsWith(root + path.sep) || !statSync(file).isFile()) throw Error();
      res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      createReadStream(file).pipe(res);
    } catch { res.writeHead(404).end(); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ ...(process.env.SH_CHROMIUM ? { executablePath: process.env.SH_CHROMIUM } : {}),
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'] });
  try {
    for (const { id, scene } of scenes) {
      const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: Number(process.env.SH_3D_SCALE || 1.5) });
      page.on('pageerror', e => console.log('[page error]', e.message));
      // the same random numbers on every load, so every take replays the very same delivery
      await page.addInitScript((seed0) => { let seed = seed0; Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296); }, (scene.seed || 7) * 7919);
      await page.route('**/*', route => {
        const u = route.request().url();
        if (u.startsWith(origin + '/api/')) return route.fulfill({ json: {} });
        if (u.startsWith(origin + '/') || u.startsWith('https://unpkg.com/')) return route.continue();
        return route.abort();
      });
      const setup = async () => {
      const sky = scene.mood === 'day' ? 'day' : 'night';
        await page.goto(origin + `/shb/game.html?mode=embed&ground=70&motion=natural&look=natural&sky=${sky}`, { waitUntil: 'commit', timeout: 120000 });
        await page.waitForFunction(() => window.CRK, null, { timeout: 120000 });
        const ok = await page.evaluate(async (s) => {
          const c = window.CRK;
          c.manual = true; c.setVoice(false); c.wicketShow(false);
          try { c.setMood(s.mood || 'night'); } catch (e) {}
          Object.assign(c.teams.A, { name: s.bat?.name || 'Batting XI', col: s.bat?.col || '#1f4fd1' });
          Object.assign(c.teams.B, { name: s.bowl?.name || 'Bowling XI', col: s.bowl?.col || '#16337a' });
          c.applyTeams();
          await c.realPlayers({ base: '/vendor/' });
          const style = s.bowler || 'Right-arm fast';
          c.setLook('bowl', null, null, s.bowler_name || 'SH Bowler', { style });
          c.setBowlType(/offbreak|legbreak|orthodox|spin|googly/i.test(style));
          for (let i = 0; i < 60; i++) c.tick(1 / 60);
          return !!(c.bowler.rig.kitted && c.batterRig().kitted);
        }, scene);
        if (!ok) throw Error(id + ': the human players did not load');
      };
      await setup();
      const meta = { id, fps: FPS, takes: [] };
      // dry run: same seed, nothing recorded, to learn when bat meets ball (game seconds after the bowl)
      let hitT = await page.evaluate((s) => {
        const c = window.CRK;
        let seed = s.seed || 7;
        Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
        c.setDelivery(s.delivery || 'full'); c.setShot(s.shot || 'straight'); c.setLofted(!!s.lofted);
        if (s.runs != null) c.target(s.runs);
        c.bowl();
        let t = 0, hit = null;
        for (; t < 20; t += 1 / 120) { c.tick(1 / 120); if (t > 1 && c.ball.hit) { hit = t; break; } }
        for (let i = 0; i < 2400 && c.sim.phase !== 'idle'; i++) c.tick(1 / 60);
        for (let i = 0; i < 120; i++) c.tick(1 / 60);
        return hit;
      }, scene);
      console.log(`[3d] ${id}: bat meets ball ${hitT == null ? 'never' : hitT.toFixed(2) + ' s'} after the bowl`);
      const takes = scene.takes || [{ cam: 'auto', speed: 1 }];
      for (let ti = 0; ti < takes.length; ti++) {
        const take = takes[ti], dir = path.join(outDir, id, String(ti));
        mkdirSync(dir, { recursive: true });
        await setup();
        await page.evaluate(([s, tk]) => {
          const c = window.CRK;
          let seed = s.seed || 7;
          Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
          window.DCAM = null;
          const cm = tk.cam || 'auto';
          c.camModeSet(['auto', 'bowl', 'side', 'top', 'boundary', 'pov'].includes(cm) ? cm : 'auto');
          window.__shCam = cm;
          c.setDelivery(s.delivery || 'full'); c.setShot(s.shot || 'straight'); c.setLofted(!!s.lofted);
          if (s.runs != null) c.target(s.runs);
          c.bowl();
        }, [scene, take]);
        // later takes can skip the run-up and start a little before the shot
        let gameT = 0;
        if (take.lead != null && hitT != null) {
          const skip = Math.max(0, hitT - take.lead);
          await page.evaluate((skip) => { for (let t = 0; t < skip; t += 1 / 120) window.CRK.tick(1 / 120); }, skip);
          gameT = skip;
        }
        const sub = Math.max(1, Math.round(4 * (take.speed || 1)));
        let n = 0, hit = null, idle = 0;
        const maxFrames = Math.round((take.max || 14) * FPS);
        while (n < maxFrames) {
          const r = await page.evaluate((sub) => {
            const c = window.CRK, cm = window.__shCam;
            for (let i = 0; i < sub; i++) c.tick(1 / 120);
            const wp = o => { const v = o.getWorldPosition(c.bowler.rig.root.position.clone()); return [v.x, v.y, v.z]; };
            const bat = wp(c.batterRig().b.hips), bow = wp(c.bowler.rig.b.hips), ball = c.ball.p.toArray();
            if (cm === 'batter_front') window.DCAM = [[bat[0] + 1.7, 1.45, bat[2] - 5.2], [bat[0], 1.05, bat[2]], 30];
            else if (cm === 'bowler_front') window.DCAM = [[bow[0] + 2.2, 1.5, bow[2] + 6.0], [bow[0], 1.05, bow[2]], 32];
            else if (cm === 'wide') window.DCAM = [[bat[0] + 6.5, 2.4, bat[2] - 9], [bat[0] - .5, 1.0, bat[2] - 6], 40];
            else if (cm === 'bowler_back') window.DCAM = [[bow[0] + 0.9, 2.4, Math.max(bow[2] + 5.5, bat[2] + 16)], [bat[0], 1.0, bat[2] + 2], 34];
            else if (cm === 'sky_follow') {
              // behind the batter, the camera follows the ball up into the sky
              const g = window.__tg || (window.__tg = [ball[0], Math.max(1, ball[1]), ball[2]]);
              for (let k = 0; k < 3; k++) g[k] += ([ball[0], Math.max(1.2, ball[1]), ball[2]][k] - g[k]) * 0.3;
              window.DCAM = [[bat[0] + 1.4, 1.2, bat[2] - 6.5], g.slice(), 46];
            }
            else window.DCAM = null;
            const shot = window.__shbShot('image/jpeg', 0.9);
            return { shot, hit: !!c.ball.hit, phase: c.sim.phase };
          }, sub);
          writeFileSync(path.join(dir, String(n).padStart(4, '0') + '.jpg'), Buffer.from(r.shot.split(',')[1], 'base64'));
          gameT += sub / 120;
          if (r.hit && hit == null && gameT > 1) hit = n;
          if (r.phase === 'idle' && n > FPS) idle++;
          n++;
          if (idle > FPS * (take.after ?? 0.6)) break;
          if (take.until != null && hitT != null && gameT >= hitT + take.until) break;
        }
        meta.takes.push({ cam: take.cam, speed: take.speed || 1, frames: n, hit, hitT });
        console.log(`[3d] ${id} take ${ti} (${take.cam}): ${n} frames, ball hit at ${hit}`);
      }
      writeFileSync(path.join(outDir, id, 'meta.json'), JSON.stringify(meta, null, 1));
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
