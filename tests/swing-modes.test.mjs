// Unit tests for the phone play modes: bowling with the phone, easy timing, target chase (node --test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimFromTilt, AIM, BowlDetector, BOWL, deliveryFromBowl, lengthName, ChaseGame, CHASES } from '../public/shb/js/swing-modes.js';
import { assistLead } from '../public/shb/js/swing-bat.js';

const D = Math.PI / 180;
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);

test('tilt aims the ring: forward = fuller, back = shorter, right = leg side; same on both gravity signs', () => {
  for (const sgn of [1, -1]) {   // Android reports gravity one way, iPhone the other
    const up = (x, y, z) => [x * sgn, y * sgn, z * sgn], ref = up(0, 1, 0);
    const mid = aimFromTilt(ref, ref); near(mid.z, AIM.z0, 1e-9, 'level'); near(mid.x, AIM.x0, 1e-9, 'level line');
    near(aimFromTilt(up(0, Math.cos(24 * D), Math.sin(24 * D)), ref).z, AIM.zFull, 1e-6, 'tipped forward');
    near(aimFromTilt(up(0, Math.cos(24 * D), -Math.sin(24 * D)), ref).z, AIM.zShort, 1e-6, 'tipped back');
    assert.ok(aimFromTilt(up(-Math.sin(15 * D), Math.cos(15 * D), 0), ref).x < -0.2, 'tilted right goes to the leg side');
    assert.ok(aimFromTilt(up(Math.sin(15 * D), Math.cos(15 * D), 0), ref).x > 0.45, 'tilted left goes outside off');
  }
  // starting held at an angle: only the change counts
  const ref = [0, Math.cos(40 * D), Math.sin(40 * D)];
  near(aimFromTilt(ref, ref).z, AIM.z0, 1e-9, 'any starting angle');
});

function arm(det, { peak = 900, dur = 320, twist = 0, t0 = 0, rest = 400 }) {
  let t = t0, out = null; const step = 1000 / 60;
  for (; t < t0 + rest; t += step) det.feed({ t, rate: 8, twist: 0, up: [0, 1, 0] });
  for (let u = 0; u <= dur; u += step) { const ph = Math.sin(Math.PI * u / dur); const r = det.feed({ t: t + u, rate: Math.max(10, peak * ph), twist: twist * ph, up: null }); out = out || r; }
  t += dur;
  for (let k = 0; k < 20; k++, t += step) { const r = det.feed({ t, rate: 10, twist: 0, up: [0, 1, 0] }); out = out || r; }
  return { out, t };
}

test('a bowling action bowls once; a wave of the hand does not', () => {
  let bowls = 0, aims = 0; const det = new BowlDetector({ onBowl: () => bowls++, onAim: () => aims++ });
  const a = arm(det, { peak: 1000, twist: 300 });
  assert.ok(a.out, 'bowled'); near(a.out.peak, 1000, 40, 'peak'); assert.ok(a.out.twist > 40, 'wrist roll measured: ' + a.out.twist);
  assert.equal(bowls, 1); assert.ok(aims > 10, 'aims while steady');
  const b = arm(det, { peak: 330, t0: a.t + 800 });
  assert.equal(b.out, null, 'slow wave is not a ball'); assert.equal(bowls, 1);
  const c = arm(det, { peak: 800, twist: -300, t0: b.t + 800 });
  assert.ok(c.out && c.out.twist < -40, 'other wrist direction'); assert.equal(bowls, 2);
});

test('arm speed sets pace inside the bowler\'s own range; wrist roll swings or spins the ball', () => {
  const fast = { k: [138, 148], spin: false, turn: 0 }, off = { k: [80, 92], spin: true, turn: -0.9 }, aim = { x: 0.1, z: -5.6 }, r0 = () => 0.5;
  const slow = deliveryFromBowl({ peak: BOWL.real, twist: 0 }, aim, fast, r0), quick = deliveryFromBowl({ peak: BOWL.real + 900, twist: 0 }, aim, fast, r0);
  near(slow.k, 126, 0.01, 'slow arm = slower ball'); near(quick.k, 150, 0.01, 'flat out');
  assert.ok(deliveryFromBowl({ peak: 900, twist: 120 }, aim, fast, r0).sw > 0.5 && deliveryFromBowl({ peak: 900, twist: -120 }, aim, fast, r0).sw < -0.5, 'swing both ways');
  const spinA = deliveryFromBowl({ peak: 700, twist: 20 }, aim, off, r0), spinB = deliveryFromBowl({ peak: 700, twist: 160 }, aim, off, r0);
  assert.ok(spinA.seam < 0 && spinB.seam < spinA.seam, 'off-spin turns its own way, more wrist = more turn');
  assert.ok(spinA.k >= 74 && spinA.k <= 94, 'spinner speed ' + spinA.k);
  near(slow.z, aim.z, 1e-9, 'rnd 0.5 = no scatter'); assert.equal(slow.name, 'Good length');
});

test('bowling flat out costs accuracy', () => {
  let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const band = { k: [138, 148], spin: false }, aim = { x: 0.1, z: -5.6 };
  const spread = peak => { let e = 0; for (let i = 0; i < 400; i++) e += Math.abs(deliveryFromBowl({ peak, twist: 0 }, aim, band, rnd).z - aim.z); return e / 400; };
  const calm = spread(900), wild = spread(1300);
  assert.ok(wild > calm * 2.5, `calm ${calm.toFixed(3)} vs flat out ${wild.toFixed(3)}`);
  assert.equal(lengthName(-1.5, 0), 'Yorker'); assert.equal(lengthName(-10, 0.5), 'Bouncer, outside off'); assert.equal(lengthName(-3, -0.2), 'Full, on the pads');
});

test('easy timing pulls a swing most of the way to the ball', () => {
  near(assistLead(0.1, 0.5, 0.7), 0.38, 1e-9, 'early swing waits');
  near(assistLead(0.1, 0.5, 1), 0.5, 1e-9, 'full help = perfect');
  near(assistLead(0.3, 0.1, 0.7), 0.16, 1e-9, 'late swing hurries');
  near(assistLead(0.2, 0.01, 1), 0.04, 1e-9, 'never sooner than 40 ms');
  near(assistLead(0.2, 3, 1), 0.6, 1e-9, 'never waits more than 0.6 s');
});

test('target chase: win, lose, tie, wickets, and defending as the bowler', () => {
  const c = new ChaseGame(CHASES[0]);   // 12 off 6, 2 wickets
  assert.equal(c.state().text, 'Need 12 off 6');
  c.add({ r: 4 }); c.add({ r: 6 }); const w = c.add({ r: 2 });
  assert.equal(w.over, true); assert.equal(w.won, true); assert.equal(w.text, 'Won! 12 off 3');
  const l = new ChaseGame(CHASES[0]); for (let i = 0; i < 6; i++) l.add({ r: 1 });
  assert.equal(l.state().won, false); assert.equal(l.state().text, 'Lost by 5 runs');
  const t = new ChaseGame(CHASES[0]); for (const r of [4, 4, 2, 1, 0, 0]) t.add({ r });
  assert.equal(t.state().text, 'Tied, one run short');
  const k = new ChaseGame(CHASES[0]); k.add({ w: true }); const kk = k.add({ w: true });
  assert.equal(kk.over, true); assert.equal(kk.won, false, 'two wickets ends it');
  const d = new ChaseGame({ ...CHASES[1], role: 'bowl' }); assert.equal(d.state().text, 'They need 20 off 6');
  for (let i = 0; i < 6; i++) d.add({ r: 1 });
  assert.equal(d.state().won, true); assert.equal(d.state().text, 'Defended! 6 off 6');
  assert.equal(d.add({ r: 6 }).faced, 6, 'nothing counts after it is over');
});
