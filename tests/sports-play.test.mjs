// Other sports in the universal game stream: every scene of football, kabaddi, volleyball, beach volleyball and badminton plays to
// the end, players keep human speeds and stay in the venue, the kabaddi mat always matches the scorer, and the poses keep feet on the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBrain } from '../public/vendor/shsportplay.js';
import { sample, ACTS } from '../public/vendor/shsportlife.js';

/* the scorer's own rule functions, taken from the app so the test follows the app */
const html = fs.readFileSync(new URL('../app-index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i)); };
const src = cut('const RS={', ';\nconst S2N') + ';\n' + cut('function rsState', '\nfunction rsRes') + '\n' + cut('function kbState', '\nObject.assign(A,{kbEv') + '\nreturn {kbState, rsState};';
const H = new Function(src)();

const SPEC = { football: { n: 11, L: 105, W: 68, kind: 'goal' }, kabaddi: { n: 7, L: 13, W: 10, kind: 'raid' }, vb: { n: 6, L: 18, W: 9, kind: 'net', net: 2.43 }, vbb: { n: 2, L: 16, W: 8, kind: 'net', net: 2.43 }, bd: { n: 1, L: 13.4, W: 6.1, kind: 'net', net: 1.5, shuttle: 1 }, bd15: { n: 1, L: 13.4, W: 6.1, kind: 'net', net: 1.5, shuttle: 1 } };
const tick = () => new Promise(r => setImmediate(r));

async function run(k, fill) {
  const sp = SPEC[k], B = createBrain(k, sp, { helpers: H }), E = { cam: {} }, log = [];
  B.say = t => log.push('say:' + t); B.big = w => log.push('big:' + w); B.fx = f => log.push('fx:' + f); B.sfx = () => {};
  const m = { id: 'x', sport: k, tn: ['Red', 'Blue'], ev: [], log: [], cfg: { best: k === 'vb' ? 5 : 3, first: 0, half: 20 }, per: 1 };
  B.init(E, m);
  let maxV = 0, bad = 0;
  const step = async s => { for (let i = 0; i < s * 30; i++) { await tick(); const prev = E.pl.flat().map(p => [p.x, p.z]); B.update(1 / 30); E.pl.flat().forEach((p, j) => { maxV = Math.max(maxV, Math.hypot(p.x - prev[j][0], p.z - prev[j][1]) * 30); if (!Number.isFinite(p.x + p.z)) bad++; }); } };
  await step(3); fill(m);
  const evs = B.sync(m, H), checks = [];
  for (const ev of evs) { let done = false, err = null; B.scene(ev).then(() => done = true, e => { err = e; done = true; }); let g = 0; while (!done && g < 1500) { await tick(); B.update(1 / 30); g++; }
    assert.ok(done && !err, `${k}: ${ev.kind}/${ev.ty || ''} finished ${err ? err.stack : ''}`);
    if (k === 'kabaddi') checks.push([[0, 1].map(sd => E.pl[sd].filter(p => p.sit).length), ev.out]);
    await step(1); }
  const outside = E.pl.flat().filter(p => !p.off && (Math.abs(p.x) > sp.L / 2 + 6 || Math.abs(p.z) > sp.W / 2 + 6)).length;
  return { B, E, evs, log, maxV, bad, outside, checks };
}
const fills = {
  football: m => m.ev.push({ ty: 'goal', tm: 0, pl: 'Ravi' }, { ty: 'yc', tm: 1, pl: 'Sam' }, { ty: 'pen', tm: 1, pl: 'Ali' }, { ty: 'og', tm: 1 }, { ty: 'rc', tm: 0, pl: 'Joe' }, { ty: 'pk', tm: 0, ok: true }, { ty: 'pk', tm: 1, ok: false }),
  kabaddi: m => m.log.push({ ty: 'raid', tm: 0, n: 1, b: 1 }, { ty: 'tackle', tm: 1 }, { ty: 'raid', tm: 0, n: 3, b: 0 }, { ty: 'empty', tm: 1 }, { ty: 'empty', tm: 0 }, { ty: 'raid', tm: 1, n: 2, b: 0 }, { ty: 'dod', tm: 0 }, { ty: 'raid', tm: 1, n: 4 }),
  rally: m => { for (let i = 0; i < 6; i++) m.log.push({ w: i % 3 === 2 ? 1 : 0 }); },
};
for (const k of Object.keys(SPEC)) test(`${k}: every scene plays to the end at human speeds`, { timeout: 120000 }, async () => {
  const r = await run(k, fills[k] || fills.rally);
  assert.ok(r.evs.length >= 6, 'events from the scorer');
  assert.equal(r.bad, 0); assert.ok(r.maxV < 9.5, 'top speed ' + r.maxV); assert.equal(r.outside, 0, 'players stay in the venue');
  const fx = new Set(r.log.filter(x => x.startsWith('fx:')));
  if (k === 'football') for (const f of ['fx:goal', 'fx:penaltyMiss']) assert.ok(fx.has(f), f);
  if (k === 'kabaddi') { for (const f of ['fx:midline', 'fx:touch', 'fx:bonus', 'fx:tackle', 'fx:superRaid', 'fx:allOut']) assert.ok(fx.has(f), f); for (const [have, want] of r.checks) assert.deepEqual(have, want, 'mat matches the scorer'); assert.equal(r.E.ball.hidden, 1, 'no ball in kabaddi'); }
  if (k.startsWith('vb')) for (const f of ['fx:serve', 'fx:spikeTrail', 'fx:kill']) assert.ok(fx.has(f), f);
  if (k.startsWith('bd')) for (const f of ['fx:serve', 'fx:smashTrail', 'fx:rallyWin']) assert.ok(fx.has(f), f);
});
test('badminton: server in the right court on an even score, the left on odd, receiver diagonally opposite (BWF)', async () => {
  const B = createBrain('bd', SPEC.bd, { helpers: H }), E = {}; B.say = B.big = B.fx = B.sfx = () => {};
  const m = { sport: 'bd', tn: ['a', 'b'], log: [], cfg: { best: 3, first: 0 } }; B.init(E, m);
  const place = sc => { E.srv = 0; E.bdScore = sc; for (let i = 0; i < 300; i++) B.update(1 / 30); return [E.pl[0][0].z, E.pl[1][0].z]; };
  const even = place([0, 0]), odd = place([1, 0]);
  assert.ok(Math.sign(even[0]) === -Math.sign(odd[0]) && even[0] !== 0, 'server changes court with his score');
  assert.ok(Math.sign(even[1]) === -Math.sign(even[0]), 'receiver diagonally opposite');
});
test('volleyball: the team that wins a rally it did not serve rotates one place (FIVB)', async () => {
  const B = createBrain('vb', SPEC.vb, { helpers: H }), E = {}; B.say = B.big = B.fx = B.sfx = () => {};
  const m = { sport: 'vb', tn: ['a', 'b'], log: [], cfg: { best: 5, first: 0 } }; B.init(E, m);
  const posOf = () => E.pl[1].map(p => [Math.round(p.tx * 10), Math.round(p.tz * 10)].join());
  for (let i = 0; i < 90; i++) B.update(1 / 30); const before = posOf();
  m.log.push({ w: 1 }); const [ev] = B.sync(m, H); assert.ok(ev.sideOut); B.skip(ev); for (let i = 0; i < 90; i++) B.update(1 / 30);
  assert.notDeepEqual(posOf(), before, 'team b rotated');
});
test('poses: every action is defined, angles are finite and jumps leave the floor', () => {
  for (const [n, a] of Object.entries(ACTS)) for (const t of [0, .3, .5, .7, 1]) { const s = sample(n, t); for (const v of Object.values(s.b)) assert.ok(v.every(Number.isFinite), n); }
  assert.ok(sample('spike', .5).ex.lift > .5 && sample('block', .5).ex.lift > .4 && sample('smash', .5).ex.lift > .3, 'jumps');
});
