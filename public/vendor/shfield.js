/* SH field planner: where the nine fielders and the keeper stand for each ball.
   Pure module (no DOM, no three.js), shared by the 3D match (public/shb/game.html) and the tests.

   Rules followed (checked for every field it returns):
   - ICC Men's T20I / ODI playing conditions, clause 28.7: fielding restriction area = two 30-yard (27.43 m)
     semicircles centred on each middle stump, joined by straight lines. Outside it at the instant of delivery:
     T20I powerplay (first 6 overs, fewer in a reduced match) max 2; after it max 5.
     ODI powerplay 1 max 2, powerplay 2 max 4, powerplay 3 max 5.
     An over-rate penalty takes one fielder out of the deep (one fewer allowed outside).
   - Clause/Law 28.4: max 5 fielders on the on (leg) side, and max 2 on the on side behind the popping crease
     (the keeper is not counted). Applies in every format, Tests included.
   How captains set fields (used to pick the shape, not copied from anyone): pace bowlers attack with slips in the
   powerplay, spinners bowl with the keeper up and men saving one, the boundary riders go back as the innings ages,
   a new batter gets catchers round the bat, and after a boundary the captain plugs that gap (moves a man there).

   Frame: right-hand batter, striker's middle stump at (0,0), bowler's stumps at z = -20.12, off side = +x.
   Azimuth a (degrees) is measured from the straight line toward the bowler, positive toward the off side,
   so a = 90 is square on the off side (point) and a = 180 is straight behind (the keeper).
   A left-hand batter mirrors the field (x -> -x). */

export const PITCH = { bowlZ: -20.12, popZ: -1.22, ringR: 27.43 };

// position book: a = azimuth, d = metres from the striker's stumps; deep = on the rope (d is worked out per ground)
// k: 'c' close catcher (crouches), 'r' ring, 'd' deep.  xz: fixed spot for pace / spin (slips stand next to the keeper)
export const POS = {
  '1st slip': { k: 'c', xz: { pace: [1.6, 10.2], spin: [1.0, 2.6] } },
  '2nd slip': { k: 'c', xz: { pace: [2.9, 9.9], spin: [1.9, 2.9] } },
  'Gully': { k: 'c', a: 128, d: 13 },
  'Leg slip': { k: 'c', xz: { pace: [-1.6, 10.0], spin: [-1.0, 2.6] } },
  'Short leg': { k: 'c', a: -76, d: 5.6 },
  'Silly point': { k: 'c', a: 76, d: 5.6 },
  'Point': { k: 'r', a: 95, d: 22 },
  'Backward point': { k: 'r', a: 112, d: 21 },
  'Cover': { k: 'r', a: 62, d: 25 },
  'Extra cover': { k: 'r', a: 42, d: 26 },
  'Mid-off': { k: 'r', a: 12, d: 27 },
  'Mid-on': { k: 'r', a: -12, d: 27 },
  'Midwicket': { k: 'r', a: -58, d: 25 },
  'Square leg': { k: 'r', a: -92, d: 22 },
  'Backward square leg': { k: 'r', a: -118, d: 21 },
  'Short fine leg': { k: 'r', a: -158, d: 17 },
  'Short third man': { k: 'r', a: 150, d: 18 },
  'Third man': { k: 'd', a: 152 },
  'Deep backward point': { k: 'd', a: 115 },
  'Deep point': { k: 'd', a: 95 },
  'Deep cover': { k: 'd', a: 68 },
  'Deep extra cover': { k: 'd', a: 45 },
  'Long-off': { k: 'd', a: 12 },
  'Long-on': { k: 'd', a: -12 },
  'Cow corner': { k: 'd', a: -35 },
  'Deep midwicket': { k: 'd', a: -58 },
  'Deep square leg': { k: 'd', a: -92 },
  'Deep backward square': { k: 'd', a: -122 },
  'Long leg': { k: 'd', a: -140 },
  'Fine leg': { k: 'd', a: -158 },
};
const DEEP_NAMES = Object.keys(POS).filter(n => POS[n].k === 'd');

// nine fielders (keeper apart) for each kind of bowler, stage of the innings and plan
// pp = powerplay / new ball, mid = middle overs, death = last overs, test = no ring limits (Tests, first-class)
const SHAPES = {
  pace: {
    pp: { attack: ['1st slip', '2nd slip', 'Gully', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Fine leg', 'Third man'],
      balanced: ['1st slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Square leg', 'Short third man', 'Fine leg', 'Third man'],
      defend: ['1st slip', 'Point', 'Cover', 'Extra cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Fine leg', 'Third man'] },
    mid: { attack: ['1st slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Square leg', 'Deep point', 'Long-on', 'Fine leg'],
      balanced: ['Point', 'Cover', 'Mid-off', 'Mid-on', 'Square leg', 'Deep point', 'Long-on', 'Deep midwicket', 'Fine leg'],
      defend: ['Point', 'Cover', 'Mid-off', 'Mid-on', 'Deep point', 'Long-off', 'Long-on', 'Deep midwicket', 'Fine leg'] },
    death: { attack: ['Point', 'Cover', 'Mid-on', 'Short third man', 'Deep point', 'Long-off', 'Long-on', 'Deep midwicket', 'Fine leg'],
      balanced: ['Point', 'Extra cover', 'Mid-on', 'Short third man', 'Deep point', 'Long-off', 'Long-on', 'Deep square leg', 'Fine leg'],
      defend: ['Extra cover', 'Mid-off', 'Short third man', 'Short fine leg', 'Deep point', 'Long-off', 'Long-on', 'Deep midwicket', 'Deep square leg'] },
    test: { attack: ['1st slip', '2nd slip', 'Gully', 'Leg slip', 'Short leg', 'Point', 'Cover', 'Mid-on', 'Fine leg'],
      balanced: ['1st slip', '2nd slip', 'Gully', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Square leg', 'Fine leg'],
      defend: ['1st slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Deep point', 'Deep square leg', 'Fine leg'] },
  },
  spin: {
    pp: { attack: ['1st slip', 'Short leg', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Long-on', 'Deep square leg'],
      balanced: ['1st slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Square leg', 'Long-on', 'Deep square leg'],
      defend: ['Point', 'Cover', 'Extra cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Short fine leg', 'Long-on', 'Deep midwicket'] },
    mid: { attack: ['1st slip', 'Silly point', 'Point', 'Cover', 'Mid-on', 'Midwicket', 'Long-off', 'Long-on', 'Deep square leg'],
      balanced: ['Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Long-off', 'Long-on', 'Deep midwicket', 'Deep square leg'],
      defend: ['Point', 'Cover', 'Mid-on', 'Short fine leg', 'Deep cover', 'Long-off', 'Long-on', 'Deep midwicket', 'Deep square leg'] },
    death: { attack: ['Point', 'Cover', 'Mid-on', 'Short fine leg', 'Deep cover', 'Long-off', 'Long-on', 'Deep midwicket', 'Deep square leg'],
      balanced: ['Point', 'Extra cover', 'Mid-on', 'Short fine leg', 'Deep cover', 'Long-off', 'Long-on', 'Cow corner', 'Deep square leg'],
      defend: ['Extra cover', 'Mid-off', 'Short fine leg', 'Short third man', 'Deep cover', 'Long-off', 'Long-on', 'Cow corner', 'Deep midwicket'] },
    test: { attack: ['1st slip', 'Leg slip', 'Short leg', 'Silly point', 'Point', 'Cover', 'Mid-on', 'Midwicket', 'Long-on'],
      balanced: ['1st slip', 'Short leg', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Long-on', 'Deep square leg'],
      defend: ['1st slip', 'Point', 'Cover', 'Mid-off', 'Mid-on', 'Midwicket', 'Long-off', 'Long-on', 'Deep square leg'] },
  },
};

const T20_PP = { 5: 9, 6: 11, 7: 13, 8: 14, 9: 16, 10: 18, 11: 20, 12: 22, 13: 23, 14: 25, 15: 27, 16: 29, 17: 31, 18: 32, 19: 34, 20: 36 };   // clause 28.7.6: powerplay balls by overs per innings
const D2R = Math.PI / 180;
const r1 = n => Math.round(n * 100) / 100;

/** bowling style text from the data ('Right-arm offbreak', 'Slow left-arm orthodox', 'Right-arm fast-medium') -> 'spin' | 'pace' */
export function bowlType(style, spinFlag) {
  if (spinFlag === true) return 'spin'; if (spinFlag === false && !style) return 'pace';
  return /spin|break|orthodox|googly|chinaman|wrist|finger|slow left|legbreak|off ?break/i.test(String(style || '')) ? 'spin' : 'pace';
}

/** restriction stage for this ball: name, how many may stand outside the ring, and which shape family to use */
export function stage({ format = 't20', overs = 20, balls = 0, slowOverRate = false } = {}) {
  const f = String(format || '').toLowerCase();
  let name = 'No ring limit', maxOut = 9, kind = 'test';
  if (/t20|t10|100|hundred/.test(f) || (!/odi|list|test|first|fc/.test(f) && overs <= 20)) {
    const pp = T20_PP[overs] ?? (overs > 20 ? 36 : Math.max(6, Math.round(overs * 1.8)));
    const death = Math.max(pp, (overs - 4) * 6);
    if (balls < pp) { name = 'Powerplay'; maxOut = 2; kind = 'pp'; }
    else { name = balls >= death ? 'Death overs' : 'After powerplay'; maxOut = 5; kind = balls >= death ? 'death' : 'mid'; }
  } else if (/odi|list|50/.test(f) || (overs > 20 && overs <= 50 && !/test|first|fc/.test(f))) {
    const p1 = Math.round(overs * 0.2) * 6, p2 = Math.round(overs * 0.8) * 6;   // 10 / 30 / 10 for 50 overs, scaled for a reduced match
    if (balls < p1) { name = 'Powerplay 1'; maxOut = 2; kind = 'pp'; }
    else if (balls < p2) { name = 'Powerplay 2'; maxOut = 4; kind = 'mid'; }
    else { name = 'Powerplay 3'; maxOut = 5; kind = 'death'; }
  }
  if (slowOverRate && maxOut < 9) maxOut = Math.max(0, maxOut - 1);
  return { name, maxOut, kind };
}

/** plan for the situation: attack for a new batter or dot balls, defend after boundaries or a big chase */
export function intent({ newBatter = false, dots = 0, boundariesThisOver = 0, wickets = 0, rrr = 0, crr = 0, kind = 'mid' } = {}) {
  if (newBatter || dots >= 3) return 'attack';
  if (boundariesThisOver >= 2 || (rrr && rrr > 11) || (kind === 'death' && crr > 10)) return 'defend';
  if (wickets >= 7 && kind !== 'death') return 'attack';
  return 'balanced';
}

/** is this spot inside the fielding restriction area (clause 28.7.1)? */
export function inRing(x, z, ringR = PITCH.ringR) {
  if (z <= 0 && z >= PITCH.bowlZ) return Math.abs(x) <= ringR + 1e-6;
  const zc = z > 0 ? 0 : PITCH.bowlZ;
  return Math.hypot(x, z - zc) <= ringR + 1e-6;
}

// a ray from the striker's stumps at azimuth a meets the rope circle (centre c, radius R)
function rope(a, g) {
  const ux = Math.sin(a * D2R), uz = -Math.cos(a * D2R), cx = g.center[0], cz = g.center[1];
  const ud = ux * cx + uz * cz, cc = cx * cx + cz * cz, R = g.boundary - (g.inset ?? 6);
  const s = ud + Math.sqrt(Math.max(0, ud * ud - cc + R * R));
  return [ux * s, uz * s];
}
function spot(name, type, g) {
  const p = POS[name]; if (!p) return null;
  if (p.xz) return [...p.xz[type] || p.xz.pace];
  if (p.k === 'd') return rope(p.a, g);
  const k = p.k === 'r' ? g.ringR / PITCH.ringR : 1, d = p.d * k;
  return [Math.sin(p.a * D2R) * d, -Math.cos(p.a * D2R) * d];
}
const azOf = (x, z) => Math.atan2(x, -z) / D2R;
const gap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

/** count the field against the rules; fielders are in the batter's own frame (left-hander already mirrored) */
export function check(list, { maxOut = 9, ringR = PITCH.ringR, lh = false } = {}) {
  const leg = f => (lh ? f.x > 0 : f.x < 0);
  const out = list.filter(f => !inRing(f.x, f.z, ringR)).length;
  const legSide = list.filter(leg).length;
  const behindLeg = list.filter(f => leg(f) && f.z > PITCH.popZ).length;
  const errors = [];
  if (out > maxOut) errors.push(`${out} outside the ring (max ${maxOut})`);
  if (legSide > 5) errors.push(`${legSide} on the leg side (max 5)`);
  if (behindLeg > 2) errors.push(`${behindLeg} behind square on the leg side (max 2)`);
  return { ok: !errors.length, outside: out, legSide, behindLeg, errors };
}

/**
 * The field for the next ball.
 * o: { style, spin, format, overs, balls, slowOverRate, lh, plan ('attack'|'balanced'|'defend'), plugs: [azimuths of boundaries this over],
 *      ground: { boundary, center:[x,z], ringR, inset } }
 * -> { stage, maxOut, type, plan, keeper:{name,x,z}, fielders:[{name,x,z,k}], check }
 */
export function planField(o = {}) {
  const g = { boundary: 62.2, center: [0, -10.06], ringR: PITCH.ringR, inset: 6, ...(o.ground || {}) };
  const type = bowlType(o.style, o.spin);
  const st = stage(o);
  const plan = ['attack', 'balanced', 'defend'].includes(o.plan) ? o.plan : 'balanced';
  const names = [...SHAPES[type][st.kind][plan]];
  let fs = names.map(n => { const [x, z] = spot(n, type, g); return { name: n, x, z, k: POS[n].k }; });
  const lim = { maxOut: st.maxOut, ringR: g.ringR };
  // a shape built for a looser stage (e.g. powerplay 2 with 4 out) loses its extra deep men to the ring
  const ringFor = { 'Long-off': 'Mid-off', 'Long-on': 'Mid-on', 'Deep point': 'Point', 'Deep cover': 'Cover', 'Deep extra cover': 'Extra cover', 'Deep midwicket': 'Midwicket',
    'Deep square leg': 'Square leg', 'Deep backward square': 'Backward square leg', 'Fine leg': 'Short fine leg', 'Long leg': 'Short fine leg', 'Third man': 'Short third man', 'Cow corner': 'Midwicket', 'Deep backward point': 'Backward point' };
  for (let guard = 0; guard < 9 && check(fs, lim).outside > st.maxOut; guard++) {
    const i = fs.findIndex(f => f.k === 'd' && ringFor[f.name] && !fs.some(h => h.name === ringFor[f.name]));
    const j = i >= 0 ? i : fs.findIndex(f => f.k === 'd'); if (j < 0) break;
    const spare = ['Short fine leg', 'Short third man', 'Extra cover', 'Midwicket', 'Square leg', 'Cover', 'Point', 'Mid-off', 'Mid-on', 'Backward point'].find(n => !fs.some(h => h.name === n));
    const n = ringFor[fs[j].name] && !fs.some(h => h.name === ringFor[fs[j].name]) ? ringFor[fs[j].name] : spare;
    const [x, z] = spot(n, type, g); fs[j] = { name: n, x, z, k: 'r' };
  }
  // plug the gaps the batter has just hit: a ring man drops back there if a deep place is free, else the nearest deep man slides across
  for (const a of (o.plugs || []).slice(-3)) {
    const ra = o.lh ? -a : a, c = check(fs, lim), deepName = DEEP_NAMES.slice().sort((p, q) => gap(POS[p].a, ra) - gap(POS[q].a, ra)).find(n => !fs.some(f => f.name === n));
    if (!deepName) continue;
    const covered = fs.some(f => f.k === 'd' && gap(azOf(f.x, f.z), ra) < 14); if (covered) continue;
    let idx = -1;
    if (c.outside < st.maxOut) idx = fs.map((f, i) => [f, i]).filter(([f]) => f.k === 'r').sort((p, q) => gap(azOf(p[0].x, p[0].z), ra) - gap(azOf(q[0].x, q[0].z), ra))[0]?.[1] ?? -1;
    if (idx < 0) idx = fs.map((f, i) => [f, i]).filter(([f]) => f.k === 'd' && gap(azOf(f.x, f.z), ra) < 60).sort((p, q) => gap(azOf(p[0].x, p[0].z), ra) - gap(azOf(q[0].x, q[0].z), ra))[0]?.[1] ?? -1;
    if (idx < 0) continue;
    const [x, z] = spot(deepName, type, g), trial = fs.slice(); trial[idx] = { name: deepName, x, z, k: 'd', plug: true };
    if (check(trial, lim).ok) fs = trial;
  }
  if (o.lh) fs = fs.map(f => ({ ...f, x: -f.x }));
  const kp = type === 'spin' ? [0.35, 1.05] : [0.4, 10.5];   // keeper up to the stumps for spin, back for pace
  const keeper = { name: 'Keeper', x: o.lh ? -kp[0] : kp[0], z: kp[1] };
  fs = fs.map(f => ({ ...f, x: r1(f.x), z: r1(f.z) }));
  return { stage: st.name, maxOut: st.maxOut, type, plan, keeper, fielders: fs, check: check(fs, { ...lim, lh: !!o.lh }) };
}

/**
 * Match each new spot to a fielder so nobody runs across the whole ground for no reason:
 * close catchers keep catching, and everyone else takes the nearest free spot (greedy on distance).
 * cur: [{x,z}] current homes (same order as the 3D fielders), next: plan.fielders -> array of indexes into next for each cur
 */
export function assign(cur, next) {
  const pairs = [];
  cur.forEach((c, i) => next.forEach((n, j) => pairs.push([Math.hypot(c.x - n.x, c.z - n.z) + (c.k === 'c' && n.k !== 'c' ? 8 : 0), i, j])));
  pairs.sort((a, b) => a[0] - b[0]);
  const out = new Array(cur.length).fill(-1), used = new Set();
  for (const [, i, j] of pairs) if (out[i] < 0 && !used.has(j)) { out[i] = j; used.add(j); }
  return out;
}

if (typeof window !== 'undefined') window.SHField = { planField, check, stage, intent, inRing, assign, bowlType, POS };
