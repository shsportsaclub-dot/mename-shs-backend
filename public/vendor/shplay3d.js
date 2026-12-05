/* Scoring Heroes - 3D ball-by-ball play for the virtual broadcast.
   Uses the app's own 3D players (Xbot rig + SH kit + baked batting master shots) inside the SH stadium:
   bowler run-up and delivery, the batter's real stroke, fours racing along the grass, sixes flying into the stands,
   wickets, keeper and fielders chasing. Everything is drawn in code; nothing bought or copied.
     const P = await create(canvas, {c1:'#..', c2:'#..', w, h});   P.play({k:'4'|'6'|'0'..'3'|'W'|'wd'|'nb', ot:'BOWLED'|'CAUGHT'|..., seed}) -> Promise (resolves when the clip ends)
   Game coordinates: batter at z=0, bowler's end z=20, three x = -game x. */
const V = '?v=20261206';
export async function create(canvas, o) {
  o = o || {};
  const T = await import('/vendor/three.module.js'), GL = await import('/vendor/GLTFLoader.js'), SU = await import('/vendor/SkeletonUtils.js');
  const SM = await import('/vendor/shstadium.js'), D = await import('/vendor/shdress.js' + V), BP = await import('/vendor/shbatplay.js' + V);
  const SBP = BP.create(T);
  const gl = await new GL.GLTFLoader().loadAsync('/vendor/Xbot.glb');
  const W = o.w || 700, H = o.h || 452;
  const ren = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  ren.setPixelRatio(1); ren.setSize(Math.round(W * (o.scale || .8)), Math.round(H * (o.scale || .8)), false); canvas.style.width = '100%'; canvas.style.height = '100%'; ren.outputColorSpace = T.SRGBColorSpace; ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
  ren.shadowMap.enabled = false;
  const scene = new T.Scene(); scene.fog = new T.Fog(0xb5c9e6, 170, 430);
  const ENV = SM.build(T, { R: 58, CZ: 10 }); scene.add(ENV.group);
  const cam = new T.PerspectiveCamera(19, W / H, .1, 900);
  const hs = s => { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967295 };
  const cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) };
  const hex = c => { const t = document.createElement('canvas').getContext('2d'); t.fillStyle = c || '#2563eb'; return t.fillStyle };

  /* ---- people ---- */
  function person(col, kit, extra) {
    const root = SU.clone(gl.scene), g = new T.Group(); g.add(root); root.scale.setScalar(.98);
    const mx = new T.AnimationMixer(root), acts = {};
    for (const n of ['idle', 'walk', 'run']) { const c = gl.animations.find(a => a.name === n); if (!c) continue; const a = mx.clipAction(c, root); a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0); acts[n] = a }
    let dress = null; try { dress = D.dress(T, gl, root, g, Object.assign({ shirt: hex(col), kit: kit || 'field' }, extra || {})) } catch (e) { }
    
    scene.add(g);
    const bone = n => root.getObjectByName('mixamorig' + n);
    return { g, root, mx, acts, dress, w: { idle: 1, walk: 0, run: 0 }, ra: bone('RightArm'), la: bone('LeftArm'), x: 0, z: 0, yaw: 0 };
  }
  const C1 = o.c1 || '#1d4ed8', C2 = o.c2 || '#dc2626';
  const bat = person(C1, 'field', { nohelm: false }), non = person(C1, 'field'), bowl = person(C2, 'field', { nohelm: true }), keep = person(C2, 'field');
  const FPOS = [[-22, 9], [22, 9], [-38, 24], [38, 24], [-13, 31], [13, 31], [0, 50], [-50, 42], [50, 42]];
  const NF = o.fielders || 5, fld = FPOS.slice(0, NF).map(() => person(C2, 'field', { nohelm: true }));
  const BT = SBP.makeBatter(bat.root, bat.g, 'R', gl.scene);
  const TAB = {}; const tab = id => { const k = id + '_R'; if (TAB[k] !== undefined) return TAB[k]; TAB[k] = null; fetch('/vendor/batpose/' + k + '.json').then(r => r.ok ? r.json() : null).then(j => { TAB[k] = j }).catch(() => { }); return null };
  ['STANCE', 'DRV_CV', 'DRV_ST', 'PUL_FF', 'CUT_SQ', 'FL_ON', 'LOF_ST', 'LOF_ON', 'SLOG', 'PUL_AIR', 'LOF_CV', 'FF_DEF', 'BF_DEF', 'DF_LEAVE', 'TP_DAB', 'TP_OPEN', 'DRV_ON', 'FF_FLICK'].forEach(tab);
  const qd = (ax, a) => new T.Quaternion().setFromAxisAngle(new T.Vector3(ax === 'x' ? 1 : 0, ax === 'y' ? 1 : 0, ax === 'z' ? 1 : 0), a);
  function place(P, x, z, yaw, mode, dt) {
    const dx = x - P.x, dz = z - P.z, sp = Math.hypot(dx, dz) / Math.max(dt, .008); P.x = x; P.z = z;
    if (yaw == null) yaw = sp > .6 ? Math.atan2(-dx, dz) : P.yaw;
    let dy = ((yaw - P.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; P.yaw += dy * Math.min(1, dt * 10);
    P.g.position.set(-x, 0, z); P.g.rotation.y = P.yaw;
    const tw = mode === 'run' || sp > 2.4 ? { idle: 0, walk: 0, run: 1 } : sp > .4 ? { idle: 0, walk: 1, run: 0 } : { idle: 1, walk: 0, run: 0 };
    for (const n in P.acts) { P.w[n] += (tw[n] - P.w[n]) * Math.min(1, dt * 8); P.acts[n].setEffectiveWeight(P.w[n]); if (n === 'run') P.acts[n].setEffectiveTimeScale(1.3) }
    P.mx.update(dt);
  }

  const glow = new T.Mesh(new T.SphereGeometry(.16, 12, 8), new T.MeshBasicMaterial({ color: 0xffef9a, transparent: true, opacity: .55, depthWrite: false })); scene.add(glow); glow.visible = false;
  const trail = [], trailGeo = new T.BufferGeometry(), trailLine = new T.Line(trailGeo, new T.LineBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .8 })); scene.add(trailLine); trailLine.visible = false;
  /* ---- one delivery ---- */
  const RU = 1.4, DL = .62, TC = RU + DL;
  const SHOTS = { '4': [['DRV_CV', .55], ['DRV_ST', .05], ['PUL_FF', -1.2], ['CUT_SQ', 1.5], ['FL_ON', -.7]], '6': [['LOF_ST', 0], ['LOF_ON', -.6], ['SLOG', -.9], ['PUL_AIR', -1.3], ['LOF_CV', .6]], '0': [['FF_DEF', .1], ['BF_DEF', -.1], ['DF_LEAVE', 0]], 'r': [['TP_DAB', 1.1], ['TP_OPEN', .9], ['DRV_ON', -.4], ['FF_FLICK', -.9]] };
  const stats = { n: 0, ms: 0, frame: 0 }; let ev = null, t0 = 0, done = null, last = performance.now(), running = false, endAt = performance.now() + 1500;
  function shotOf(e) { const k = e.k, list = k === '4' ? SHOTS['4'] : k === '6' ? SHOTS['6'] : (+k >= 1 && +k <= 3) ? SHOTS.r : k === 'W' && e.ot === 'CAUGHT' ? SHOTS['6'] : SHOTS['0']; return list[Math.floor(hs(e.seed + 's') * list.length) % list.length] }
  function dur(e) { return e.k === '6' ? 6.2 : e.k === '4' ? 5.6 : e.k === 'W' ? 5 : (+e.k >= 1 ? 4.6 + +e.k * .6 : 4) }
  function frame() {
    if (!running) return; setTimeout(frame, 30);
    const now = performance.now(); if (!ev && now - endAt > 800) { last = now; return } 
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const t = ev ? (now - t0) / 1000 : 0, k = ev ? ev.k : '0';
    const sh = ev ? shotOf(ev) : ['STANCE', 0], th = sh[1] + (ev ? (hs(ev.seed + 'a') - .5) * .3 : 0);
    // bowler: run-up, delivery stride, follow through
    const bz = t < RU ? 34 - 13.5 * (t / RU) : 20.5 - Math.min(2.5, (t - RU) * 2.5);
    place(bowl, t < RU ? .6 : .6 + Math.min(3.2, (t - RU) * 3), t < RU ? bz : Math.max(15.5, bz), Math.PI, t < RU + .3 ? 'run' : null, dt);
    if (t > RU - .45 && t < RU + .5 && bowl.ra) bowl.ra.quaternion.premultiply(qd('x', -3.4 * sm(RU - .45, RU + .05, t) * (1 - sm(RU + .2, RU + .5, t))));
    // ball
    let ball = null; const tt = t - TC;
    if (ev) {
      if (t < RU) ball = { x: .4, y: 1.3, z: bz - .2 };
      else if (t < TC) { const u = (t - RU) / DL; ball = { x: .4 - .3 * u, y: u < .68 ? 2.1 * (1 - u / .68) ** 1.1 : .8 * ((u - .68) / .32), z: 20 - 20 * u } }
      else if (k === '4') { const u = Math.min(1, tt / 1.7), D = 64; ball = { x: Math.sin(th) * D * u, y: .1 + .35 * Math.abs(Math.sin(u * Math.PI * 6)) * (1 - u), z: Math.cos(th) * D * u } }
      else if (k === '6') { const u = Math.min(1, tt / 2.1), D = 72; ball = { x: Math.sin(th) * D * u, y: 22 * 4 * u * (1 - u) + .1 + (u >= 1 ? 6 : 0), z: Math.cos(th) * D * u } }
      else if (k === 'W') {
        if (ev.ot === 'CAUGHT') { const F = FPOS[2 + Math.floor(hs(ev.seed + 'c') * 4)], q = Math.min(1, tt / 1.5); ball = { x: F[0] * q, y: 2 + 15 * q * (1 - q) * 2.2, z: F[1] * q } }
        else if (ev.ot === 'LBW') ball = tt < .5 ? { x: .1, y: .35, z: .4 * Math.min(1, tt / .3) } : null;
        else { const u = Math.min(1, tt / .5); ball = { x: 0, y: .3, z: -1.5 * u } }
      }
      else if (+k >= 1) { const u = Math.min(1, tt / 1.6), D = 20 + hs(ev.seed + 'd') * 14, e2 = 1 - (1 - u) * (1 - u); ball = { x: Math.sin(th) * D * e2, y: .1 + .3 * Math.abs(Math.sin(u * Math.PI * 4)) * (1 - u), z: Math.cos(th) * D * e2 } }
      else if (k === 'wd') { const u = Math.min(1, tt / .6); ball = { x: 2.6, y: .7, z: -3.5 * u } }
      else { const u = Math.min(1, tt / .7); ball = { x: (hs(ev.seed + 'x') - .5) * 2 * u, y: .15, z: 1.2 + 2 * u } }
    }
    ENV.setBall(ball ? { x: -ball.x, y: ball.y, z: ball.z, on: 1 } : null);
    // batter: real baked stroke, contact at clip 0.52 s = ball arrival; runs for 1-3
    const runs = ev && +k >= 1 && +k <= 3 ? +k : 0;
    let sz = 0, nz = 20.5, running2 = false;
    if (runs && tt > .6) { const r = cl((tt - .6) / 1.25, 0, runs), i = Math.min(runs - 1, Math.floor(r)), f = r - i, p = i % 2 === 0 ? 20 * f : 20 - 20 * f; sz = r >= runs ? (runs % 2 ? 20 : 0) : p; nz = 20.5 - sz; running2 = r > 0 && r < runs }
    if (running2) { if (BT.bat) BT.bat.visible = true; place(bat, -.3, sz, null, 'run', dt) }
    else {
      place(bat, -.3, sz, sz > 10 ? Math.PI : 0, null, dt);
      const tb = ev && tt > -.6 ? tab(sh[0]) : null, ct = t - (TC - .52);
      if (tb && ct >= 0 && tt < 2.6) SBP.playBaked(BT, tb, ct); else { const st = tab('STANCE'); if (st) SBP.playBaked(BT, st, 0) }
    }
    place(non, 1.4, running2 ? nz : (runs && tt > .6 ? nz : 20.6), running2 ? null : 0, running2 ? 'run' : null, dt);
    place(keep, 0, -3.2, 0, null, dt);
    // fielders: the nearest one chases fours and runs
    const fx = ev ? Math.sin(th) * (k === '6' ? 60 : k === '4' ? 62 : 30) : 0, fz = ev ? Math.cos(th) * (k === '6' ? 60 : k === '4' ? 62 : 30) : 0;
    let near = -1, bd = 1e9; FPOS.slice(0, NF).forEach((f, i) => { const d = (f[0] - fx) ** 2 + (f[1] - fz) ** 2; if (d < bd) { bd = d; near = i } });
    fld.forEach((P, i) => { const F = FPOS[i]; if (ev && i === near && tt > .1 && (k === '4' || +k >= 1 && +k <= 3)) { const q = Math.min(1, (tt - .1) / 2); place(P, F[0] + (fx * .9 - F[0]) * q, F[1] + (fz * .9 - F[1]) * q, null, q < 1 ? 'run' : null, dt) } else place(P, F[0], F[1], Math.atan2(F[0], -F[1]) + Math.PI, null, dt) });
    [bat, non, bowl, keep, ...fld].forEach(P => P.dress && P.dress.update && P.dress.update());
    // camera: TV end-on behind the bowler, then a wide follow for big hits
    const big = ev && (k === '4' || k === '6') && tt > .55, h = big ? sm(.55, 1.3, tt) : 0;
    const bx = ball ? ball.x : 0, byy = ball ? ball.y : 1, bzz = ball ? ball.z : 0;
    cam.position.set(-(0 + h * bx * .25), 4.2 + h * 25, 30 - h * 3);
    cam.lookAt(-(h * bx), 1.0 + h * (byy * .5), 2.5 + h * (bzz - 2.5));
    cam.fov = 13 + h * 33; cam.updateProjectionMatrix();
    const r0 = performance.now(); ren.render(scene, cam); stats.n++; stats.t = Math.round(t * 100) / 100; stats.k = ev ? ev.k : '-'; stats.h = Math.round(h * 100) / 100; stats.ms = performance.now() - r0; stats.frame = performance.now() - now;
    if (ev && t > dur(ev)) { ev = null; endAt = now; const d = done; done = null; d && d() }
  }
  return {
    play(e) { return new Promise(res => { if (done) done(); ev = Object.assign({ seed: String(Math.random()) }, e); t0 = performance.now(); done = res }) },
    start() { if (running) return; running = true; last = performance.now(); setTimeout(frame, 30) },
    stop() { running = false },
    busy() { return !!ev },
    stats
  };
}
