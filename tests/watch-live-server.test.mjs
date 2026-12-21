// The server serves the Watch live script and player, adds them to the app page, and answers /api/watch-options.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
test('watch live: page, files and API', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-')), port = 8297, file = path.join(dir, 'd.json');
  fs.writeFileSync(file, JSON.stringify({ users: {}, shared: { pay: { py1: { id: 'py1', owner: '+910000000009', amount: 5000, subs: [] } } }, streams: { wabc: 'https://example.org/live/index.m3u8', wpaid: 'https://example.org/paid/index.m3u8' }, streamGate: { wpaid: 'py1' } }));
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: file, SESSION_SECRET: 'x', TRACKER: '0', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u', WATCH_GUIDE_WAIT_MS: '1500' }, stdio: 'ignore' });
  const base = 'http://127.0.0.1:' + port;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base + '/watch-live.js'); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
    const page = await (await fetch(base + '/')).text(); assert.match(page, /<script src="\/watch-live\.js" defer><\/script>/);
    const js = await fetch(base + '/watch-live.js'); assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/);
    const hls = await fetch(base + '/vendor/hls.min.js'); assert.equal(hls.status, 200); assert.ok((await hls.text()).length > 300000);
    const t0 = Date.now();
    const r = await (await fetch(base + '/api/watch-options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ match: { key: 'wabc', sport: 'cricket', series: 'Sri Lanka tour of India, 2026', teams: [{ name: 'India' }, { name: 'Sri Lanka' }] }, country: 'IN' }) })).json();
    assert.ok(Date.now() - t0 < 6000, 'answers quickly even when the lists cannot be fetched');
    assert.equal(r.ok, true);
    assert.deepEqual(r.official.map(x => x.name), ['JioHotstar', 'Star Sports', 'DD Sports (free, DD Free Dish)']);
    assert.equal(r.play[0].kind, 'own'); assert.equal(r.play[0].url, 'https://example.org/live/index.m3u8');
    assert.match(r.demo.url, /test-streams\.mux\.dev/);
    // a paid viewing pass locks only the organiser's own Go Live video: the Watch live links stay free
    const pd = await (await fetch(base + '/api/watch-options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ match: { key: 'wpaid', sport: 'cricket', series: 'Sri Lanka tour of India, 2026', teams: [{ name: 'India' }, { name: 'Sri Lanka' }] }, country: 'IN' }) })).json();
    assert.ok(!pd.play.some(x => x.kind === 'own'), 'own stream withheld without a pass');
    assert.deepEqual(pd.official.map(x => x.name), ['JioHotstar', 'Star Sports', 'DD Sports (free, DD Free Dish)']);
    assert.match(pd.demo.url, /test-streams/);
    const bad = await fetch(base + '/api/watch-guide', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scope: 'match', id: 'wabc', name: 'X' }) }); assert.equal(bad.status, 403);
    const st = await (await fetch(base + '/api/watch-guide/status')).json(); assert.equal(st.ok, true);
  } finally { srv.kill(); }
});
