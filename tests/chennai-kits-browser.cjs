const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createServer } = require('node:net');
const { spawn } = require('node:child_process');
const { tmpdir } = require('node:os');
const { mkdtemp, rm } = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

const fixture = 'ykm480b57c493';
const ren = 'Melbourne Renegades';
const sco = 'Perth Scorchers';
const repository = path.resolve(__dirname, '..');
(async () => {
  let batting = ren;
  let format = 't20';
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const temp = await mkdtemp(path.join(tmpdir(), 'sh-chennai-qa-'));
  const origin = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, [path.join(repository, 'server.js')], {
    cwd: temp, env: { PATH: process.env.PATH, HOME: temp, PORT: String(port), TRACKER: '0', DATA_FILE: path.join(temp, 'db.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const exited = once(server, 'exit');
  const fixtureApi = url => {
    const id = url.searchParams.get('id');
    if (url.pathname === '/api/live') return { matches: [fixture, 'another-bbl-match'].map(id => ({
      id, name: ren + ' vs ' + sco, type: format, venue: 'MA Chidambaram Stadium, Chennai', started: true,
      ended: false, teams: [{ name: ren, short: 'MLR' }, { name: sco, short: 'PRS' }],
    })) };
    if (url.searchParams.get('ep') === 'match_scorecard') return { ok: true, data: {
      scorecard: [{ inning: batting + ' Inning 1', totals: { r: 12, w: 0, o: 2, rr: 6 }, batting: [], bowling: [] }],
    }};
    if (url.searchParams.get('ep') === 'match_info') return { ok: true, data: { id, teamInfo: [] }};
    return {};
  };
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 35; i++) {
      ready = await fetch(origin + '/health').then(v => v.ok, () => false);
      if (ready) break;
      await new Promise(r => setTimeout(r, 150));
    }
    assert.ok(ready, 'Scoring Heroes HTTP server is running');
    const mod = await fetch(origin + '/vendor/shfixturekits.js');
    assert.equal(mod.status, 200, 'the actual server serves the new module');
    assert.match(mod.headers.get('content-type'), /javascript/);
    browser = await chromium.launch({ ...(process.env.SH_CHROMIUM ? { executablePath: process.env.SH_CHROMIUM } : {}),
      args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'] });
    const page = await browser.newPage({ viewport: { width: 850, height: 510 } });
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    page.on('console', m => { if (/THREE.*(?:Shader Error|VALIDATE_STATUS)/i.test(m.text())) errors.push(m.text()); });
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/api/')) return route.fulfill({ json: fixtureApi(new URL(url)) });
      if (url.startsWith(origin + '/')) return route.continue();
      const prefix = 'https://unpkg.com/three@0.169.0/';
      if (!url.startsWith(prefix)) return route.abort();
      if (!process.env.SH_THREE_DIST) return route.continue();
      return route.fulfill({ path: path.join(process.env.SH_THREE_DIST, url.slice(prefix.length)), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
    });
    const load = async id => {
      await page.goto(origin + '/virtual-live?id=' + id + '&snd=0&ai=0');
      const handle = await page.locator('iframe#sh3d').elementHandle({ timeout: 20000 });
      const frame = await handle.contentFrame();
      await frame.waitForFunction(() => {
        const c = window.CRK;
        if (!c || !c.batterRig() || !c.batterRig().kitted || !c.bowler.rig.kitted) return false;
        c.manual = true;
        return true;
      }, null, { timeout: 45000 });
      return frame;
    };
    const materialState = async frame => frame.evaluate(() => {
      const c = window.CRK;
      const get = (rig, name) => {
        let value = null;
        rig.root.traverse(m => {
          if (m.material?.name === name) value = { id: m.material.userData.shFixtureKit || null, color: '#' + m.material.color.getHexString() };
        });
        return value;
      };
      return {
        bat: get(c.batterRig(), 'Football shirt'),
        bowl: get(c.bowler.rig, 'Football shirt'),
        batCollar: get(c.batterRig(), 'Football shirt collar and cuffs'),
        bowlCollar: get(c.bowler.rig, 'Football shirt collar and cuffs'),
      };
    });
    const snap = async (frame, name) => {
      const png = await frame.evaluate(() => {
        for (let i = 0; i < 8; i++) window.CRK.tick(1/60);
        return window.__shbShot('image/png');
      });
      assert.ok(png.startsWith('data:image/png;base64,') && png.length > 10000, '3D canvas renders a frame');
      if (process.env.SH_KIT_SHOTS) await require('node:fs/promises').writeFile(path.join(process.env.SH_KIT_SHOTS, name + '.png'), Buffer.from(png.split(',')[1], 'base64'));
      return png;
    };
    let frame = await load(fixture);
    let mat = await materialState(frame);
    assert.equal(mat.bat?.id, 'chennai-renegades', 'real batting rig wears the red-stripe Chennai variant');
    assert.equal(mat.bowl?.id, 'chennai-scorchers', 'real bowling rig wears the orange Chennai variant');
    assert.equal(mat.batCollar?.color, '#202020');
    assert.equal(mat.bowlCollar?.color, '#e46c24');
    const firstFrame = await snap(frame, 'chennai-first');
    batting = sco;
    await frame.waitForFunction(() => window.CRK.teams.A.name === 'Perth Scorchers', null, { timeout: 25000 });
    mat = await materialState(frame);
    assert.equal(mat.bat.id, 'chennai-scorchers');
    assert.equal(mat.bowl.id, 'chennai-renegades');
    assert.notEqual(await snap(frame, 'chennai-second'), firstFrame);
    batting = ren;
    frame = await load('another-bbl-match');
    mat = await materialState(frame);
    assert.equal(mat.bat.id, null, 'same clubs in another fixture keep their regular kit');
    assert.equal(mat.bowl.id, null);
    format = 'test';
    frame = await load(fixture);
    mat = await materialState(frame);
    assert.equal(mat.bat.id, 'test-whites', 'both sides wear whites instead of the one-off T20 jersey');
    assert.equal(mat.bowl.id, 'test-whites');
    assert.equal(mat.bat.color, '#f8f7f0');
    assert.equal(mat.bowl.color, '#f8f7f0');
    assert.equal(mat.batCollar.color, '#eeece4');
    assert.equal(mat.bowlCollar.color, '#eeece4');
    await snap(frame, 'test-whites');
    assert.deepEqual(errors, []);
    console.log('Chennai 3D jerseys verified: both innings, normal fixture, format guard; no browser or shader errors.');
  } finally { if (browser) await browser.close(); server.kill(); await exited; await rm(temp, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
