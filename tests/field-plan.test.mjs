// SH field planner (public/vendor/shfield.js): every field it returns obeys ICC clause 28.4 / 28.7, and fields change by stage, bowler and situation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planField, check, stage, intent, inRing, assign, bowlType, POS } from '../public/vendor/shfield.js';

const grounds = [55, 68, 80, 90].map(yd => ({ boundary: Math.round(yd * 0.9144 * 10) / 10, center: [0, -10.06], ringR: 27.43 }));

test('restriction stages follow clause 28.7', () => {
  assert.deepEqual(stage({ format: 't20', overs: 20, balls: 35 }), { name: 'Powerplay', maxOut: 2, kind: 'pp' });
  assert.equal(stage({ format: 't20', overs: 20, balls: 36 }).maxOut, 5);
  assert.equal(stage({ format: 't20', overs: 20, balls: 96 }).kind, 'death');
  assert.equal(stage({ format: 't20', overs: 8, balls: 13 }).maxOut, 2);   // 8-over match: 14 powerplay balls
  assert.equal(stage({ format: 't20', overs: 8, balls: 14 }).maxOut, 5);
  assert.equal(stage({ format: 'odi', overs: 50, balls: 59 }).maxOut, 2);
  assert.equal(stage({ format: 'odi', overs: 50, balls: 60 }).maxOut, 4);
  assert.equal(stage({ format: 'odi', overs: 50, balls: 240 }).maxOut, 5);
  assert.equal(stage({ format: 'test', overs: 90, balls: 10 }).maxOut, 9);
  assert.equal(stage({ format: 't20', overs: 20, balls: 50, slowOverRate: true }).maxOut, 4);
});

test('every shape, stage, plan, hand and ground is a legal field', () => {
  let n = 0;
  for (const format of ['t20', 'odi', 'test']) for (const balls of [0, 40, 100, 200, 280]) for (const spin of [true, false])
    for (const plan of ['attack', 'balanced', 'defend']) for (const lh of [false, true]) for (const ground of grounds) for (const slowOverRate of [false, true]) {
      const overs = format === 't20' ? 20 : format === 'odi' ? 50 : 90; if (balls > overs * 6) continue;
      const p = planField({ format, overs, balls, spin, plan, lh, ground, slowOverRate, plugs: [70, -40] });
      assert.equal(p.fielders.length, 9);
      assert.ok(p.check.ok, `${format} ${balls} ${spin ? 'spin' : 'pace'} ${plan} ${lh ? 'LHB' : 'RHB'} ${ground.boundary}: ${p.check.errors}`);
      assert.equal(new Set(p.fielders.map(f => f.name)).size, 9, 'no two fielders in one place');
      for (const f of p.fielders) assert.ok(Math.hypot(f.x - 0, f.z + 10.06) < ground.boundary - 5, `${f.name} inside the rope`);
      n++;
    }
  assert.ok(n > 1000);
});

test('the field changes with the stage of the innings', () => {
  const pp = planField({ format: 't20', overs: 20, balls: 10 }), mid = planField({ format: 't20', overs: 20, balls: 50 }), death = planField({ format: 't20', overs: 20, balls: 110 });
  assert.equal(pp.check.outside, 2); assert.ok(mid.check.outside >= 4); assert.equal(death.check.outside, 5);
  assert.notDeepEqual(pp.fielders.map(f => f.name), mid.fielders.map(f => f.name));
  assert.notDeepEqual(mid.fielders.map(f => f.name), death.fielders.map(f => f.name));
});

test('spinners get the keeper up and men saving one; pace gets the keeper back and slips', () => {
  const s = planField({ style: 'Right-arm offbreak', format: 't20', overs: 20, balls: 50 }), p = planField({ style: 'Right-arm fast', format: 't20', overs: 20, balls: 5, plan: 'attack' });
  assert.equal(s.type, 'spin'); assert.ok(s.keeper.z < 2); assert.equal(p.type, 'pace'); assert.ok(p.keeper.z > 8);
  assert.ok(p.fielders.filter(f => /slip/.test(f.name)).length >= 2);
  assert.equal(bowlType('Slow left-arm orthodox'), 'spin'); assert.equal(bowlType('Right-arm fast-medium'), 'pace'); assert.equal(bowlType('', true), 'spin');
});

test('a left-hander mirrors the field', () => {
  const r = planField({ format: 't20', overs: 20, balls: 50 }), l = planField({ format: 't20', overs: 20, balls: 50, lh: true });
  r.fielders.forEach((f, i) => { assert.equal(l.fielders[i].x, -f.x); assert.equal(l.fielders[i].z, f.z); });
  assert.equal(l.keeper.x, -r.keeper.x);
});

test('after a boundary the gap is plugged', () => {
  const base = planField({ format: 't20', overs: 20, balls: 50, plan: 'balanced' });
  const az = 45;   // boundary through extra cover
  const covered = p => p.fielders.some(f => f.k === 'd' && Math.abs(Math.atan2(f.x, -f.z) * 180 / Math.PI - az) < 14);
  assert.ok(!covered(base));
  const plug = planField({ format: 't20', overs: 20, balls: 50, plan: 'balanced', plugs: [az] });
  assert.ok(covered(plug), JSON.stringify(plug.fielders)); assert.ok(plug.check.ok);
  const pp = planField({ format: 't20', overs: 20, balls: 10, plugs: [az] });   // powerplay: only 2 may go back, so a deep man slides across
  assert.equal(pp.check.outside, 2);
});

test('plan follows the situation', () => {
  assert.equal(intent({ newBatter: true }), 'attack'); assert.equal(intent({ dots: 3 }), 'attack');
  assert.equal(intent({ boundariesThisOver: 2 }), 'defend'); assert.equal(intent({ rrr: 13 }), 'defend'); assert.equal(intent({}), 'balanced');
});

test('ring shape and rule counting', () => {
  assert.ok(inRing(27, -10)); assert.ok(!inRing(28, -10)); assert.ok(inRing(0, 27)); assert.ok(!inRing(0, 28)); assert.ok(inRing(0, -47)); assert.ok(!inRing(0, -48));
  const bad = check([{ x: -10, z: 5 }, { x: -12, z: 3 }, { x: -20, z: 2 }, { x: -5, z: -20 }, { x: -6, z: -20 }, { x: -7, z: -22 }], { maxOut: 2 });
  assert.ok(!bad.ok); assert.equal(bad.behindLeg, 3); assert.equal(bad.legSide, 6);
});

test('fielders keep their nearest spot when the field changes', () => {
  const a = planField({ format: 't20', overs: 20, balls: 30 }).fielders, b = planField({ format: 't20', overs: 20, balls: 36 }).fielders, m = assign(a, b);
  assert.equal(new Set(m).size, 9); assert.ok(m.every(j => j >= 0));
  const total = m.reduce((s, j, i) => s + Math.hypot(a[i].x - b[j].x, a[i].z - b[j].z), 0), naive = a.reduce((s, f, i) => s + Math.hypot(f.x - b[i].x, f.z - b[i].z), 0);
  assert.ok(total <= naive);
  assert.ok(Object.keys(POS).length >= 25);
});
