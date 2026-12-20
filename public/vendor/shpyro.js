// SH flame cannons for the 3D ground: fire jets just behind the boundary boards that go off for big moments, like the pyro at big-league T20 grounds.
// Our own build: plain Three.js points with an additive flame shader, no textures or downloads. One shared particle pool keeps a phone light.
//   six    : a wave of jets runs round the ground starting where the ball went out
//   four   : the three jets nearest the ball fire twice
//   wicket : twin columns either side of the far end (behind the keeper, in the TV shot)
//   over / custom : fire(i, power, delay) any single jet
// Usage: const pyro = createPyro(THREE, scene, { center:[x,z], radius, count:16, lite }); pyro.six({x,z}); pyro.tick(dt) each frame.

let FLAME = null;
function flameTex(THREE) {
  if (FLAME) return FLAME;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  const v = g.createLinearGradient(0, 256, 0, 0);
  v.addColorStop(0, 'rgba(255,246,200,1)'); v.addColorStop(0.1, 'rgba(255,200,60,1)'); v.addColorStop(0.35, 'rgba(255,110,10,.98)'); v.addColorStop(0.65, 'rgba(230,45,10,.8)'); v.addColorStop(0.88, 'rgba(90,20,10,.35)'); v.addColorStop(1, 'rgba(40,10,5,0)');
  g.fillStyle = v; g.fillRect(0, 0, 64, 256);
  // narrow it into a tongue of flame: fade the sides, more at the top
  const id = g.getImageData(0, 0, 64, 256), d = id.data;
  for (let y = 0; y < 256; y++) { const top = 1 - y / 256, half = 32 * (0.35 + 0.65 * (1 - top * 0.75)); for (let x = 0; x < 64; x++) { const e = Math.max(0, 1 - Math.abs(x - 31.5) / half), i = (y * 64 + x) * 4; d[i + 3] = d[i + 3] * Math.pow(e, 0.8); } }
  g.putImageData(id, 0, 0); FLAME = new THREE.CanvasTexture(c); return FLAME;
}

export function createPyro(THREE, scene, opt = {}) {
  const cx = (opt.center || [0, -10])[0], cz = (opt.center || [0, -10])[1], R = opt.radius || 66, N = opt.count || 16, lite = !!opt.lite;
  const MAX = opt.max || (lite ? 420 : 760), G = -3.2;
  const group = new THREE.Group(); group.name = 'sh-pyro'; scene.add(group);
  // jets: a squat dark housing with a steel nozzle and an orange pilot light
  const cannons = [], hm = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6, metalness: 0.4 }), nm = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.3, metalness: 0.9 });
  const pm = new THREE.MeshBasicMaterial({ color: 0xff7a1a, toneMapped: false });
  const hg = new THREE.BoxGeometry(0.9, 0.55, 0.9), ng = new THREE.CylinderGeometry(0.13, 0.19, 0.5, 10), pg = new THREE.SphereGeometry(0.06, 8, 6);
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2, x = cx + Math.sin(th) * R, z = cz - Math.cos(th) * R, c = new THREE.Group();
    const h = new THREE.Mesh(hg, hm); h.position.y = 0.275; c.add(h);
    const n = new THREE.Mesh(ng, nm); n.position.y = 0.8; c.add(n);
    const p = new THREE.Mesh(pg, pm); p.position.set(0.3, 0.6, 0); c.add(p);
    c.position.set(x, 0, z); c.rotation.y = -th; group.add(c);
    // the jet itself: a tall flame column that always faces the camera, grown from the nozzle while the jet burns
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex(THREE), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 }));   // normal blending: keeps its orange against a bright crowd
    fl.center.set(0.5, 0.02); fl.position.set(x, 1.0, z); fl.visible = false; fl.renderOrder = 5; group.add(fl);
    cannons.push({ th, x, z, y: 1.05, jobs: [], fl, heat: 0 });
  }
  // particle pool
  const pos = new Float32Array(MAX * 3), life = new Float32Array(MAX), seed = new Float32Array(MAX), vel = new Float32Array(MAX * 3), age = new Float32Array(MAX), span = new Float32Array(MAX), size = new Float32Array(MAX);
  for (let i = 0; i < MAX; i++) { life[i] = 1; pos[i * 3 + 1] = -50; seed[i] = Math.random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1)); geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 10, cz), R + 40);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uScale: { value: (opt.pixelHeight || 800) * 0.5 } },
    vertexShader: `attribute float aLife; attribute float aSeed; attribute float aSize; varying float vL; varying float vS; uniform float uScale;
      void main(){ vL=aLife; vS=aSeed; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
        float s=aSize*(0.55+0.9*aLife)*(aLife<1.0?1.0:0.0); gl_PointSize=clamp(s*uScale/max(1.0,-mv.z),0.0,96.0); }`,
    fragmentShader: `varying float vL; varying float vS;
      void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d)*2.0; if(r>1.0) discard; float soft=pow(1.0-r,1.6);
        vec3 c1=vec3(1.0,0.97,0.82), c2=vec3(1.0,0.72,0.18), c3=vec3(1.0,0.32,0.05), c4=vec3(0.7,0.07,0.04), smoke=vec3(0.16,0.13,0.12);
        vec3 c = vL<0.15? mix(c1,c2,vL/0.15) : vL<0.42? mix(c2,c3,(vL-0.15)/0.27) : vL<0.7? mix(c3,c4,(vL-0.42)/0.28) : mix(c4,smoke,(vL-0.7)/0.3);
        float a = soft*(vL<0.7?1.0:1.0-(vL-0.7)/0.3)*(0.85+0.15*vS); gl_FragColor=vec4(c*a,a); }`,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 4; group.add(pts);
  let head = 0, t = 0, fired = 0;
  const emit = (c, power) => {
    const k = Math.round((lite ? 4 : 6) * (0.7 + 0.6 * power));
    for (let n = 0; n < k; n++) {
      const i = head; head = (head + 1) % MAX;
      pos[i * 3] = c.x + (Math.random() - 0.5) * 0.25; pos[i * 3 + 1] = c.y; pos[i * 3 + 2] = c.z + (Math.random() - 0.5) * 0.25;
      const up = (11 + Math.random() * 5) * power, sp = 0.9;
      vel[i * 3] = (Math.random() - 0.5) * sp; vel[i * 3 + 1] = up; vel[i * 3 + 2] = (Math.random() - 0.5) * sp;
      age[i] = 0; span[i] = 0.75 + Math.random() * 0.55; size[i] = (lite ? 3.6 : 3.2) + Math.random() * 2.2; life[i] = 0;
    }
  };
  const api = {
    group, cannons,
    get fired() { return fired; },
    // queue one jet: burns for `burn` s starting after `delay` s
    fire(i, power = 1, delay = 0, burn = 0.55) { const c = cannons[((i % N) + N) % N]; c.jobs.push({ at: t + delay, end: t + delay + burn, power, acc: 0 }); fired++; },
    nearest(x, z, k = 1) { const th = Math.atan2(x - cx, -(z - cz)); return cannons.map((c, i) => [Math.abs(Math.atan2(Math.sin(c.th - th), Math.cos(c.th - th))), i]).sort((a, b) => a[0] - b[0]).slice(0, k).map(p => p[1]); },
    six(at = {}, delay = 0) {
      const [s] = api.nearest(at.x ?? cx, at.z ?? cz - R);
      for (let d = 0; d <= N / 2; d++) { const w = delay + d * 0.07; api.fire(s + d, 1.15, w, 0.6); if (d && d !== N / 2) api.fire(s - d, 1.15, w, 0.6); }
    },
    four(at = {}, delay = 0) { for (const i of api.nearest(at.x ?? cx, at.z ?? cz - R, 3)) { api.fire(i, 0.9, delay, 0.4); api.fire(i, 0.95, delay + 0.5, 0.4); } },
    wicket(delay = 0) { const far = api.nearest(cx, cz + R, 3); for (const r of [0, 0.55, 1.1]) { api.fire(far[0], 1.3, delay + r, 0.45); api.fire(far[1], 1.2, delay + r + 0.12, 0.45); api.fire(far[2], 1.2, delay + r + 0.12, 0.45); } },   // behind the keeper: the middle jet is in the TV shot, its two neighbours on a wide screen
    tick(dt) {
      t += dt;
      for (const c of cannons) {
        const on = c.jobs.some(j => t >= j.at), pw = on ? Math.max(...c.jobs.filter(j => t >= j.at).map(j => j.power)) : 0;
        c.heat = on ? Math.min(1, c.heat + dt * 9) : Math.max(0, c.heat - dt * 3.2);
        if (c.heat > 0.01) { const fl = Math.sin(t * 31 + c.th * 7) * 0.08 + Math.sin(t * 17 + c.th) * 0.06, h = (7.5 + 2.5 * pw) * c.heat * (1 + fl);
          c.fl.visible = true; c.fl.scale.set(2.1 + 0.4 * c.heat + fl, h, 1); c.fl.material.opacity = Math.min(1, c.heat * 1.1); } else c.fl.visible = false;
        if (!c.jobs.length) continue;
        for (const j of c.jobs) { if (t < j.at) continue; j.acc += dt; while (j.acc > 1 / 60) { j.acc -= 1 / 60; emit(c, j.power); } }
        c.jobs = c.jobs.filter(j => t < j.end);
      }
      let live = 0;
      for (let i = 0; i < MAX; i++) {
        if (life[i] >= 1) continue; live++;
        age[i] += dt; const L = age[i] / span[i]; if (L >= 1) { life[i] = 1; pos[i * 3 + 1] = -50; continue; }
        vel[i * 3 + 1] += G * dt; const drag = Math.exp(-1.6 * dt); vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] *= Math.exp(-0.9 * dt);
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; life[i] = L;
      }
      api.live = live;
      geo.attributes.position.needsUpdate = true; geo.attributes.aLife.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
      pts.visible = live > 0;
    },
    resize(h) { mat.uniforms.uScale.value = h * 0.5; },
    live: 0,
  };
  return api;
}

if (typeof window !== 'undefined') window.SHPyro = { createPyro };
