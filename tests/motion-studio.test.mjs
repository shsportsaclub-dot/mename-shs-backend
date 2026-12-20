// Motion Studio: phone video -> 3D action. Checks the body solver against known motion-capture clips (round trip),
// the clip it bakes for the 3D match, mirroring for the other arm, the ICC elbow reading and the server library.
// Run: node --test tests/motion-studio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from '../public/vendor/three.module.js';
import { GLTFLoader } from '../public/vendor/GLTFLoader.js';
import * as M from '../public/vendor/shmotion.js';
import { createMotionLibrary } from '../motion-library.mjs';

globalThis.self ??= globalThis;
const V = new URL('../public/vendor/', import.meta.url);
async function glb(name) {
  const b = fs.readFileSync(new URL(name, V)), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const ow = console.warn, oe = console.error; console.warn = () => {}; console.error = () => {};   // textures can't be decoded in node; the skeleton is all we need
  try { return await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej)); } finally { console.warn = ow; console.error = oe; }
}
const lib = await glb('sh_anim.glb'), src = lib.scene, mixer = new THREE.AnimationMixer(src);
const clips = Object.fromEntries(lib.animations.map(c => [c.name, c]));
const pose = (name, t) => { mixer.stopAllAction(); const a = mixer.clipAction(clips[name]); a.reset(); a.play(); a.time = t; mixer.update(0); src.updateMatrixWorld(true); };
pose('A_TPose', 0);
const DEF = M.makeSolver(THREE, src);
const RBX = M.makeSolver(THREE, (await glb('sh_r1m.glb')).scene);
function take(name, fps = 30) {   // what a perfect camera would read from a known clip
  const c = clips[name], n = Math.floor(c.duration * fps), frames = [];
  for (let i = 0; i < n; i++) { pose(name, i / fps); frames.push(M.synthLandmarks(THREE, DEF)); }
  pose('A_TPose', 0); return { fps, frames };
}
function roundTrip(solver, prep) {
  const back = []; for (let i = 0; i < prep.frames.length; i++) { solver.solve(prep.frames[i], { hipY: prep.hipY[i], legRef: prep.legRef }); back.push(M.synthLandmarks(THREE, solver)); }
  solver.reset(); return M.compareTakes(prep.frames, back);
}

test('solver reproduces known motion on the clip skeleton and on a Rocketbox player', () => {
  for (const name of ['Throw_Long', 'Field_Catch', 'Sprint_Loop', 'Cel_Joy']) {
    const prep = M.prepare(THREE, take(name), {});
    for (const [lab, s] of [['DEF', DEF], ['Rocketbox', RBX]]) {
      const r = roundTrip(s, prep);
      assert.ok(r.mean < 2, `${name} on ${lab}: mean ${r.mean}°`);
      assert.ok(r.worst < 12, `${name} on ${lab}: worst ${r.worst}°`);
    }
  }
});

test('baked clip plays back the action and survives packing for the server', () => {
  const tk = take('Throw_Long'), prep = M.prepare(THREE, { fps: tk.fps, frames: M.unpack(M.pack(tk.frames)) }, {});
  const clip = M.bake(THREE, DEF, prep, 'U_test');
  assert.equal(clip.validate(), true);
  clips.U_test = clip; const back = [];
  for (let i = 0; i < prep.frames.length; i++) { pose('U_test', i / tk.fps); back.push(M.synthLandmarks(THREE, DEF)); }
  pose('A_TPose', 0);
  const r = M.compareTakes(prep.frames, back); assert.ok(r.mean < 2.5, 'baked mean ' + r.mean);
});

test('mirroring swaps the arms (right-arm action used for a left-arm bowler)', () => {
  const tk = take('Throw_Long'), f = tk.frames[20], m = M.mirrorFrame(M.mirrorFrame(f));
  for (let i = 0; i < f.length; i++) assert.ok(Math.abs(f[i] - m[i]) < 1e-6);
  const mf = M.mirrorFrame(f); assert.ok(Math.abs(mf[M.LM.lWr * 3] + f[M.LM.rWr * 3]) < 1e-6);
});

test('ICC reading: a straight bowling arm reads near 0°, a bent-then-straightened arm reads the straightening', () => {
  const fps = 30, n = 40, mk = bend => Array.from({ length: n }, (_, i) => {
    const f = new Float32Array(99), set = (k, x, y, z) => { f[k * 3] = x; f[k * 3 + 1] = y; f[k * 3 + 2] = z; };
    set(M.LM.lHip, 0.1, 0, 0); set(M.LM.rHip, -0.1, 0, 0); set(M.LM.lSh, 0.18, 0.5, 0); set(M.LM.rSh, -0.18, 0.5, 0);
    for (const k of [M.LM.lAn, M.LM.rAn, M.LM.lHe, M.LM.rHe, M.LM.lFi, M.LM.rFi]) set(k, 0, -0.9, 0);
    const a = -Math.PI / 2 + Math.PI * i / (n - 1), sh = [-0.18, 0.5, 0], up = [0, Math.sin(a), Math.cos(a)];   // the arm wheels from down by the side to straight up
    const el = [sh[0], sh[1] + up[1] * 0.3, sh[2] + up[2] * 0.3]; set(M.LM.rEl, ...el);
    const flex = bend * Math.max(0, 1 - i / (n - 1) * 1.15), fa = a + flex;   // elbow bent early, straight at the top
    set(M.LM.rWr, el[0], el[1] + Math.sin(fa) * 0.28, el[2] + Math.cos(fa) * 0.28);
    set(M.LM.lEl, 0.18, 0.2, 0); set(M.LM.lWr, 0.18, -0.05, 0); return f;
  });
  const straight = M.analyse(M.prepare(THREE, { fps, frames: mk(0) }, { yaw: 0 }), 'bowl-fast', 'right');
  assert.ok(straight.elbowExt < 2, 'straight arm ' + straight.elbowExt);
  assert.equal(straight.key, n - 1);
  const bent = M.analyse(M.prepare(THREE, { fps, frames: mk(1) }, { yaw: 0 }), 'bowl-fast', 'right');
  const want = (1 - bent.horizontal / (n - 1) * 1.15) * 180 / Math.PI;   // bend left when the upper arm passed the horizontal; straight at release
  assert.ok(Math.abs(bent.elbowExt - want) < 1 && bent.elbowExt > 15, `bent arm ${bent.elbowExt}° (expected ${want.toFixed(1)}°)`);
});

test('motion library: saves, lists by sport and kind, reads back, rejects bad input, deletes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motlib-')), db = {};
  const L = createMotionLibrary({ db: () => db, save: () => {}, neon: async () => ({ rows: [] }), neonOk: () => false, dataFile: path.join(dir, 'data.json') });
  const frames = M.pack(take('Cel_Joy').frames);
  const a = await L.saveOne({ name: 'Ravi celebration', sport: 'cricket', kind: 'celebrate', fps: 30, frames, player: 'Ravi', key: 5, start: 0, end: 20 }, '9999');
  assert.equal(a.ok, true);
  const b = await L.saveOne({ name: 'Kick', sport: 'football', kind: 'kick', fps: 30, frames, game: false }, '9999');
  assert.equal(L.list({ sport: 'cricket' }).length, 1); assert.equal(L.list({ game: '1' }).length, 1); assert.equal(L.list({ kind: 'kick' })[0].id, b.id);
  const full = await L.getOne(a.id); assert.equal(full.frames.length, frames.length); assert.equal(full.player, 'Ravi');
  db.motions[a.id].player = 'Kiran'; assert.equal((await L.getOne(a.id)).player, 'Kiran');   // a later change in the index wins
  assert.ok((await L.saveOne({ name: 'x', fps: 30, frames: [[1, 2]] })).error);
  assert.ok((await L.saveOne({ name: '', fps: 30, frames })).error);
  assert.ok((await L.saveOne({ name: 'x', fps: 30, frames: frames.map(r => r.map(() => 99999)) })).error);
  assert.equal(await L.getOne('../../etc'), null);
  assert.equal(await L.remove(a.id), true); assert.equal(await L.getOne(a.id), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
