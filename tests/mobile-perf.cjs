// Phone performance probe: opens the app the way a phone does (phone screen, touch, 4x slower CPU, 4G network)
// and measures what makes it heavy: load time, main-thread work, long freezes, memory, page size, timers and network calls.
// Usage: node tests/mobile-perf.cjs <url> <label> [iphone|android]
// Prints one JSON line starting with PERF so CI logs can be compared run against run.
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');

const url = process.argv[2] || 'http://localhost:8099/';
const label = process.argv[3] || 'run';
const kind = process.argv[4] || 'iphone';
const PHONES = {
  iphone: { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' },
  android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 ScoringHeroesApp/1.0' },
};
const IDLE_S = +(process.env.PERF_IDLE_S || 30);

const gpuRssMB = () => {
  try {
    const out = execSync("ps -eo rss=,args= | grep -- '--type=gpu-process' | grep -v grep || true", { encoding: 'utf8' });
    return Math.round(out.split('\n').filter(Boolean).reduce((s, l) => s + (+l.trim().split(/\s+/)[0] || 0), 0) / 1024);
  } catch { return null; }
};
const chromeCpuS = () => {   // CPU seconds used so far by every page and GPU process (cross-site frames included)
  try {
    const out = execSync("ps -eo times=,args= | grep -E -- '--type=(renderer|gpu-process)' | grep -v grep || true", { encoding: 'utf8' });
    return out.split('\n').filter(Boolean).reduce((s, l) => s + (+l.trim().split(/\s+/)[0] || 0), 0);
  } catch { return null; }
};
const rendererRssMB = () => {
  try {
    const out = execSync("ps -eo rss=,args= | grep -- '--type=renderer' | grep -v grep || true", { encoding: 'utf8' });
    return Math.round(out.split('\n').filter(Boolean).reduce((s, l) => s + (+l.trim().split(/\s+/)[0] || 0), 0) / 1024);
  } catch { return null; }
};

(async () => {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ ...PHONES[kind], locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  await ctx.addInitScript(() => {
    window.__lt = []; window.__ivs = 0; window.__raf = 0;
    try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); } catch (e) { }
    const si = window.setInterval; window.setInterval = function () { window.__ivs++; return si.apply(this, arguments) };
    const raf = window.requestAnimationFrame; window.requestAnimationFrame = function (f) { window.__raf++; return raf.call(this, f) };
  });
  // The page asks the live server (production) for matches. That server only answers its own sites, so pass its answers through here:
  // both the old and the new app then show the same real live data, as on a phone.
  let apiOk = 0, apiFail = 0;
  await ctx.route(/^https:\/\/scoring-heroes-api\.onrender\.com\//, async route => {
    const rq = route.request();
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS' } });
    // pages and code of the app itself (3D broadcast, its scripts) come from the server under test, live data from production
    const u = new URL(rq.url()), local = /^\/(virtual-live|shb\/|vendor\/|app-js\/|avatar-view|external-watch-link)/.test(u.pathname) ? new URL(u.pathname + u.search, url).href : undefined;
    try { const r = await route.fetch({ timeout: 30000, url: local }); apiOk++; return route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); }
    catch (e) { apiFail++; return route.abort(); }
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e.message).slice(0, 140)));
  let reqs = 0, bytes = 0, win = null; page.on('request', rq => { reqs++; if (win) { let k; try { const u = new URL(rq.url()); k = (/onrender|localhost/.test(u.host) ? '' : u.host) + u.pathname.replace(/\/(yk|w)?[a-z0-9]{8,}(?=\/|$)/gi, '/:id').slice(0, 48); } catch (e) { k = '?'; } win[k] = (win[k] || 0) + 1; } });
  page.on('response', async r => { try { const h = await r.allHeaders(); bytes += +(h['content-length'] || 0); } catch (e) { } });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 });
  const metrics = async () => { const { metrics } = await cdp.send('Performance.getMetrics'); const o = {}; for (const m of metrics) o[m.name] = m.value; return o; };
  const gc = async () => { try { await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.collectGarbage'); } catch (e) { } };

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: 180000 });
  const loadMs = Date.now() - t0;
  let shownMs = null;
  try { await page.waitForFunction(() => { const a = document.getElementById('app'); return a && a.innerText.trim().length > 40; }, null, { timeout: 60000, polling: 100 }); shownMs = Date.now() - t0; } catch (e) { }
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] || {}; return { dcl: Math.round(n.domContentLoadedEventEnd || 0), html: Math.round(n.responseEnd || 0), htmlKB: Math.round((n.encodedBodySize || 0) / 1024), htmlRawKB: Math.round((n.decodedBodySize || 0) / 1024) }; });
  await page.waitForTimeout(10000);   // let the first data arrive and the home page settle
  const m1 = await metrics();
  const lt1 = await page.evaluate(() => window.__lt.slice());
  const r1 = reqs, raf1 = await page.evaluate(() => window.__raf); win = {};
  await page.waitForTimeout(IDLE_S * 1000);   // phone left open on Home: how busy is it while nobody touches it?
  const m2 = await metrics();
  const idleCalls = win; win = null;
  // compositor layers: each animated / blurred / fixed layer is a picture the phone keeps in graphics memory
  let layers = null; try { const got = new Promise(res => cdp.once('LayerTree.layerTreeDidChange', e => res(e.layers || []))); await cdp.send('LayerTree.enable'); const L = await Promise.race([got, new Promise(r => setTimeout(() => r(null), 5000))]); await cdp.send('LayerTree.disable'); if (L) { const d = PHONES[kind].deviceScaleFactor; layers = { count: L.filter(l => l.drawsContent).length, MB: Math.round(L.filter(l => l.drawsContent).reduce((a, l) => a + l.width * l.height * d * d * 4, 0) / 1048576) }; } } catch (e) { }
  const raf2 = await page.evaluate(() => window.__raf);
  await gc();
  const m3 = await metrics();
  const homeRss = rendererRssMB();
  const ui = await page.evaluate(() => ({ view: typeof UI !== 'undefined' && UI.view, stage: typeof UI !== 'undefined' && UI.stage, intervals: window.__ivs, iframes: document.querySelectorAll('iframe').length, styles: document.querySelectorAll('style').length, imgs: document.images.length, anims: (document.getAnimations ? document.getAnimations().length : -1) }));
  const busy = (m2.TaskDuration - m1.TaskDuration) / IDLE_S;
  const fs = require('node:fs'); fs.mkdirSync('runtime-evidence', { recursive: true });
  const shot = n => page.screenshot({ path: `runtime-evidence/perf-${label}-${kind}-${n}.png` }).catch(() => { });
  await shot('home');
  const homeCards = await page.evaluate(() => (typeof UI !== 'undefined' && UI.live && UI.live.matches || []).length);
  // Open the first live match (or the first match) the way a tap does, then stay on it: this is where the live player and 3D load.
  const mid = await page.evaluate(() => { const L = (typeof UI !== 'undefined' && UI.live && UI.live.matches) || []; const m = L.find(x => x.started && !x.ended) || L[0]; if (!m) return null; try { A.wOpen({ id: m.id }); } catch (e) { return 'err ' + e.message; } return m.id + (m.started && !m.ended ? ' (live)' : ''); });
  let match = null;
  if (mid) {
    const k1 = await metrics(); const t1 = Date.now(); const raf3 = await page.evaluate(() => window.__raf);
    await page.waitForTimeout(25000);
    const k2 = await metrics(); const raf4 = await page.evaluate(() => window.__raf); await shot('match');
    const rss = rendererRssMB();
    const mi = await page.evaluate(() => ({ view: UI.view, tab: UI.wm && UI.wm.tab, iframes: [...document.querySelectorAll('iframe')].map(f => (f.getAttribute('src') || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 40)), nodes: document.getElementsByTagName('*').length }));
    await gc(); const k3 = await metrics();
    match = { id: mid, ...mi, busyPct: +((k2.TaskDuration - k1.TaskDuration) / ((Date.now() - t1) / 1000) * 100).toFixed(1), rafPerSec: +((raf4 - raf3) / 25).toFixed(1), jsHeapMB: +(k3.JSHeapUsedSize / 1048576).toFixed(1), frames: k3.Frames, documents: k3.Documents, rendererRssMB: rss };
    // DIRECT LIVE: the 3D broadcast pinned on top of the live match (heaviest screen in the app)
    if (/live/.test(mid)) {
      const d1 = await metrics(); const t2 = Date.now();
      const g1 = gpuRssMB(), c1 = chromeCpuS();
      // the real tap: the DIRECT LIVE skin button on the match page
      const tap = await page.evaluate(() => { try { A.mskin({ v: 'cb' }); } catch (e) { return 'err ' + e.message; } if (UI.dlOn !== (UI.wm && UI.wm.m && UI.wm.m.id)) { try { UI.dlMode = 'app'; UI.dlOn = UI.wm.m.id; render(); } catch (e) { } return 'set'; } return 'tap'; });
      await page.waitForTimeout(4000);
      const diag = await page.evaluate(() => ({ dlOn: UI.dlOn, mode: UI.dlMode, view: UI.view, wmId: UI.wm && UI.wm.m && UI.wm.m.id, slot: !!document.getElementById('dlslot'), host: !!document.getElementById('dlhost'), src: ((document.querySelector('#dlhost iframe') || {}).src || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 60) }));
      await page.waitForTimeout(36000);
      const d2 = await metrics(); await shot('directlive');
      const fr = page.frames().map(f => f.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0]).filter(u => u && u !== '/' && u !== 'about:blank');
      let is3d = null; for (const f of page.frames()) { if (/virtual-live/.test(f.url())) { try { is3d = await f.evaluate(() => document.body.classList.contains('sh3d')); } catch (e) { } } }
      match.directLive = { tap, diag, busyPct: +((d2.TaskDuration - d1.TaskDuration) / ((Date.now() - t2) / 1000) * 100).toFixed(1), rendererRssMB: rendererRssMB(), gpuRssMB: gpuRssMB(), gpuRssBeforeMB: g1, cpuPctAllProcs: +((chromeCpuS() - c1) / ((Date.now() - t2) / 1000) * 100).toFixed(0), frames: fr, threeD: is3d, documents: d2.Documents, iframes: await page.evaluate(() => document.querySelectorAll('iframe').length) };
      await page.evaluate(() => { try { A.dlClose(); } catch (e) { } });
      await page.waitForTimeout(3000);
    }
    // the 3D broadcast page itself (what DIRECT LIVE draws in the app): its own tab at phone size, 40 s
    if (/live/.test(mid)) {
      const id = mid.split(' ')[0];
      const p3 = await ctx.newPage(); const errs3 = [];
      p3.on('pageerror', e => errs3.length < 6 && errs3.push(String(e.message).slice(0, 120)));
      p3.on('console', m => { if (m.type() === 'error' && errs3.length < 6 && !/Failed to load resource|net::|404|CORS/i.test(m.text())) errs3.push(m.text().slice(0, 120)); });
      const r1 = rendererRssMB(), g1 = gpuRssMB(), c1 = chromeCpuS(), t3 = Date.now();
      try { await p3.goto('https://scoring-heroes-api.onrender.com/virtual-live?id=' + encodeURIComponent(id) + '&lang=en', { waitUntil: 'domcontentloaded', timeout: 60000 }); } catch (e) { }
      await p3.waitForTimeout(40000);
      const c2 = chromeCpuS();
      let st = null; try { st = await p3.evaluate(() => ({ threeD: document.body.classList.contains('sh3d'), photo: document.body.classList.contains('photo'), canvases: document.querySelectorAll('canvas').length, frames: document.querySelectorAll('iframe').length })); } catch (e) { st = { err: String(e.message).slice(0, 80) }; }
      await p3.screenshot({ path: `runtime-evidence/perf-${label}-${kind}-broadcast.png` }).catch(() => { });
      // a match brings new batters and bowlers: give the 3D players 10 new names, one every 3 s, then see whether memory comes back down
      const gf = p3.frames().find(f => /shb\/game/.test(f.url()));
      let churn = null;
      if (gf) {
        const rA = rendererRssMB(), gA = gpuRssMB();
        for (let i = 0; i < 10; i++) { await p3.evaluate(i => { try { window.__sh3d.f.contentWindow.postMessage({ shb3d: 'look', who: i % 2 ? 'bowl' : 'bat', name: 'Probe Player ' + i, skin: null, hair: null, meta: null }, location.origin); } catch (e) { } }, i).catch(() => { }); await p3.waitForTimeout(3000); }
        const rB = rendererRssMB(), gB = gpuRssMB();
        await p3.waitForTimeout(25000);
        try { const cdp3 = await ctx.newCDPSession(p3); await cdp3.send('HeapProfiler.collectGarbage'); await p3.waitForTimeout(2000); } catch (e) { }
        churn = { addedAfterNewPlayersMB: (rB - rA) + (gB - gA), addedAfter25sMoreAndGcMB: (rendererRssMB() - rA) + (gpuRssMB() - gA) };
      }
      match.broadcast = { ...st, churn, errors: errs3, rendererRssMB: rendererRssMB(), rendererRssAddedMB: rendererRssMB() - r1, gpuRssMB: gpuRssMB(), gpuRssAddedMB: gpuRssMB() - g1, cpuPctAllProcs: +((c2 - c1) / ((Date.now() - t3) / 1000) * 100).toFixed(0) };
      await p3.close();
    }
    // back to Home: memory should come back down (no leak)
    await page.evaluate(() => { try { UI.view = 'home'; UI.wm = null; render(); } catch (e) { } });
    await page.waitForTimeout(8000); await gc(); const k4 = await metrics();
    match.backHomeJsHeapMB = +(k4.JSHeapUsedSize / 1048576).toFixed(1); match.backHomeRssMB = rendererRssMB(); match.backHomeDocuments = k4.Documents;
  }
  const out = {
    label, kind, url,
    htmlKB: nav.htmlKB, htmlRawKB: nav.htmlRawKB, htmlArrivedMs: nav.html, domReadyMs: nav.dcl, loadMs, shownMs,
    longTasksFirst10s: { count: lt1.length, totalMs: lt1.reduce((a, b) => a + b, 0), worstMs: Math.max(0, ...lt1) },
    mainThreadAtLoadMs: { script: Math.round(m1.ScriptDuration * 1000), style: Math.round(m1.RecalcStyleDuration * 1000), layout: Math.round(m1.LayoutDuration * 1000), total: Math.round(m1.TaskDuration * 1000) },
    idleBusyPct: +(busy * 100).toFixed(1),
    idleScriptMsPerSec: Math.round((m2.ScriptDuration - m1.ScriptDuration) / IDLE_S * 1000),
    idleStyleLayoutMsPerSec: Math.round(((m2.RecalcStyleDuration - m1.RecalcStyleDuration) + (m2.LayoutDuration - m1.LayoutDuration)) / IDLE_S * 1000),
    idleRafPerSec: +((raf2 - raf1) / IDLE_S).toFixed(1),
    idleRequestsPerMin: +(Object.values(idleCalls).reduce((a, b) => a + b, 0) / IDLE_S * 60).toFixed(1), idleCalls, layers,
    jsHeapMB: +(m3.JSHeapUsedSize / 1048576).toFixed(1), jsHeapPeakMB: +(m2.JSHeapTotalSize / 1048576).toFixed(1),
    domNodes: m3.Nodes, listeners: m3.JSEventListeners, documents: m3.Documents, frames: m3.Frames,
    rendererRssMB: homeRss, requests: reqs, apiOk, apiFail, homeMatches: homeCards, ...ui, match,
    errors: [...new Set(errors)].slice(0, 6),
  };
  console.log('PERF ' + JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
