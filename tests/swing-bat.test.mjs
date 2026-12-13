// "Swing phone" play mode: the swing reader must tell a soft push from an attacking shot, a drive from a pull or a cut,
// whatever way up the phone is held, and must ignore normal hand movement. Motion is simulated like a real phone:
// the phone turns in the hand, so gravity seen by the phone turns too, sampled at 60 per second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SwingDetector, readMotion, cricketShot, strokeOf, powerOf, DEFAULTS } from '../public/shb/js/swing-bat.js';

// world: x = batter's off side, y = toward the bowler, z = up
const mul = (A, B) => A.map((r, i) => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const T = A => [0, 1, 2].map(i => [0, 1, 2].map(j => A[j][i]));
const app = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
function rot(axis, ang) {   // Rodrigues
  const [x, y, z] = axis, l = Math.hypot(x, y, z), [a, b, c] = [x / l, y / l, z / l], C = Math.cos(ang), S = Math.sin(ang), t = 1 - C;
  return [[t * a * a + C, t * a * b - S * c, t * a * c + S * b], [t * a * b + S * c, t * b * b + C, t * b * c - S * a], [t * a * c - S * b, t * b * c + S * a, t * c * c + C]];
}
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const randomGrip = () => mul(rot([rnd() - .5, rnd() - .5, rnd() - .5], rnd() * Math.PI * 2), rot([0, 0, 1], rnd() * 6.3));

// one swing: world turning axis, peak speed (deg/s), length (ms); R = phone-to-world at the start. order = how this browser labels the rates
function swing(R, axisW, peak, ms = 160, order = 'zxy', quietMs = 300) {
  const ev = [], dt = 1000 / 60; let t = 1000;
  const total = quietMs + ms + 200;
  for (let k = 0; k * dt < total; k++, t += dt) {
    const u = (k * dt - quietMs) / ms, prof = u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0;
    const wW = axisW.map(c => c / Math.hypot(...axisW) * peak * prof);   // deg/s in the world
    const wD = app(T(R), wW);                                            // what the phone's gyro reads
    const up = app(T(R), [0, 0, 1]).map(c => c * 9.81);
    const rr = order === 'zxy' ? { alpha: wD[2], beta: wD[0], gamma: wD[1] } : { alpha: wD[0], beta: wD[1], gamma: wD[2] };
    ev.push({ t, e: { rotationRate: rr, accelerationIncludingGravity: { x: up[0], y: up[1], z: up[2] }, acceleration: { x: 0, y: 0, z: 0 }, interval: dt } });
    const mag = Math.hypot(...wW); if (mag > 0) R = mul(rot(wW, mag * Math.PI / 180 * dt / 1000), R);   // the phone turns
  }
  return ev;
}
function run(events, opts) {
  const out = { starts: 0, commits: [], ends: [] };
  const d = new SwingDetector({ ...opts, on: { onStart: () => out.starts++, onCommit: v => out.commits.push(v), onEnd: v => out.ends.push(v) } });
  for (const { t, e } of events) d.feed(readMotion(e, t));
  out.d = d; return out;
}

test('a hard upright swing is an attacking drive, aimed by the ball line, for any grip', () => {
  for (let i = 0; i < 12; i++) {
    const r = run(swing(randomGrip(), [1, 0, 0], 900));
    assert.equal(r.commits.length, 1, 'one swing, one shot'); const v = r.commits[0];
    assert.equal(v.kind, 'attack');
    assert.ok(Math.abs(v.vert) < 0.3, 'upright swing plane, vert=' + v.vert.toFixed(2));
    assert.equal(cricketShot(v, 'cover'), 'cover'); assert.equal(cricketShot(v, 'flick'), 'flick'); assert.equal(cricketShot(v, 'defend'), 'straight');
    assert.ok(r.ends[0].peak > 800);
  }
});

test('a flat swing turning one way is a pull, the other way a cut, for any grip', () => {
  for (let i = 0; i < 12; i++) {
    const R = randomGrip();
    const p = run(swing(R, [0, 0, 1], 800)).commits[0], c = run(swing(R, [0, 0, -1], 800)).commits[0];
    assert.equal(cricketShot(p, 'straight'), 'pull', 'vert=' + p.vert.toFixed(2));
    assert.equal(cricketShot(c, 'straight'), 'cut', 'vert=' + c.vert.toFixed(2));
    assert.equal(cricketShot(p, 'straight', true), 'cut', 'the flip button swaps them');
  }
});

test('the shot is picked early in the swing, before top speed, so the bat meets the ball in time', () => {
  const ev = swing(randomGrip(), [1, 0, 0], 900, 160);
  const r = run(ev); const v = r.commits[0], e = r.ends[0];
  assert.ok(v.t - v.t0 <= 60, 'committed ' + (v.t - v.t0) + ' ms after the start');
  assert.ok(v.rate < e.peak, 'before the peak');
  assert.equal(v.lead, DEFAULTS.attackLead);
});

test('a gentle swing is a defensive push; normal hand movement is no swing at all', () => {
  const soft = run(swing(randomGrip(), [1, 0, 0], 300, 220));
  assert.equal(soft.commits.length, 1); assert.equal(soft.commits[0].kind, 'soft'); assert.equal(cricketShot(soft.commits[0], 'cover'), 'defend');
  const jiggle = run(swing(randomGrip(), [0.3, 1, 0.2], 140, 300));
  assert.equal(jiggle.starts, 0); assert.equal(jiggle.commits.length, 0);
});

test('two quick swings count once each, with a rest between them', () => {
  const R = randomGrip(), a = swing(R, [1, 0, 0], 900), b = swing(R, [0, 0, 1], 900, 160, 'zxy', 650).map(x => ({ ...x, t: x.t + a.at(-1).t - 1000 + 17 }));
  const r = run([...a, ...b]);
  assert.equal(r.commits.length, 2); assert.equal(cricketShot(r.commits[1], 'straight'), 'pull');
});

test('works out how this browser labels the gyro axes (alpha = Z or alpha = X)', () => {
  for (const order of ['zxy', 'xyz']) {
    let ev = [], t0 = 0;
    for (let i = 0; i < 6; i++) { const s = swing(randomGrip(), [rnd() - .5, rnd() - .5, rnd() - .5], 150, 600, order, 50).map(x => ({ ...x, t: x.t + t0 })); t0 = s.at(-1).t; ev = ev.concat(s); }
    const r = run(ev); assert.equal(r.d.order, order); assert.ok(r.d.locked);
    // and once learned, a pull still reads as a pull
    const p = run(ev.concat(swing(randomGrip(), [0, 0, 1], 800, 160, order).map(x => ({ ...x, t: x.t + t0 })))).commits.at(-1);
    assert.equal(cricketShot(p, 'straight'), 'pull');
  }
});

test('no rotation data (laptop) gives no sample; power grows with swing speed and stays in range', () => {
  assert.equal(readMotion({ rotationRate: null }), null);
  assert.equal(readMotion({ rotationRate: { alpha: null, beta: null, gamma: null } }), null);
  assert.ok(powerOf(400) < powerOf(800) && powerOf(800) < powerOf(1200));
  assert.equal(powerOf(50), 0.75); assert.equal(powerOf(5000), 1.22);
});

test('the same swing reading serves racket and bat sports', () => {
  const flatPos = { kind: 'attack', vert: 0.9 }, flatNeg = { kind: 'attack', vert: -0.9 }, up = { kind: 'attack', vert: 0.1 }, soft = { kind: 'soft', vert: 0 };
  assert.deepEqual([flatPos, flatNeg, up, soft].map(v => strokeOf(v, 'tennis')), ['forehand', 'backhand', 'serve / smash', 'drop shot']);
  assert.deepEqual([flatPos, flatNeg, up, soft].map(v => strokeOf(v, 'badminton')), ['forehand', 'backhand', 'smash', 'net drop']);
  assert.equal(strokeOf(flatPos, 'baseball'), 'pull');
});
