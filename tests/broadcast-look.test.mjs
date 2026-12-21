// SH broadcast look: the 3D match's own TV picture finish (grade, turf colour, floodlight glow) and its phone safety steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GRADES, GRADE_SHADER, pickTier, makeGuard } from '../public/vendor/shbroadcast-look.js';

test('broadcast look: one grade per light (day, dusk, night), each different and in safe ranges', () => {
  const keys = ['gain', 'gamma', 'contrast', 'sat', 'vib', 'lift', 'turf', 'vig', 'grain', 'bloom', 'thr'];
  for (const m of ['day', 'dusk', 'night']) {
    const G = GRADES[m]; assert.ok(G, m);
    for (const k of keys) assert.ok(Number.isFinite(G[k]), m + '.' + k);
    assert.ok(G.gain >= 1 && G.gain <= 1.25 && G.gamma > 0.8 && G.gamma <= 1, m + ' exposure');
    assert.ok(G.vig <= 0.3 && G.grain <= 0.02 && G.sat <= 1.2, m + ' never heavy-handed');
    assert.equal(G.warm.length, 3); assert.equal(G.cool.length, 3);
  }
  assert.ok(GRADES.night.bloom > GRADES.dusk.bloom && GRADES.dusk.bloom > GRADES.day.bloom, 'floodlights glow most at night');
  assert.notDeepEqual(GRADES.day, GRADES.night);
});

test('broadcast look: shader has every uniform it uses, protects skin, and leaves alpha alone', () => {
  const f = GRADE_SHADER.fragmentShader;
  for (const u of f.match(/\bu[A-Z][A-Za-z]+\b/g)) assert.ok(u in GRADE_SHADER.uniforms, 'uniform ' + u);
  assert.match(f, /skin/); assert.match(f, /gl_FragColor=vec4\(clamp\(c,0\.0,1\.0\),s\.a\)/);
  assert.doesNotMatch(f, /texture\(/, 'WebGL1 phones: texture2D only');
});

test('broadcast look: lighter on phones, address can force a level, and it steps down when the phone is slow', () => {
  assert.equal(pickTier({ phone: true }), 'lite'); assert.equal(pickTier({ phone: false }), 'full');
  assert.equal(pickTier({ phone: true, query: 'full' }), 'full'); assert.equal(pickTier({ query: 'OFF' }), 'off');
  const g = makeGuard('full'); const run = (fps, s) => { for (let i = 0; i < fps * s; i++) g.frame(1 / fps); };
  run(12, 7); assert.equal(g.tier, 'full', 'loading windows are ignored');
  run(22, 3.2); assert.equal(g.tier, 'lite', 'glow off below 26 fps');
  run(30, 6); assert.equal(g.tier, 'lite', 'never steps back up by itself');
  run(14, 6.5); assert.equal(g.tier, 'off', 'plain picture below 18 fps');
  const h = makeGuard('full'); for (let i = 0; i < 2000; i++) h.frame(1 / 60); h.frame(5); assert.equal(h.tier, 'full', 'a hidden tab is not a slow phone');
});

test('broadcast look: the 3D game uses it, keeps a plain fallback, and the server serves it', () => {
  const g = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  assert.match(g, /import\('\/vendor\/shbroadcast-look\.js\?v=1'\)/);
  assert.match(g, /if\(BLOOK\)BLOOK\.render\(\);else renderer\.render\(scene,camera\);/);
  assert.match(g, /if\(BLOOK\)BLOOK\.setMood\(m\)/); assert.match(g, /if\(BLOOK\)BLOOK\.setSize\(w,h\)/);
  assert.match(fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8'), /shbroadcast-look\\\.js/);
});
