/* SH Motion: turns body landmarks read from a phone video (MediaPipe Pose, 33 points per frame) into a skeleton animation
   that any of the app's 3D bodies can play (Rocketbox / mixamo-named rigs and the clip library's DEF- rig).
   The same stored landmarks are solved for whichever skeleton a page uses, so one recorded action works for every body and every sport.
   Units: metres. Landmark frames are stored as flat arrays [x0,y0,z0, x1,y1,z1, ...] already in three.js axes (x right, y up, z toward the camera).
   Own code; uses only three.js (MIT). */

export const LM = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lPi: 17, rPi: 18, lIn: 19, rIn: 20, lTh: 21, rTh: 22,
  lHip: 23, rHip: 24, lKn: 25, rKn: 26, lAn: 27, rAn: 28, lHe: 29, rHe: 30, lFi: 31, rFi: 32 };
const N = 33;
// left/right partner of every landmark (for mirroring a left-armer's action into a right-armer's and back)
const MIRROR = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21, 24, 23, 26, 25, 28, 27, 30, 29, 32, 31];

/* MediaPipe world landmarks use image axes (x right, y down, z away from the camera) with the hip midpoint as origin.
   three.js: y up, z toward the camera, so (x, -y, -z): a 180° turn about x, handedness kept. */
export function fromMediaPipe(world) { const f = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const p = world[i] || { x: 0, y: 0, z: 0 }; f[i * 3] = p.x; f[i * 3 + 1] = -p.y; f[i * 3 + 2] = -p.z; } return f; }

// One Euro filter (Casiez et al. 2012): smooths jitter when the body is still, follows quickly when it moves fast (a bowling arm)
function oneEuro(series, fps, minCut = 1.6, beta = 0.6, dCut = 1.0) {
  const a = c => { const te = 1 / fps, r = 2 * Math.PI * c * te; return r / (r + 1); };
  const out = new Float32Array(series.length); let xp = series[0], dxp = 0; out[0] = xp;
  for (let i = 1; i < series.length; i++) { const x = series[i], dx = (x - xp) * fps, ad = a(dCut); const edx = ad * dx + (1 - ad) * dxp; const cut = minCut + beta * Math.abs(edx), ax = a(cut);
    const v = ax * x + (1 - ax) * xp; out[i] = v; xp = v; dxp = edx; }
  return out;
}
/* clean a whole take: frames with no person found are filled from their neighbours, then every coordinate is smoothed forward and backward
   (two passes cancel the filter's lag, so the release point does not drift late) */
export function cleanFrames(frames, fps) {
  const n = frames.length; if (!n) return frames; const ok = frames.map(f => !!f);
  const first = ok.indexOf(true); if (first < 0) return [];
  const filled = frames.slice();
  for (let i = 0; i < n; i++) if (!ok[i]) { let a = i - 1; while (a >= 0 && !ok[a]) a--; let b = i + 1; while (b < n && !ok[b]) b++;
    if (a < 0) filled[i] = frames[b]; else if (b >= n) filled[i] = frames[a]; else { const t = (i - a) / (b - a), A = frames[a], B = frames[b], f = new Float32Array(N * 3); for (let k = 0; k < N * 3; k++) f[k] = A[k] + (B[k] - A[k]) * t; filled[i] = f; } }
  const out = filled.map(() => new Float32Array(N * 3)), col = new Float32Array(n);
  for (let k = 0; k < N * 3; k++) { for (let i = 0; i < n; i++) col[i] = filled[i][k]; const f1 = oneEuro(col, fps); const rev = f1.slice().reverse(); const f2 = oneEuro(rev, fps).reverse(); for (let i = 0; i < n; i++) out[i][k] = f2[i]; }
  return out;
}
export function mirrorFrame(f) { const m = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const j = MIRROR[i]; m[i * 3] = -f[j * 3]; m[i * 3 + 1] = f[j * 3 + 1]; m[i * 3 + 2] = f[j * 3 + 2]; } return m; }

// quantised storage: millimetres as integers (a 4 s take at 30 fps is ~40 KB of JSON)
export function pack(frames) { return frames.map(f => Array.from(f, v => Math.round(v * 1000))); }
export function unpack(rows) { return rows.map(r => Float32Array.from(r, v => v / 1000)); }

const P = (f, i, V) => V.set(f[i * 3], f[i * 3 + 1], f[i * 3 + 2]);
const nrm = s => String(s || '').toLowerCase().replace(/mixamorig\d*|[:_.\s-]/g, '');
// semantic bone -> names it has in the app's rigs (Rocketbox/mixamo style and the clip library's DEF- rig)
function aliases() { const A = { hips: ['hips', 'defhips'], spine: ['spine', 'defspine001'], spine1: ['spine1', 'defspine002'], spine2: ['spine2', 'defspine003'], neck: ['neck', 'defneck'], head: ['head', 'defhead'] };
  for (const [S, s] of [['left', 'l'], ['right', 'r']]) Object.assign(A, { [s + 'Arm']: [S + 'arm', 'defupperarm' + s], [s + 'Fore']: [S + 'forearm', 'defforearm' + s], [s + 'Hand']: [S + 'hand', 'defhand' + s],
    [s + 'Index']: [S + 'handindex1', 'deffindex01' + s], [s + 'Pinky']: [S + 'handpinky1', 'deffpinky01' + s], [s + 'Middle']: [S + 'handmiddle1', 'deffmiddle01' + s],
    [s + 'Up']: [S + 'upleg', 'defthigh' + s], [s + 'Leg']: [S + 'leg', 'defshin' + s], [s + 'Foot']: [S + 'foot', 'deffoot' + s], [s + 'Toe']: [S + 'toebase', 'deftoe' + s] });
  return A; }

/* Make a solver for one skeleton. The skeleton must be in a T-pose (or its bind pose with arms out) when this is called:
   that pose is the "rest" every frame is measured from. root = the loaded scene / object that holds the bones. */
export function makeSolver(THREE, root) {
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
  root.updateMatrixWorld(true);
  const byName = {}; root.traverse(o => { if (o.isBone || o.type === 'Bone' || o.isObject3D) { const k = nrm(o.name); if (k && !byName[k]) byName[k] = o; } });
  const B = {}; for (const [k, names] of Object.entries(aliases())) { for (const n of names) if (byName[n]) { B[k] = byName[n]; break; } }
  for (const need of ['hips', 'lArm', 'rArm', 'lFore', 'rFore', 'lUp', 'rUp', 'lLeg', 'rLeg']) if (!B[need]) throw new Error('skeleton has no ' + need + ' bone');
  const wp = o => o.getWorldPosition(V()), wq = o => o.getWorldQuaternion(Q());
  const rest = {}; for (const [k, b] of Object.entries(B)) rest[k] = { p: wp(b), q: wq(b), lq: b.quaternion.clone(), lp: b.position.clone() };
  const child = (a, b) => rest[b] ? rest[b].p.clone().sub(rest[a].p) : null;
  const up = new THREE.Vector3(0, 1, 0);
  const L0 = rest.lUp.p.clone().sub(rest.rUp.p).normalize();                 // character's own left (hips)
  const S0 = rest.lArm.p.clone().sub(rest.rArm.p).normalize();               // shoulders
  const top = B.neck ? rest.neck.p : rest.lArm.p.clone().add(rest.rArm.p).multiplyScalar(0.5);
  const U0 = top.clone().sub(rest.hips.p).normalize();
  const F0 = V().crossVectors(L0, up).normalize();                           // the way the body faces at rest
  const hipY0 = rest.hips.p.y - Math.min(rest.lFoot ? rest.lFoot.p.y : rest.lLeg.p.y - 0.45, rest.rFoot ? rest.rFoot.p.y : rest.rLeg.p.y - 0.45) + 0.08;  // hips above the ground (foot joint ~8 cm up)
  const groundY = rest.hips.p.y - hipY0;
  // rest directions of the limbs and the way each elbow / knee bends (elbows forward, knees backward)
  const R0 = {}; for (const s of ['l', 'r']) {
    R0[s + 'Arm'] = { a: child(s + 'Arm', s + 'Fore').normalize(), b: F0.clone() };
    R0[s + 'Fore'] = { a: child(s + 'Fore', s + 'Hand') ? child(s + 'Fore', s + 'Hand').normalize() : child(s + 'Arm', s + 'Fore').normalize(), b: F0.clone() };
    R0[s + 'Up'] = { a: child(s + 'Up', s + 'Leg').normalize(), b: F0.clone().negate() };
    R0[s + 'Leg'] = { a: (child(s + 'Leg', s + 'Foot') || V().set(0, -1, 0)).normalize(), b: F0.clone().negate() };
    if (B[s + 'Hand'] && (B[s + 'Middle'] || B[s + 'Index'])) { const tip = (rest[s + 'Middle'] || rest[s + 'Index']).p; const lat = B[s + 'Index'] && B[s + 'Pinky'] ? rest[s + 'Pinky'].p.clone().sub(rest[s + 'Index'].p) : null;
      if (lat) R0[s + 'Hand'] = { a: tip.clone().sub(rest[s + 'Hand'].p).normalize(), b: lat.normalize() }; }
    if (B[s + 'Foot'] && B[s + 'Toe']) R0[s + 'Foot'] = { a: child(s + 'Foot', s + 'Toe').normalize(), b: (rest[s + 'Leg'].p.clone().sub(rest[s + 'Foot'].p)).normalize() };
  }
  // orthonormal frame from a main and a helper direction -> matrix; R = M(target) * M(rest)^T
  const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
  const basis = (m, a, b) => { const x = a.clone().normalize(), z = V().crossVectors(x, b).normalize(), y = V().crossVectors(z, x); if (!isFinite(z.x) || z.lengthSq() < 1e-8) return false; m.makeBasis(x, y, z); return true; };
  const frameRot = (a, b, a0, b0) => { if (!basis(_m1, a, b) || !basis(_m2, a0, b0)) return null; return Q().setFromRotationMatrix(_m1.multiply(_m2.transpose())); };
  const setWorld = (bone, q) => { const pw = bone.parent ? bone.parent.getWorldQuaternion(Q()) : Q(); bone.quaternion.copy(pw.invert().multiply(q)); bone.updateMatrixWorld(true); };
  const delta = k => wq(B[k]).multiply(rest[k].q.clone().invert());          // how far a bone has turned from rest, in world terms
  const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  const NOSE_DROP = 0.3;
  const isAnc = (a, o) => { for (let x = o && o.parent; x; x = x.parent) if (x === a) return true; return false; };
  const SPINE = ['spine', 'spine1', 'spine2'].filter(k => B[k]);
  const legCarrier = Object.fromEntries(SPINE.map(k => [k, isAnc(B[k], B.lUp) || isAnc(B[k], B.rUp)]));
  const neckCarriesArms = !!B.neck && (isAnc(B.neck, B.lArm) || isAnc(B.neck, B.rArm));   // the nose sits ~17° below the ear line when the head is level

  function reset() { for (const [k, b] of Object.entries(B)) { b.quaternion.copy(rest[k].lq); b.position.copy(rest[k].lp); } root.updateMatrixWorld(true); }

  /* pose the skeleton from one frame of landmarks. o.hipY: hips height above the ground in metres (body scale), o.dx/o.dz: travel */
  function solve(f, o = {}) {
    reset(); const p = i => P(f, i, V());
    const hipM = p(LM.lHip).add(p(LM.rHip)).multiplyScalar(0.5), shM = p(LM.lSh).add(p(LM.rSh)).multiplyScalar(0.5);
    const U = shM.clone().sub(hipM);
    // hips and chest: turned by the hip line and the shoulder line; the spine bones share the twist between them
    const qh = frameRot(p(LM.lHip).sub(p(LM.rHip)), U, L0, U0) || Q(); setWorld(B.hips, qh.clone().multiply(rest.hips.q));
    const qc = frameRot(p(LM.lSh).sub(p(LM.rSh)), U, S0, U0) || qh;
    // spine bones that carry the legs (some rigs hang the thighs on the first spine bone) turn with the hips; the rest share the twist up to the chest
    const sp = SPINE.filter(k => !legCarrier[k]);
    for (const k of SPINE) if (legCarrier[k]) setWorld(B[k], qh.clone().multiply(rest[k].q));
    sp.forEach((k, i) => { const t = (i + 1) / sp.length, q = qh.clone().slerp(qc, t); setWorld(B[k], q.multiply(rest[k].q)); });
    if (B.head) { const ears = p(LM.lEar).sub(p(LM.rEar)), earM = p(LM.lEar).add(p(LM.rEar)).multiplyScalar(0.5), fw = p(LM.nose).sub(earM);
      const f0 = F0.clone().multiplyScalar(Math.cos(NOSE_DROP)).addScaledVector(U0, -Math.sin(NOSE_DROP));
      let qd = frameRot(ears, fw, S0, f0) || qc;
      // keep the head within a natural range of the chest (a bad ear reading must not snap the neck)
      const rel = qc.clone().invert().multiply(qd), ang = 2 * Math.acos(Math.min(1, Math.abs(rel.w))); if (ang > 1.4) qd = qc.clone().slerp(qd, 1.4 / ang);
      if (B.neck) setWorld(B.neck, (neckCarriesArms ? qc.clone() : qc.clone().slerp(qd, 0.4)).multiply(rest.neck.q));
      setWorld(B.head, qd.clone().multiply(rest.head.q)); }
    // arms and legs: main direction from the joints, the bend plane from the next joint; a nearly straight limb keeps the twist it gets from the body
    const limb = (s, up, lo, A, Bj, C, parentKey) => {
      const a = p(Bj).sub(p(A)), c = p(C).sub(p(Bj)); const an = a.clone().normalize(), cn = c.clone().normalize();
      const perp = cn.clone().addScaledVector(an, -cn.dot(an)), bend = perp.length();
      const carried = R0[up].b.clone().applyQuaternion(delta(parentKey)); carried.addScaledVector(an, -carried.dot(an)).normalize();
      const w = sm(0.10, 0.35, bend); const b = carried.multiplyScalar(1 - w).addScaledVector(perp.normalize(), w);
      if (b.lengthSq() < 1e-6) b.copy(carried);
      const q1 = frameRot(an, b, R0[up].a, R0[up].b); if (q1) setWorld(B[up], q1.multiply(rest[up].q));
      const b2 = b.clone().addScaledVector(cn, -b.dot(cn)); const q2 = frameRot(cn, b2.lengthSq() > 1e-6 ? b2 : b, R0[lo].a, R0[lo].b); if (q2) setWorld(B[lo], q2.multiply(rest[lo].q));
    };
    const armParent = neckCarriesArms ? 'neck' : sp.length ? sp[sp.length - 1] : 'hips';
    limb('l', 'lArm', 'lFore', LM.lSh, LM.lEl, LM.lWr, armParent); limb('r', 'rArm', 'rFore', LM.rSh, LM.rEl, LM.rWr, armParent);
    limb('l', 'lUp', 'lLeg', LM.lHip, LM.lKn, LM.lAn, 'hips'); limb('r', 'rUp', 'rLeg', LM.rHip, LM.rKn, LM.rAn, 'hips');
    for (const s of ['l', 'r']) {
      if (R0[s + 'Hand']) { const wr = p(s === 'l' ? LM.lWr : LM.rWr), ix = p(s === 'l' ? LM.lIn : LM.rIn), pk = p(s === 'l' ? LM.lPi : LM.rPi);
        const a = ix.clone().add(pk).multiplyScalar(0.5).sub(wr), lat = pk.clone().sub(ix);
        const q = frameRot(a, lat, R0[s + 'Hand'].a, R0[s + 'Hand'].b); if (q && a.length() > 0.02 && lat.length() > 0.01) {
          // wrists bend ~80° at most: limit the hand against the forearm so a misread finger never folds it backwards
          const want = q.multiply(rest[s + 'Hand'].q), fq = wq(B[s + 'Fore']).multiply(rest[s + 'Fore'].q.clone().invert()).multiply(rest[s + 'Hand'].q);
          const rel = fq.clone().invert().multiply(want), ang = 2 * Math.acos(Math.min(1, Math.abs(rel.w))); setWorld(B[s + 'Hand'], ang > 1.4 ? fq.slerp(want, 1.4 / ang) : want); } }
      if (R0[s + 'Foot']) { const an = p(s === 'l' ? LM.lAn : LM.rAn), fi = p(s === 'l' ? LM.lFi : LM.rFi), kn = p(s === 'l' ? LM.lKn : LM.rKn);
        const q = frameRot(fi.clone().sub(an), kn.clone().sub(an), R0[s + 'Foot'].a, R0[s + 'Foot'].b); if (q) setWorld(B[s + 'Foot'], q.multiply(rest[s + 'Foot'].q)); }
    }
    // hips height (feet kept on the ground) and travel
    if (o.hipY != null || o.dx || o.dz) { const w = rest.hips.p.clone(); if (o.hipY != null) w.y = groundY + o.hipY * (hipY0 / (o.legRef || hipY0)); w.x += o.dx || 0; w.z += o.dz || 0;
      if (B.hips.parent) B.hips.parent.worldToLocal(w); B.hips.position.copy(w); B.hips.updateMatrixWorld(true); }
    return true;
  }
  return { bones: B, rest, F0, L0, U0, hipY0, solve, reset };
}

/* per-take preparation shared by every skeleton: smoothing, mirroring, facing and ground contact.
   take = { fps, frames:[Float32Array], root:[[dx,dy]] (metres in the picture plane, optional) }
   o.mirror: play a left-armer's action as a right-armer (and back); o.travel: keep the run across the ground. */
export function prepare(THREE, take, o = {}) {
  let frames = take.frames.map(f => f instanceof Float32Array ? f : Float32Array.from(f));
  if (o.mirror) frames = frames.map(mirrorFrame);
  const V = () => new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const pt = (f, i) => V().set(f[i * 3], f[i * 3 + 1], f[i * 3 + 2]);
  // facing: averaged hip/shoulder facing over the chosen part of the take (default the whole take), turned to face forward (+z)
  const a = Math.max(0, o.faceFrom ?? 0), b = Math.min(frames.length, o.faceTo ?? frames.length);
  const acc = V(); for (let i = a; i < b; i++) { const f = frames[i]; const L = pt(f, LM.lHip).sub(pt(f, LM.rHip)).add(pt(f, LM.lSh).sub(pt(f, LM.rSh))); L.y = 0; if (L.lengthSq() > 1e-6) acc.add(V().crossVectors(L.normalize(), up)); }
  const yaw = o.yaw != null && isFinite(o.yaw) ? (o.mirror ? -o.yaw : o.yaw) : acc.lengthSq() > 1e-6 ? Math.atan2(acc.x, acc.z) : 0, rq = new THREE.Quaternion().setFromAxisAngle(up, -yaw);
  frames = frames.map(f => { const g = new Float32Array(f.length); for (let i = 0; i < N; i++) { const v = pt(f, i).applyQuaternion(rq); g[i * 3] = v.x; g[i * 3 + 1] = v.y; g[i * 3 + 2] = v.z; } return g; });
  // ground: lowest foot point under the hips each frame; the standing height is the 90th percentile (a jump lifts it, a crouch lowers it)
  const lowY = f => Math.min(...[LM.lAn, LM.rAn, LM.lHe, LM.rHe, LM.lFi, LM.rFi].map(i => f[i * 3 + 1]));
  const hipY = frames.map(f => -lowY(f)); const srt = hipY.slice().sort((x, y) => x - y); const legRef = srt[Math.floor(srt.length * 0.9)] || 0.9;
  let travel = null; if (o.travel && take.root && take.root.length === take.frames.length) { travel = take.root.map(r => { const v = V().set((o.mirror ? -1 : 1) * r[0], 0, 0).applyQuaternion(rq); return [v.x - 0, v.z]; });
    const x0 = travel[0][0], z0 = travel[0][1]; travel = travel.map(([x, z]) => [x - x0, z - z0]); }
  return { fps: take.fps, frames, hipY, legRef, travel, yaw };
}

/* bake a prepared take into an AnimationClip for one skeleton (made by makeSolver). Tracks use the bones' own names. */
export function bake(THREE, solver, prep, name, o = {}) {
  const keys = Object.keys(solver.bones), n = prep.frames.length, times = new Float32Array(n);
  const qv = Object.fromEntries(keys.map(k => [k, new Float32Array(n * 4)])), pv = new Float32Array(n * 3);
  const prev = {}; const from = o.from || 0, to = Math.min(n, o.to || n);
  for (let i = 0; i < n; i++) times[i] = i / prep.fps;
  for (let i = 0; i < n; i++) {
    const tr = prep.travel && o.travel !== false ? prep.travel[i] : null;
    solver.solve(prep.frames[i], { hipY: prep.hipY[i], legRef: prep.legRef, dx: tr ? tr[0] : 0, dz: tr ? tr[1] : 0 });
    for (const k of keys) { const q = solver.bones[k].quaternion; if (prev[k] && prev[k].dot(q) < 0) { q.x = -q.x; q.y = -q.y; q.z = -q.z; q.w = -q.w; } prev[k] = q.clone(); q.toArray(qv[k], i * 4); }
    solver.bones.hips.position.toArray(pv, i * 3);
  }
  solver.reset();
  const cut = (arr, w) => arr.slice(from * w, to * w), tt = Float32Array.from(times.slice(from, to), t => t - from / prep.fps);
  const tracks = keys.map(k => new THREE.QuaternionKeyframeTrack(solver.bones[k].name + '.quaternion', tt, cut(qv[k], 4)));
  tracks.push(new THREE.VectorKeyframeTrack(solver.bones.hips.name + '.position', tt, cut(pv, 3)));
  return new THREE.AnimationClip(name, tt.length ? tt[tt.length - 1] : 0, tracks);
}

/* key moments read from the landmarks (frames already prepared: y up, facing +z).
   Bowling: release = bowling hand at its highest. Batting / throwing: the hand at its fastest.
   elbowExt: the ICC test window (bowling arm passes the horizontal on the way up -> release), elbow straightening in degrees. */
export function analyse(prep, kind, arm = 'right') {
  const f = prep.frames, n = f.length, s = arm === 'left' ? 'l' : 'r';
  const Sh = LM[s + 'Sh'], El = LM[s + 'El'], Wr = LM[s + 'Wr'];
  const g = (fr, i) => [fr[i * 3], fr[i * 3 + 1], fr[i * 3 + 2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = v => Math.hypot(v[0], v[1], v[2]);
  const elbow = fr => { const u = sub(g(fr, El), g(fr, Sh)), l = sub(g(fr, Wr), g(fr, El)); const c = (u[0] * l[0] + u[1] * l[1] + u[2] * l[2]) / (len(u) * len(l) || 1); return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; };   // flexion: 0 = straight
  const speed = []; for (let i = 0; i < n; i++) { const a = g(f[Math.max(0, i - 1)], Wr), b = g(f[Math.min(n - 1, i + 1)], Wr); speed.push(len(sub(b, a)) * prep.fps / 2); }
  let key = 0;
  if (/bowl/.test(kind)) { let best = -1e9; for (let i = 0; i < n; i++) { const y = f[i][Wr * 3 + 1] - f[i][Sh * 3 + 1]; if (y > best) { best = y; key = i; } } }
  else { let best = -1; for (let i = 0; i < n; i++) if (speed[i] > best) { best = speed[i]; key = i; } }
  let out = { key, keyT: key / prep.fps, peakHandSpeed: +Math.max(...speed).toFixed(1) };
  if (/bowl/.test(kind)) {
    let h = key; while (h > 0 && (f[h][El * 3 + 1] - f[h][Sh * 3 + 1]) >= 0) h--;   // walk back from release until the upper arm is below the horizontal
    const flexH = elbow(f[h]), flexR = elbow(f[key]);
    out = { ...out, horizontal: h, elbowAtHorizontal: +flexH.toFixed(1), elbowAtRelease: +flexR.toFixed(1), elbowExt: +Math.max(0, flexH - flexR).toFixed(1), start: Math.max(0, key - Math.round(prep.fps * 0.75)) };
  } else out.start = Math.max(0, key - Math.round(prep.fps * 0.6));
  return out;
}

/* the 33 landmarks a camera would see on a posed skeleton (for checking the solver against a known animation, and for test videos) */
export function synthLandmarks(THREE, solver) {
  const B = solver.bones, V = () => new THREE.Vector3(), wp = o => o.getWorldPosition(V()), f = new Float32Array(N * 3);
  const put = (i, v) => { f[i * 3] = v.x; f[i * 3 + 1] = v.y; f[i * 3 + 2] = v.z; };
  const hq = B.head ? B.head.getWorldQuaternion(new THREE.Quaternion()).multiply(solver.rest.head.q.clone().invert()) : new THREE.Quaternion();
  const head = B.head ? wp(B.head) : wp(B.neck || B.hips).add(V().set(0, 0.25, 0));
  const hl = solver.L0.clone().applyQuaternion(hq), hu = solver.U0.clone().applyQuaternion(hq), hf = solver.F0.clone().applyQuaternion(hq);
  const at = (x, y, z) => head.clone().addScaledVector(hl, x).addScaledVector(hu, y).addScaledVector(hf, z);
  put(0, at(0, 0.06, 0.11)); put(1, at(0.015, 0.09, 0.09)); put(2, at(0.033, 0.09, 0.085)); put(3, at(0.05, 0.09, 0.08)); put(4, at(-0.015, 0.09, 0.09)); put(5, at(-0.033, 0.09, 0.085)); put(6, at(-0.05, 0.09, 0.08));
  put(7, at(0.075, 0.08, 0.0)); put(8, at(-0.075, 0.08, 0.0)); put(9, at(0.025, 0.02, 0.09)); put(10, at(-0.025, 0.02, 0.09));
  for (const [s, k] of [['l', 0], ['r', 1]]) {
    put(11 + k, wp(B[s + 'Arm'])); put(13 + k, wp(B[s + 'Fore'])); const wr = wp(B[s + 'Hand'] || B[s + 'Fore']); put(15 + k, wr);
    const tip = B[s + 'Middle'] ? wp(B[s + 'Middle']) : wr.clone().add(wr.clone().sub(wp(B[s + 'Fore'])).setLength(0.08));
    const lat = B[s + 'Index'] && B[s + 'Pinky'] ? wp(B[s + 'Pinky']).sub(wp(B[s + 'Index'])).setLength(0.035) : V();
    put(17 + k, tip.clone().add(lat)); put(19 + k, tip.clone().sub(lat)); put(21 + k, wr.clone().lerp(tip, 0.4).sub(lat.clone().multiplyScalar(1.6)));
    put(23 + k, wp(B[s + 'Up'])); put(25 + k, wp(B[s + 'Leg'])); const an = wp(B[s + 'Foot'] || B[s + 'Leg']); put(27 + k, an);
    const toe = B[s + 'Toe'] ? wp(B[s + 'Toe']) : an.clone().add(solver.F0.clone().multiplyScalar(0.12)); const fdir = toe.clone().sub(an);
    put(29 + k, an.clone().addScaledVector(fdir, -0.45).add(V().set(0, -0.06, 0))); put(31 + k, toe.clone().addScaledVector(fdir, 0.45).add(V().set(0, -0.03, 0)));
  }
  // centre on the hip midpoint like the camera model does
  const cx = (f[23 * 3] + f[24 * 3]) / 2, cy = (f[23 * 3 + 1] + f[24 * 3 + 1]) / 2, cz = (f[23 * 3 + 2] + f[24 * 3 + 2]) / 2;
  for (let i = 0; i < N; i++) { f[i * 3] -= cx; f[i * 3 + 1] -= cy; f[i * 3 + 2] -= cz; }
  return f;
}
/* how far two takes differ, limb by limb, in degrees (directions only, so bodies of different size compare fairly) */
export function compareTakes(A, Bf) {
  const segs = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [24, 23], [12, 11], [27, 31], [28, 32]];
  const ang = (f, g, a, b) => { const u = [f[b * 3] - f[a * 3], f[b * 3 + 1] - f[a * 3 + 1], f[b * 3 + 2] - f[a * 3 + 2]], v = [g[b * 3] - g[a * 3], g[b * 3 + 1] - g[a * 3 + 1], g[b * 3 + 2] - g[a * 3 + 2]];
    const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1); return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; };
  const per = segs.map(() => 0); let tot = 0, cnt = 0, worst = 0; const n = Math.min(A.length, Bf.length);
  for (let i = 0; i < n; i++) segs.forEach(([a, b], k) => { const d = ang(A[i], Bf[i], a, b); per[k] += d; tot += d; cnt++; if (d > worst) worst = d; });
  return { mean: +(tot / (cnt || 1)).toFixed(2), worst: +worst.toFixed(1), perSegment: per.map(x => +(x / (n || 1)).toFixed(2)) };
}
