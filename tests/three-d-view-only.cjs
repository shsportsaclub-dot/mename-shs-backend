const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

const APP = process.env.SH_APP_TEST_URL || String(pathToFileURL(resolve(__dirname, '../app-index.html')));
const media = '#dlhost iframe, .sh-vlive iframe, .swin iframe, .swin video, #v3droot';
const match = (id) => ({
  id, name: 'QA India vs QA Sri Lanka', type: 't20', started: true, ended: false,
  teams: [{ name: 'QA India', short: 'QIN' }, { name: 'QA Sri Lanka', short: 'QSL' }],
  score: [{ inning: 'QA India Inning 1', r: 78, w: 2, o: 9.2 }]
});

(async () => {
  const browser = await chromium.launch(process.env.SH_CHROMIUM ? { executablePath: process.env.SH_CHROMIUM } : {});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [], requests = [], watchQueries = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route('**/*', async route => {
        const u = new URL(route.request().url());
        const send = (contentType, body) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType, body });
        if (u.pathname === '/api/yt/watch') {
          requests.push(u.pathname);
          watchQueries.push(u);
          return send('application/json', JSON.stringify({ video: u.searchParams.get('id') === 'qa-stream' ? 'aaaaaaaaaaa' : null }));
        }
        if (u.pathname === '/virtual-live' || u.pathname.startsWith('/embed/')) {
          requests.push(u.pathname);
          return send('text/html', '<p>Stub of the selected 3D player source</p>');
        }
        if (route.request().isNavigationRequest() || u.pathname.startsWith('/app-js/') || u.pathname === '/external-watch-link.js') return route.continue();
        return send('application/json', '{"ok":true}');
      });
      await page.goto(APP);
      async function openFixture(id, saved = false) {
        await page.evaluate(({ m, saved }) => {
          window.pullLive = async () => {};
          S.user = { name: 'Viewer QA', role: 'viewer', kind: 'Fan' };
          S.prefs = { ...S.prefs, asked: 1, welcomed: 1, lang: 'en' };
          S.settings.apiUrl = 'https://fixture.invalid';
          UI.stage = 'app';
          UI.view = 'wmatch';
          UI.wm = { m, mi: {}, tab: 'live', bb: { bbb: [] }, sc: { scorecard: [] } };
          UI.streams = S.streams = saved ? { ['w' + m.id]: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' } : {};
          render();
        }, { m: match(id), saved });
      }
      const direct = page.getByRole('button', { name: /DIRECT LIVE/i }).first();
      const view3d = page.getByRole('button', { name: /3D VIEW/i }).first();
      await openFixture('qa-stream', true);
      await direct.waitFor();
      assert.equal(await page.locator(media).count(), 0, 'The match score view must never auto-load the saved stream');
      await direct.click();
      assert.equal(await page.locator(media).count(), 0, 'Direct Live must be empty of video');
      assert.match(await page.locator('main').innerText(), /78/);
      assert.deepEqual(requests, [], 'Direct Live must not fetch a stream or the 3D renderer');
      assert.equal(await page.getByRole('button', { name: /\b2D\b/i }).count(), 0, 'No 2D mode');
      await view3d.click();
      await page.waitForSelector('#dlhost iframe[src*="/embed/aaaaaaaaaaa"]');
      assert.equal(await page.locator('#dlhost iframe').count(), 1);
      assert.equal(watchQueries[0].searchParams.get('only3d'), '1', 'Only use a confirmed 3D stream');
      assert.equal(await view3d.getAttribute('aria-pressed'), 'true');
      requests.length = 0;
      await direct.click();
      await page.locator('#dlhost').waitFor({ state: 'detached' });
      assert.deepEqual(requests, []);
      assert.equal(await view3d.getAttribute('aria-pressed'), 'false');
      await view3d.click();
      await page.waitForSelector('#dlhost iframe[src*="/embed/aaaaaaaaaaa"]');
      await page.locator('.bnav.mc [data-v="sc"]').click();
      await page.locator('#dlhost').waitFor({ state: 'detached' });
      await page.locator('.bnav.mc [data-v="live"]').click();
      assert.equal(await page.locator(media).count(), 0, 'Scores do not reopen the 3D view');
      await openFixture('qa-no-stream');
      await view3d.click();
      await page.waitForSelector('#dlhost iframe[src*="/virtual-live"]');
      const src = new URL(await page.locator('#dlhost iframe').getAttribute('src'));
      assert.equal(src.searchParams.get('id'), 'qa-no-stream', 'Fallback draws this match');
      assert.equal(src.searchParams.get('only3d'), '1', 'Do not substitute 2D graphics');
      await view3d.click();
      await page.locator('#dlhost').waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
      console.log(`${width}px: Direct Live has scores/no video; 3D View only; correct source and clean exit`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
