/* Scoring Heroes: bowling actions for the 3D broadcast (our own keyframed motion, no outside data).

   Every bowler gets one action family that fits their style (fast, fast-medium, medium, off-spin, leg-spin) and keeps it for the
   whole match, so no two bowler types share one setup. The phases follow the coaching model of a delivery:
     run-up -> bound / gather -> back-foot contact (the "coil") -> front-foot contact -> release -> follow-through
   Action types at back-foot contact, as coaches describe them:
     side-on   back foot parallel to the crease, hips and shoulders point down the pitch, front arm up in front of the head
     chest-on  back foot points down the pitch, hips and chest face the batter, front arm beside the head
     mid-way   (semi-open) in between
     mixed     hips and shoulders do not line up at back-foot contact (shoulders more closed than the hips)
   Laws: the arm stays straight from shoulder level until the ball leaves the hand (MCC Law 21.3; the ICC allows up to 15 degrees),
   so from back-foot contact the bowling arm is driven at full reach. Front foot lands behind the popping crease (Law 21.5).

   The module only does maths: game.html turns the numbers into the rig pose (feet, pelvis, spine, arms).
   Angles: yaw/twist/lean/side in radians, for a right-arm bowler (S = +1); a left-armer mirrors them (S = -1).
   Arm wheel angle th: 0 = hand straight down, PI/2 = back toward the bowler's end, PI = straight up, 3PI/2 = forward to the batter,
   2PI = down again (follow-through). ph = angle out of the wheel plane (+ = out to that arm's side, - = across the body).
   r = hand distance from the shoulder as a share of arm length (1 = straight arm). */

// ---- the action families -------------------------------------------------------------------------------------------------------
// bd bound height (m), knee front-knee drive (m of foot lift), stride (m, back foot to front foot), slot arm angle out from vertical
// at release (0 = high arm, 0.9 = round arm), brace 1 = straight front leg at release, 0 = flexed
const BASE = {
  bd: 0.28, knee: 0.42, stride: 1.4, slot: 0.15, brace: 0.7, drop: 0.07,
  yawBF: -1.25, twistBF: 0, leanBF: -0.2, sideBF: -0.08,
  yawFF: -1.0, yawRel: -0.25, twistRel: 0.45, leanRel: 0.5, sideRel: 0.32,
  ftYaw: 0.38, ftLean: 0.85, ftTwist: 0.45, ft: 0.55, ftDrift: 0.0,
  rAhead: 0.22,
  gather: { th: -1.45, ph: -0.75, r: 0.38 },   // ball hand at the chin / chest in the gather
  armBF: { th: 0.55, ph: 0.12, r: 0.92 },      // arm hanging down and back at the coil
  armFF: { th: 2.55, ph: 0.05, r: 1 },         // rising behind as the front foot lands
  faG: { th: 4.55, ph: -0.35, r: 0.55 },        // front arm in the gather
  faBF: { th: 3.95, ph: -0.15, r: 0.97 },       // front arm high, pointing at the batter
  faFF: { th: 4.35, ph: -0.1, r: 0.95 },
  faRel: { th: 6.0, ph: 0.55, r: 0.55 },        // pulled down and tucked beside the ribs
  faFT: { th: 6.6, ph: 0.75, r: 0.6 },
  run: { v0: 1, a: 1, vm: 1, curve: 0, stutter: 0, walk: 0, hold: 0 }
};
const A = (o) => Object.assign({}, BASE, o, { run: Object.assign({}, BASE.run, o.run || {}) });
export const ACTIONS = {
  /* pace */
  fast_sideon:  A({ kind: 'fast', name: 'Side-on, high leap', bd: 0.36, knee: 0.52, stride: 1.45, slot: 0.12, yawBF: -1.42, leanBF: -0.26, sideRel: 0.38, run: { vm: 1.02 } }),
  fast_chest:   A({ kind: 'fast', name: 'Chest-on skiddy', bd: 0.22, knee: 0.36, stride: 1.3, slot: 0.3, yawBF: -0.48, yawFF: -0.4, leanBF: -0.12, sideRel: 0.22,
    faBF: { th: 3.3, ph: 0.2, r: 0.95 }, faFF: { th: 3.7, ph: 0.15, r: 0.92 }, brace: 0.45, run: { a: 1.08 } }),
  fast_sling:   A({ kind: 'fast', name: 'Slingy round-arm', bd: 0.27, knee: 0.4, slot: 0.95, yawBF: -1.2, twistBF: -0.25, leanBF: -0.1, sideBF: 0.05, sideRel: -0.06, leanRel: 0.42,
    armFF: { th: 2.2, ph: 0.35, r: 1 }, rAhead: 0.3, run: { curve: 1.2, vm: 0.98 } }),
  fast_mixed:   A({ kind: 'fast', name: 'Mixed action, big leap', bd: 0.42, knee: 0.6, stride: 1.55, slot: 0.2, yawBF: -0.62, twistBF: -0.55, leanBF: -0.34, leanRel: 0.6, ftLean: 0.95,
    run: { stutter: 1, v0: 0.6 } }),
  /* fast-medium */
  fmed_tall:    A({ kind: 'fastmed', name: 'High arm, upright', bd: 0.24, knee: 0.4, stride: 1.3, slot: 0.05, yawBF: -1.05, sideRel: 0.42, leanRel: 0.42, brace: 0.9 }),
  fmed_open:    A({ kind: 'fastmed', name: 'Open-chested skiddy', bd: 0.18, knee: 0.32, stride: 1.25, slot: 0.36, yawBF: -0.5, yawFF: -0.42, sideRel: 0.2,
    faBF: { th: 3.4, ph: 0.25, r: 0.9 }, faFF: { th: 3.8, ph: 0.2, r: 0.88 }, brace: 0.4, run: { curve: -0.6 } }),
  fmed_semi:    A({ kind: 'fastmed', name: 'Semi-open, busy', bd: 0.25, knee: 0.38, stride: 1.3, slot: 0.2, yawBF: -0.82, twistBF: -0.25, run: { stutter: 1, a: 1.1 } }),
  /* medium */
  med_front:    A({ kind: 'medium', name: 'Front-on wobble seam', bd: 0.14, knee: 0.3, stride: 1.12, slot: 0.2, yawBF: -0.52, yawFF: -0.45, leanBF: -0.08, sideRel: 0.22, leanRel: 0.4,
    faBF: { th: 3.4, ph: 0.2, r: 0.9 }, ftLean: 0.65, ft: 0.48 }),
  med_side:     A({ kind: 'medium', name: 'Side-on nibbler', bd: 0.17, knee: 0.34, stride: 1.18, slot: 0.1, yawBF: -1.12, leanBF: -0.12, sideRel: 0.3, ft: 0.48 }),
  med_skip:     A({ kind: 'medium', name: 'Skippy gather', bd: 0.2, knee: 0.42, stride: 1.15, slot: 0.18, yawBF: -0.9, gather: { th: -1.6, ph: -0.85, r: 0.33 },
    faG: { th: 4.7, ph: -0.6, r: 0.42 }, run: { hold: 1, walk: 0.4 }, ft: 0.48 }),
  /* finger spin (off-break, left-arm orthodox) */
  off_classic:  A({ kind: 'off', name: 'Classic tall off-spin', bd: 0.12, knee: 0.36, stride: 1.0, slot: 0.05, yawBF: -1.05, yawFF: -0.95, yawRel: -0.1, leanBF: -0.08, sideBF: 0,
    twistRel: 0.55, leanRel: 0.4, sideRel: 0.28, ftYaw: 0.95, ftLean: 0.55, ftTwist: 0.6, ft: 0.48, rAhead: 0.18, drop: 0.04,
    gather: { th: -1.55, ph: -0.8, r: 0.34 }, faBF: { th: 3.85, ph: -0.2, r: 0.98 }, run: { walk: 1, hold: 1 } }),
  off_flat:     A({ kind: 'off', name: 'Flat, quick off-spin', bd: 0.08, knee: 0.28, stride: 0.95, slot: 0.36, yawBF: -0.72, yawFF: -0.6, yawRel: -0.05, leanBF: -0.04, twistRel: 0.5,
    leanRel: 0.45, sideRel: 0.15, ftYaw: 0.72, ftLean: 0.55, ft: 0.42, drop: 0.05, run: { walk: 0.5, a: 1.1 } }),
  off_loop:     A({ kind: 'off', name: 'Loopy, front arm high', bd: 0.16, knee: 0.4, stride: 1.02, slot: 0.0, yawBF: -1.2, yawFF: -1.05, leanBF: -0.14, twistRel: 0.62, leanRel: 0.38,
    sideRel: 0.36, ftYaw: 1.0, ftLean: 0.5, ft: 0.5, faBF: { th: 3.6, ph: -0.25, r: 1 }, faFF: { th: 4.05, ph: -0.2, r: 1 }, drop: 0.04, run: { walk: 1, hold: 1, curve: 0.5 } }),
  /* wrist spin (leg-break, left-arm wrist spin) */
  leg_bouncy:   A({ kind: 'leg', name: 'Bouncy side-on leg-spin', bd: 0.18, knee: 0.4, stride: 1.0, slot: 0.25, yawBF: -1.42, yawFF: -1.25, yawRel: -0.2, leanBF: -0.12, twistBF: -0.1,
    twistRel: 0.72, leanRel: 0.42, sideRel: 0.22, ftYaw: 0.78, ftLean: 0.6, ftTwist: 0.7, ft: 0.5, drop: 0.06, gather: { th: -1.5, ph: -0.8, r: 0.36 }, run: { walk: 0.6, hold: 1 } }),
  leg_short:    A({ kind: 'leg', name: 'Short walk-in, crouched', bd: 0.1, knee: 0.3, stride: 0.92, slot: 0.36, yawBF: -1.1, yawFF: -0.95, yawRel: -0.12, leanBF: 0.04, twistRel: 0.62,
    leanRel: 0.5, sideRel: 0.14, ftYaw: 0.7, ftLean: 0.65, ft: 0.45, drop: 0.09, brace: 0.35, run: { walk: 1, hold: 1, vm: 0.92 } }),
  leg_leap:     A({ kind: 'leg', name: 'Leaping tall leg-spin', bd: 0.22, knee: 0.46, stride: 1.05, slot: 0.15, yawBF: -1.3, yawFF: -1.15, leanBF: -0.16, twistRel: 0.68, leanRel: 0.4,
    sideRel: 0.3, ftYaw: 0.85, ftLean: 0.55, ft: 0.5, faBF: { th: 3.7, ph: -0.2, r: 1 }, drop: 0.05, run: { walk: 0.3, curve: -0.5 } })
};
export const FAMILIES = {};
for (const [id, a] of Object.entries(ACTIONS)) (FAMILIES[a.kind] = FAMILIES[a.kind] || []).push(id);

/* one action per bowler, picked from their name so it never changes during a match; small personal differences on top */
export function pickAction(kind, h) {
  const list = FAMILIES[kind] || FAMILIES.fastmed, id = list[h % list.length];
  const r = (i) => ((Math.imul(h ^ (i * 2654435761), 1597334677) >>> 0) % 1000) / 1000, j = (i, m) => 1 + (r(i) * 2 - 1) * m;
  const a = ACTIONS[id], P = JSON.parse(JSON.stringify(a));
  P.id = id; P.bd = a.bd * j(1, 0.12); P.knee = a.knee * j(2, 0.12); P.stride = a.stride * j(3, 0.06); P.slot = Math.max(0, a.slot + (r(4) * 2 - 1) * 0.06);
  P.yawBF = a.yawBF * j(5, 0.06); P.leanRel = a.leanRel * j(6, 0.1); P.sideRel = a.sideRel * j(7, 0.15); P.ftYaw = a.ftYaw * j(8, 0.1);
  return P;
}

// ---- monotone cubic through keys [[s, v], ...] (no overshoot, smooth through each key, so the body never stops dead at a key) ----
function mono(keys, s) {
  const n = keys.length; if (s <= keys[0][0]) return keys[0][1]; if (s >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0; while (i < n - 2 && s > keys[i + 1][0]) i++;
  const sl = (k) => (keys[k + 1][1] - keys[k][1]) / Math.max(1e-6, keys[k + 1][0] - keys[k][0]);
  const tan = (k) => { if (k === 0) return sl(0); if (k === n - 1) return sl(n - 2); const a = sl(k - 1), b = sl(k); return a * b <= 0 ? 0 : (2 * a * b) / (a + b); };
  const x0 = keys[i][0], x1 = keys[i + 1][0], h = x1 - x0, u = (s - x0) / h, y0 = keys[i][1], y1 = keys[i + 1][1], m0 = tan(i) * h, m1 = tan(i + 1) * h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * m1;
}
const arm = (keys, s) => ({ th: mono(keys.map((k) => [k[0], k[1].th]), s), ph: mono(keys.map((k) => [k[0], k[1].ph]), s), r: mono(keys.map((k) => [k[0], k[1].r]), s) });
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* The plan for one ball. g = {S side (+1 right-arm, -1 left-arm), LX lane x, zg pelvis z when the run-up ends, zFF front-foot z,
   act seconds from the end of the run-up to release, vm run-up speed at the end, H standing pelvis height}.
   Returns times in seconds from the end of the run-up: tBF back-foot contact, tFF front-foot contact, tR release, tE end of follow-through.
   The front foot is down at least 0.15 s before release, so it is planted (not still landing) through the last part of the delivery stride. */
export function plan(P, g) {
  const act = g.act, zFF = g.zFF, zBF = zFF - P.stride, zRel = zFF + 0.05;
  const sBF = clamp((zBF + 0.12 - g.zg) / Math.max(0.5, g.vm * act), 0.28, Math.max(0.28, Math.min(0.72, (act - 0.23) / act))), tBF = sBF * act, tFF = Math.max(tBF + 0.08, Math.min(tBF + (act - tBF) * 0.62, act - 0.15)), tR = act, tE = act + P.ft;
  const H = g.H || 0.92, S = g.S, k = P.ft / 0.55, ft2 = 0.62 * k + (P.ft - 0.3 * k) * Math.max(1.2, Math.min(4.2, (g.ftv || 3) * 0.75));
  /* follow-through: carried on by the momentum, two strides (back leg through, then front), slowing down */
  const keys = {
    z: [[0, g.zg], [tBF, zBF + 0.12], [tFF, zFF - 0.28], [tR, zRel], [tR + 0.3 * k, zFF + 0.62 * k], [tE, zFF + ft2]],
    y: [[0, H], [tBF * 0.5, H + P.bd], [tBF, H - P.drop], [tFF, H - P.drop * (1.3 - P.brace)], [tR, H - 0.02 - (1 - P.brace) * 0.06], [tR + 0.15, H - 0.08 - P.ftLean * 0.08], [tE, H - 0.05]],
    yaw: [[0, 0], [tBF * 0.55, P.yawBF * 0.7], [tBF, P.yawBF], [tFF, P.yawFF], [tR, P.yawRel], [tR + 0.2, P.ftYaw * 0.85], [tE, P.ftYaw]],
    twist: [[0, 0], [tBF, P.twistBF], [tFF, P.twistBF * 0.5], [tR, P.twistRel], [tR + 0.15, P.ftTwist], [tE, P.ftTwist * 0.4]],
    lean: [[0, -0.04], [tBF, P.leanBF], [tFF, P.leanBF * 0.3], [tR, P.leanRel], [tR + 0.18, P.ftLean], [tE, P.ftLean * 0.45]],
    side: [[0, 0], [tBF, P.sideBF], [tFF, P.sideBF * 0.4 + P.sideRel * 0.25], [tR, P.sideRel], [tR + 0.18, P.sideRel * 0.7], [tE, 0.05]],
    arm: [[0, { th: -0.6, ph: -0.3, r: 0.7 }], [tBF * 0.55, P.gather], [tBF, P.armBF], [tFF, P.armFF], [tR, { th: Math.PI + P.rAhead, ph: 0, r: 1 }],
      [tR + 0.12, { th: 2 * Math.PI - 0.3, ph: -0.45, r: 0.98 }], [tR + 0.28, { th: 2 * Math.PI + 0.25, ph: -0.95, r: 0.9 }], [tE, { th: 2 * Math.PI + 0.1, ph: -0.6, r: 0.75 }]],
    fa: [[0, { th: 2 * Math.PI + 0.35, ph: 0.25, r: 0.75 }], [tBF * 0.55, P.faG], [tBF, P.faBF], [tFF, P.faFF], [tR, P.faRel], [tE, P.faFT]]
  };
  return { P, g, S, tBF, tFF, tR, tE, zBF, zFF, zRel, keys, H, st1: zFF + 0.85 * k, st2: zFF + 1.55 * k, st3: zFF + ft2 + 0.35 };
}

/* pose at time t (seconds from the end of the run-up). Feet: b = back (bowling-arm side), f = front. x is world x, z world z. */
export function pose(pl, t) {
  const { P, g, S, tBF, tFF, tR, tE, zBF, zFF, keys: K } = pl, LX = g.LX, zg = g.zg, kf = P.ft / 0.55;
  t = clamp(t, 0, tE);
  // back foot: swings forward through the bound, lands at the coil, stays planted, then is dragged through after release
  let bz, bl, bx = LX + 0.05 * S;
  if (t < tBF) { const u = t / tBF; bz = (zg - 0.45) + (zBF - (zg - 0.45)) * (u * u * (3 - 2 * u)); bl = (0.12 + P.bd * 0.55) * Math.sin(Math.PI * u); }
  else if (t < tR + 0.04) { bz = zBF; bl = 0; }
  else { const u = clamp((t - tR - 0.04) / (0.3 * kf), 0, 1), e = u * u * (3 - 2 * u); bz = zBF + (pl.st1 - zBF) * e; bl = 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.08)); bx = LX + (0.05 + 0.3 * e) * S;
    if (t > tR + 0.04 + 0.3 * kf + 0.12 * kf) { const u2 = clamp((t - tR - 0.46 * kf) / (0.24 * kf), 0, 1), e2 = u2 * u2 * (3 - 2 * u2); bz = pl.st1 + (pl.st3 - pl.st1) * e2; bl = 0.22 * Math.sin(Math.PI * u2); } }
  // front foot: pushes off, the knee drives up through the bound, lands just behind the popping crease, stays planted
  let fz, fl, fx = LX - 0.15 * S;
  const t0 = tBF * 0.22;
  if (t < t0) { fz = zg - 0.05; fl = 0; }
  else if (t < tFF) { const u = (t - t0) / (tFF - t0), e = u * u * (3 - 2 * u); fz = (zg - 0.05) + (zFF - (zg - 0.05)) * e; fl = P.knee * Math.sin(Math.PI * Math.pow(u, 0.8)); }
  else { fz = zFF; fl = 0; }
  if (t > tR + 0.2 * kf) { const u = clamp((t - tR - 0.2 * kf) / (0.28 * kf), 0, 1), e = u * u * (3 - 2 * u); fl = 0.22 * Math.sin(Math.PI * u); fz = zFF + (pl.st2 - zFF) * e; }   // next running stride
  // in the air during the bound: both feet come up with the body; the front knee drives up, the back heel kicks up behind
  const rise = Math.max(0, mono(K.y, t) - pl.H);
  if (t < tBF) { bl += rise * 0.85; } if (t < tFF && t > t0) { fl += rise * 0.9; }
  const ftDrift = t > tR ? clamp((t - tR) / P.ft, 0, 1) : 0;
  const px = LX + (t < tR ? -0.05 * S * (t / tR) : (-0.05 + 0.5 * ftDrift * ftDrift) * S);   // veers off to the side after release (Law 41.14: off the protected area)
  return {
    pelvis: [px, mono(K.y, t), mono(K.z, t)], yaw: mono(K.yaw, t) * S, twist: mono(K.twist, t) * S, lean: mono(K.lean, t), side: mono(K.side, t) * S,
    back: [bx + (bx - LX) * 0 + ftDrift * 0.4 * S, bz, bl], front: [fx + ftDrift * 0.45 * S, fz, fl],
    arm: arm(K.arm, t), fa: arm(K.fa, t), slot: P.slot,
    phase: t < tBF ? 'bound' : t < tFF ? 'coil' : t < tR ? 'drive' : 'follow'
  };
}

/* hand position for a wheel angle: world vector from the shoulder (x, y, z), arm length L.
   out = +1 for the bowling arm (wheel tilts out by the slot), -1-side handled by S */
export function handVec(a, L, S, isBowl, slot) {
  const outX = isBowl ? -S : S, tl = isBowl ? slot : 0;
  const ux = Math.sin(tl) * outX, uy = Math.cos(tl);        // the wheel's "up", tilted out for a lower arm slot
  let x = -Math.cos(a.th) * ux, y = -Math.cos(a.th) * uy, z = -Math.sin(a.th);
  const c = Math.cos(a.ph), s = Math.sin(a.ph);
  x = x * c + outX * s; y = y * c; z = z * c;
  const n = Math.hypot(x, y, z) || 1, k = (a.r * L) / n;
  return [x * k, y * k, z * k];
}
