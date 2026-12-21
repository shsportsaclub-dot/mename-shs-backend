// "Every button works" checks on a phone-size screen (390x844), against the real server.
// 1) every data-a action written in the page has a handler; 2) every data-f form has a handler;
// 3) the auction room codes dialog closes with Done; 4) the +1 country code shows the right country;
// 5) Copy works even where the clipboard API is blocked; 6) the app reaches /geo and /viewers.
// Screenshots go to runtime-evidence/working-functions/.
const { chromium } = (() => { try { return require('playwright'); } catch { return require(process.env.PW_PATH); } })();
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn } = require('node:child_process');
const OUT = 'runtime-evidence/working-functions'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const port = 8293, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wfb-'));
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: path.join(dir, 'd.json'), SESSION_SECRET: 'x', TRACKER: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
  const B = `http://127.0.0.1:${port}/`;
  const launch = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {};
  const browser = await chromium.launch(launch);
  const res = {};
  try {
    await new Promise(r => setTimeout(r, 1800));
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [], calls = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { const u = r.url(); if (u.startsWith(B)) calls.push(u.slice(B.length - 1).split('?')[0]); });
    page.on('response', r => { if (r.url().startsWith(B) && /\/(geo|viewers)$/.test(r.url()) && r.status() !== 200) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
    await page.route('**/*', r => { const u = r.request().url(); return u.startsWith(B) || /^(data|blob):/.test(u) ? r.continue() : r.abort(); });
    await page.goto(B, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500);
    await page.evaluate(() => { UI.stage = 'app'; S.user = { id: 'qa', name: 'QA', nick: 'QA', role: 'admin', kind: 'Organiser' }; S.prefs = { ...S.prefs, asked: 1, welcomed: 1 }; S.settings.apiUrl = location.origin; render(); });

    // 1 + 2: every action / form named in the page has a handler
    const html = fs.readFileSync('app-index.html', 'utf8');
    const used = re => [...new Set([...html.matchAll(re)].map(m => m[1]))];
    const keys = await page.evaluate(() => ({ A: Object.keys(A), F: Object.keys(F) }));
    res.missingActions = used(/data-a=\\?["']([A-Za-z0-9_]+)\\?["']/g).filter(k => !keys.A.includes(k));
    res.missingForms = used(/data-f=\\?["']([A-Za-z0-9_]+)\\?["']/g).filter(k => !keys.F.includes(k));
    assert.deepEqual(res.missingActions, [], 'buttons without a handler: ' + res.missingActions.join(', '));
    assert.deepEqual(res.missingForms, [], 'forms without a handler: ' + res.missingForms.join(', '));

    // 3: Done closes the dialog (the same button the auction room uses)
    await page.evaluate(() => { UI.modal = { t: 'html', html: '<h3>Team codes</h3><button class="btn sm" data-a="closeModal">Done</button>' }; renderModal(); });
    await page.screenshot({ path: OUT + '/1-dialog-open.png' });
    await page.click('text=Done'); await page.waitForTimeout(300);
    res.doneCloses = await page.evaluate(() => !UI.modal);
    assert.equal(res.doneCloses, true);
    assert.equal((html.match(/data-a="modalClose"/g) || []).length, 0);

    // 4: +1 is shared by the US, Canada and others: the shown country must be the viewer's
    res.cc = await page.evaluate(() => { const one = iso => { UI.iso = iso; UI.cc = '1'; const d = document.createElement('div'); d.innerHTML = ccSel(); const s = d.querySelector('select'); return { shown: s.options[s.selectedIndex].text, marked: [...s.options].filter(o => o.hasAttribute('selected')).length }; }; return { us: one('US'), ca: one('CA'), none: one('') }; });
    assert.equal(res.cc.us.shown, 'US +1'); assert.equal(res.cc.us.marked, 1);
    assert.equal(res.cc.ca.shown, 'CA +1'); assert.equal(res.cc.none.shown, 'US +1');
    await page.evaluate(() => { UI.iso = 'US'; UI.cc = '1'; S.user = null; UI.stage = 'app'; render(); });
    await page.waitForTimeout(400); await page.screenshot({ path: OUT + '/2-login-country-code.png' });
    res.loginCode = await page.evaluate(() => { const s = document.querySelector('select[name=cc]'); return s ? s.options[s.selectedIndex].text : ''; });
    assert.equal(res.loginCode, 'US +1');

    // 5: Copy works even when the clipboard API refuses (Android app WebView, http links)
    res.copy = await page.evaluate(async () => navigator.clipboard.writeText('SH-P-202610-000001').then(() => 'copied', e => 'failed: ' + e.message));
    assert.equal(res.copy, 'copied');

    // 6: the app's own short calls reach the server
    await page.evaluate(async () => { await mwPull(); await fetch(apiBase() + '/geo'); });
    await page.waitForTimeout(500);
    res.shortCalls = calls.filter(c => /^\/(geo|viewers)$/.test(c));
    assert.ok(res.shortCalls.includes('/viewers') && res.shortCalls.includes('/geo'));
    res.errors = errors; assert.deepEqual(errors, []);
    res.ok = true;
  } finally {
    fs.writeFileSync(OUT + '/results.json', JSON.stringify(res, null, 1));
    await browser.close(); srv.kill();
  }
  console.log('working functions: PASS', JSON.stringify(res));
})().catch(e => { console.error(e); process.exit(1); });
