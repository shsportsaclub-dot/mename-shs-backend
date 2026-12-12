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

const rendererRssMB = () => {
  try {
    const out = execSync("ps -eo rss=,args= | grep -- '--type=renderer' | grep -v grep || true", { encoding: 'utf8' });
    return Math.round(out.split('\n').filter(Boolean).reduce((s, l) => s + (+l.trim().split(/\s+/)[0] || 0), 0) / 1024);
  } catch { return null; }
};

(async () => {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const ctx = await browser.newContext({ ...PHONES[kind], locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  await ctx.addInitScript(() => {
    window.__lt = []; window.__ivs = 0; window.__raf = 0;
    try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); } catch (e) { }
    const si = window.setInterval; window.setInterval = function () { window.__ivs++; return si.apply(this, arguments) };
    const raf = window.requestAnimationFrame; window.requestAnimationFrame = function (f) { window.__raf++; return raf.call(this, f) };
  });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e.message).slice(0, 140)));
  let reqs = 0, bytes = 0; page.on('request', () => reqs++);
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
  const r1 = reqs, raf1 = await page.evaluate(() => window.__raf);
  await page.waitForTimeout(IDLE_S * 1000);   // phone left open on Home: how busy is it while nobody touches it?
  const m2 = await metrics();
  const raf2 = await page.evaluate(() => window.__raf);
  await gc();
  const m3 = await metrics();
  const ui = await page.evaluate(() => ({ view: typeof UI !== 'undefined' && UI.view, stage: typeof UI !== 'undefined' && UI.stage, intervals: window.__ivs, iframes: document.querySelectorAll('iframe').length, styles: document.querySelectorAll('style').length, imgs: document.images.length, anims: (document.getAnimations ? document.getAnimations().length : -1) }));
  const busy = (m2.TaskDuration - m1.TaskDuration) / IDLE_S;
  const out = {
    label, kind, url,
    htmlKB: nav.htmlKB, htmlRawKB: nav.htmlRawKB, htmlArrivedMs: nav.html, domReadyMs: nav.dcl, loadMs, shownMs,
    longTasksFirst10s: { count: lt1.length, totalMs: lt1.reduce((a, b) => a + b, 0), worstMs: Math.max(0, ...lt1) },
    mainThreadAtLoadMs: { script: Math.round(m1.ScriptDuration * 1000), style: Math.round(m1.RecalcStyleDuration * 1000), layout: Math.round(m1.LayoutDuration * 1000), total: Math.round(m1.TaskDuration * 1000) },
    idleBusyPct: +(busy * 100).toFixed(1),
    idleScriptMsPerSec: Math.round((m2.ScriptDuration - m1.ScriptDuration) / IDLE_S * 1000),
    idleStyleLayoutMsPerSec: Math.round(((m2.RecalcStyleDuration - m1.RecalcStyleDuration) + (m2.LayoutDuration - m1.LayoutDuration)) / IDLE_S * 1000),
    idleRafPerSec: +((raf2 - raf1) / IDLE_S).toFixed(1),
    idleRequestsPerMin: +((reqs - r1) / IDLE_S * 60).toFixed(1),
    jsHeapMB: +(m3.JSHeapUsedSize / 1048576).toFixed(1), jsHeapPeakMB: +(m2.JSHeapTotalSize / 1048576).toFixed(1),
    domNodes: m3.Nodes, listeners: m3.JSEventListeners, documents: m3.Documents, frames: m3.Frames,
    rendererRssMB: rendererRssMB(), requests: reqs, ...ui,
    errors: [...new Set(errors)].slice(0, 6),
  };
  console.log('PERF ' + JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
