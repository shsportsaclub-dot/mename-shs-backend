// Scoring Heroes sports equipment, built here in code (no outside models or textures, so no licence to track):
// cricket bat, stumps and bails, red and white cricket balls, football, volleyball and shuttlecock.
// Every texture is painted on a canvas at load time: willow and ash grain, leather, stitching, panel seams, feathers.
// Sizes are the real ones in metres. Frames match game.html: the bat's blade runs from y=0 down to the toe at y=-0.56,
// handle up to y=0.21, face toward +z; a stump stands on y=0; a bail lies along x; balls are centred on the origin.

const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, w, h); return c; }
function tex(T, c, srgb = true, rep, flip = true) { const t = new T.CanvasTexture(c); t.flipY = flip; if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; }
/* height canvas (grey) -> tangent-space normal map */
function normalFrom(T, hc, strength = 2, rep, flip = true) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  return tex(T, canvas(w, h, g => { const d = g.createImageData(w, h), H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      d.data[i] = (-dx / l * .5 + .5) * 255; d.data[i + 1] = (dy / l * .5 + .5) * 255; d.data[i + 2] = (1 / l * .5 + .5) * 255; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); }), false, rep, flip);
}
/* wood: long straight grain with a little wander, darker late-wood lines, pores; returns colour and height canvases */
function woodCanvases(w, h, base, line, k) {
  seed = k; const lines = []; for (let x = 0; x < w;) { lines.push([x, .25 + rnd() * .75, rnd() * 6.28]); x += 1.5 + rnd() * 5; }
  const col = canvas(w, h, g => { g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (const [x0, a, ph] of lines) { g.strokeStyle = line.replace('A', (a * .28).toFixed(3)); g.lineWidth = .6 + a * 1.2; g.beginPath();
      for (let y = 0; y <= h; y += 8) { const x = x0 + Math.sin(y / h * 3.1 + ph) * 1.6 + Math.sin(y / 37 + ph * 3) * .35; y ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
    for (let i = 0; i < w * h / 60; i++) { g.fillStyle = `rgba(90,55,25,${rnd() * .12})`; g.fillRect(rnd() * w, rnd() * h, 1, 2 + rnd() * 5); }   /* pores */
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,240,210,.10)'); gr.addColorStop(1, 'rgba(120,80,40,.06)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const ht = canvas(w, h, g => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (const [x0, a, ph] of lines) { g.strokeStyle = `rgba(40,40,40,${a * .5})`; g.lineWidth = .8; g.beginPath();
      for (let y = 0; y <= h; y += 8) { const x = x0 + Math.sin(y / h * 3.1 + ph) * 1.6 + Math.sin(y / 37 + ph * 3) * .35; y ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); } });
  return { col, ht };
}
/* leather: fine pebbled grain height map, tileable */
function leatherHeight(n = 256, k = 3) {
  seed = k; return canvas(n, n, g => { g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < n * n / 9; i++) { const x = rnd() * n, y = rnd() * n, r = .8 + rnd() * 1.8, v = rnd() > .5 ? 165 : 95;
      for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { g.fillStyle = `rgba(${v},${v},${v},.35)`; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 6.28); g.fill(); } } });
}

/* ---------- cricket bat ---------- */
export function makeBat(T, o = {}) {
  const L = .56, HW = .054, label = o.label || 'SH', accent = o.accent || '#c8102e';
  const mats = once('bat-mats|' + label + accent, () => {
    const W = woodCanvases(256, 1024, '#e9d3a3', 'rgba(176,128,72,A)', 11);
    /* stickers: a big one on the back (u 0..0.5 of the canvas lands on the back) and a small one high on the face */
    const g = W.col.getContext('2d');
    const back = (y0, h0) => { g.save(); g.translate(64, y0); g.fillStyle = '#111'; g.fillRect(-56, 0, 112, h0); g.fillStyle = accent; g.fillRect(-56, h0 * .12, 112, h0 * .1); g.fillRect(-56, h0 * .78, 112, h0 * .1);
      g.fillStyle = '#f5f1e6'; g.font = `900 ${h0 * .26}px Arial Black, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 0, h0 * .5); g.restore(); };
    back(380, 210);
    g.save(); g.translate(192, 120); g.fillStyle = '#111'; g.fillRect(-40, 0, 80, 70); g.fillStyle = accent; g.fillRect(-40, 52, 80, 8); g.fillStyle = '#f5f1e6'; g.font = '900 30px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(label, 0, 40); g.restore();
    g.fillStyle = 'rgba(30,30,30,.85)'; g.fillRect(0, 1004, 256, 20);   /* toe guard */
    const wood = new T.MeshPhysicalMaterial({ map: tex(T, W.col, true, null, false), normalMap: normalFrom(T, W.ht, 1.6, null, false), normalScale: new T.Vector2(.5, .5), roughness: .42, clearcoat: .35, clearcoatRoughness: .45, metalness: 0 });
    const gripC = canvas(64, 256, g => { g.fillStyle = '#1b1b1d'; g.fillRect(0, 0, 64, 256); for (let y = 0; y < 256; y += 8) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(0, y, 64, 2); } g.fillStyle = accent; for (let y = 24; y < 256; y += 64) g.fillRect(0, y, 64, 3); });
    const gripH = canvas(64, 256, g => { g.fillStyle = '#808080'; g.fillRect(0, 0, 64, 256); for (let y = 0; y < 256; y += 8) { const gr = g.createLinearGradient(0, y, 0, y + 8); gr.addColorStop(0, '#404040'); gr.addColorStop(.5, '#c0c0c0'); gr.addColorStop(1, '#404040'); g.fillStyle = gr; g.fillRect(0, y, 64, 8); } });
    const grip = new T.MeshStandardMaterial({ map: tex(T, gripC), normalMap: normalFrom(T, gripH, 3), roughness: .8 });
    return { wood, grip };
  });
  const geo = once('bat-geo', () => {
    /* lofted blade: flat face (+z), rounded edges, a raised spine on the back that peaks at the sweet spot, round toe, sloped shoulders */
    const NY = 70, NP = 48, pos = [], uv = [], idx = [];
    for (let j = 0; j <= NY; j++) {
      const u = j / NY, y = -L * (1 - u);   /* u 0 toe .. 1 shoulder top */
      let hw = HW; const toe = sst(0, .035, u); hw *= .55 + .45 * Math.sqrt(toe); if (u > .9) hw = .017 + (HW - .017) * (.5 + .5 * Math.cos(Math.PI * (u - .9) / .1));
      const edge = .036 * (u > .9 ? .6 + .4 * (1 - (u - .9) / .1) : 1) * (.8 + .2 * toe), spine = (.028 + .02 * Math.exp(-(((u - .3) / .22) ** 2))) * (u > .85 ? Math.max(.3, 1 - (u - .85) / .15) : 1) * (.6 + .4 * toe);
      const face = .011 * (.85 + .15 * toe);
      for (let i = 0; i <= NP; i++) {
        const a = i / NP * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a);   /* a 0..pi = face side, pi..2pi = back */
        const x = hw * Math.sign(cx) * Math.pow(Math.abs(cx), .35);
        let z;
        if (sx >= 0) z = face * Math.pow(sx, .3);   /* face: flat with rounded corners */
        else { const t = Math.abs(x) / hw; z = -(edge * .5 + spine * Math.pow(1 - t * t, .9)) * Math.pow(-sx, .3) + (edge * .5 - .0) * 0; }
        pos.push(x, y, z); uv.push(i / NP, 1 - u);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NP; i++) { const a = j * (NP + 1) + i, b = a + NP + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    /* toe cap */
    const c0 = pos.length / 3; pos.push(0, -L - .002, -.01); uv.push(.5, .99); for (let i = 0; i < NP; i++) idx.push(c0, i + 1, i);
    const blade = new T.BufferGeometry(); blade.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); blade.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); blade.setIndex(idx); blade.computeVertexNormals();
    const handle = new T.CylinderGeometry(.0165, .0172, .27, 28, 1, true); handle.translate(0, .135 - .02, 0);
    const knob = new T.SphereGeometry(.0175, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); knob.translate(0, .25, 0);
    const splice = new T.CylinderGeometry(.0172, .0172, .05, 24); splice.translate(0, -.02, 0);
    return { blade, handle, knob, splice };
  });
  const g = new T.Group(); g.name = 'sh-bat';
  const b = new T.Mesh(geo.blade, mats.wood); b.castShadow = true; b.name = 'sh-bat-blade'; g.add(b);
  const sp = new T.Mesh(geo.splice, mats.wood); g.add(sp);
  const h = new T.Mesh(geo.handle, mats.grip); h.castShadow = true; h.name = 'sh-bat-grip'; g.add(h);
  const k = new T.Mesh(geo.knob, mats.grip); k.name = 'sh-bat-knob'; g.add(k);
  return g;
}

/* ---------- stumps and bails (ash, natural finish) ---------- */
const ST_H = .711, ST_R = .0175;
function ashMat(T) {
  return once('ash', () => { const W = woodCanvases(128, 512, '#dcc292', 'rgba(150,104,58,A)', 23);
    return new T.MeshPhysicalMaterial({ map: tex(T, W.col), normalMap: normalFrom(T, W.ht, 1.4), normalScale: new T.Vector2(.45, .45), roughness: .48, clearcoat: .3, clearcoatRoughness: .5 }); });
}
/* the ash material, shared by stumps and bails (callers clone it when they need their own colour or glow) */
export function woodMaterial(T) { return ashMat(T); }
export function makeStump(T, o = {}) {
  const geo = once('stump-geo', () => {
    /* lathe profile: spike in the ground, straight shaft, domed top with the bail groove */
    const p = [new T.Vector2(0, -.2), new T.Vector2(.004, -.17), new T.Vector2(ST_R * .95, -.04), new T.Vector2(ST_R, 0), new T.Vector2(ST_R, ST_H - .02),
      new T.Vector2(ST_R * .985, ST_H - .012), new T.Vector2(ST_R * .8, ST_H - .009), new T.Vector2(ST_R * .8, ST_H - .004), new T.Vector2(ST_R * .9, ST_H - .002), new T.Vector2(ST_R * .7, ST_H + .003), new T.Vector2(0, ST_H + .005)];
    const g = new T.LatheGeometry(p, 40); return g;
  });
  const m = new T.Mesh(geo, o.material || ashMat(T)); m.castShadow = true; m.name = 'sh-stump'; return m;
}
export function makeBail(T, o = {}) {
  const geo = once('bail-geo', () => {
    /* 10.95 cm: two spigots and a barrel in the middle; lathe along y, turned to lie along x */
    const p = [[0, -.05475], [.0035, -.0545], [.0045, -.05], [.0042, -.036], [.0075, -.033], [.0082, -.027], [.0078, -.012], [.0082, 0], [.0078, .012], [.0082, .027], [.0075, .033], [.0042, .036], [.0045, .05], [.0035, .0545], [0, .05475]].map(([r, y]) => new T.Vector2(r, y));
    const g = new T.LatheGeometry(p, 24); g.rotateZ(Math.PI / 2); return g;
  });
  const m = new T.Mesh(geo, o.material || ashMat(T)); m.castShadow = true; m.name = 'sh-bail'; return m;
}
export function makeWicket(T, o = {}) {
  const g = new T.Group(); g.name = 'sh-wicket'; const st = [], bails = [];
  for (const x of [-.0968, 0, .0968]) { const s = makeStump(T, o); s.position.x = x; g.add(s); st.push(s); }
  for (const x of [-.0484, .0484]) { const b = makeBail(T, o); b.position.set(x, ST_H + .008, 0); g.add(b); bails.push(b); }
  g.userData = { st, bails }; return g;
}

/* ---------- cricket ball: polished leather, a proud seam of six stitch rows, quarter seams ---------- */
export function makeCricketBall(T, o = {}) {
  const R = o.r || .036, white = o.color === 'white', pink = o.color === 'pink';
  const k = 'cball|' + (o.color || 'red');
  const m = once(k, () => {
    const base = white ? '#f3f1ea' : pink ? '#e2558c' : '#8e1b1b';
    const col = canvas(1024, 512, g => { g.fillStyle = base; g.fillRect(0, 0, 1024, 512); seed = 5;
      for (let i = 0; i < 9000; i++) { g.fillStyle = white ? `rgba(120,110,90,${rnd() * .05})` : `rgba(${rnd() > .5 ? '40,0,0' : '255,160,140'},${rnd() * .06})`; g.fillRect(rnd() * 1024, rnd() * 512, 2, 2); }
      if (!white) { const gr = g.createLinearGradient(0, 0, 1024, 0); gr.addColorStop(0, 'rgba(0,0,0,.06)'); gr.addColorStop(.5, 'rgba(255,255,255,.04)'); gr.addColorStop(1, 'rgba(0,0,0,.06)'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 512); }
      /* quarter seams: a fine stitched line around the ball at right angles to the main seam, on each half */
      g.strokeStyle = white ? 'rgba(90,85,75,.55)' : 'rgba(40,5,5,.6)'; g.lineWidth = 2; for (const x of [256, 768]) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x, 236); g.moveTo(x, 276); g.lineTo(x, 472); g.stroke(); }
      g.fillStyle = white ? 'rgba(170,160,140,.5)' : 'rgba(255,220,200,.25)'; for (const x of [256, 768]) for (let y = 44; y < 470; y += 7) if (Math.abs(y - 256) > 22) { g.fillRect(x - 4, y, 3, 2); g.fillRect(x + 2, y + 3, 3, 2); }
      /* maker's stamp in gold */
      g.fillStyle = white ? 'rgba(40,40,40,.55)' : 'rgba(214,175,80,.75)'; g.font = 'bold 26px Georgia, serif'; g.textAlign = 'center'; g.fillText('SCORING HEROES', 512, 150); g.font = 'bold 18px Georgia, serif'; g.fillText('★ 156g ★', 512, 178); });
    const hc = canvas(1024, 512, g => { g.fillStyle = '#808080'; g.fillRect(0, 0, 1024, 512); g.drawImage(leatherHeight(256, 9), 0, 0, 1024, 512);
      g.fillStyle = '#5a5a5a'; for (const x of [256, 768]) { g.fillRect(x - 1, 40, 3, 196); g.fillRect(x - 1, 276, 3, 196); } });
    const leather = new T.MeshPhysicalMaterial({ map: tex(T, col), normalMap: normalFrom(T, hc, 3), normalScale: new T.Vector2(.35, .35), roughness: white ? .38 : .3, clearcoat: white ? .5 : .85, clearcoatRoughness: .18, sheen: .2, sheenColor: new T.Color(white ? '#ffffff' : '#ff9a8a') });
    const seam = new T.MeshStandardMaterial({ color: white ? '#e9e4d6' : '#b8322c', roughness: .7 });
    const stitch = new T.MeshStandardMaterial({ color: white ? '#3b4252' : '#f2ead8', roughness: .65 });
    const stitch2 = new T.MeshStandardMaterial({ color: white ? '#cfc8b8' : '#e8dcc0', roughness: .7 });
    return { leather, seam, stitch, stitch2 };
  });
  const g = new T.Group(); g.name = 'sh-cricket-ball';
  const ball = new T.Mesh(once('cball-geo' + R, () => new T.SphereGeometry(R, 64, 40)), m.leather); ball.castShadow = true; g.add(ball);
  /* raised seam band round the equator (the ball's x-z plane) */
  const band = new T.Mesh(once('cseam-geo' + R, () => { const p = [new T.Vector2(R * .995, -.0042), new T.Vector2(R * 1.012, -.003), new T.Vector2(R * 1.016, 0), new T.Vector2(R * 1.012, .003), new T.Vector2(R * .995, .0042)]; return new T.LatheGeometry(p, 128); }), m.seam);
  g.add(band);
  /* stitches: three rows each side of the seam line, 80 a row; the inner rows bright, the outer ones in the leather's own colour */
  const st = once('cstitch-geo' + R, () => { const s = new T.CapsuleGeometry(.00055, .0016, 2, 6); s.rotateZ(Math.PI / 2); return s; });
  const rows = [[.00115, m.stitch], [-.00115, m.stitch], [.0024, m.stitch2], [-.0024, m.stitch2]], N = 84, d = new T.Object3D();
  for (const [yy, mat] of rows) { const im = new T.InstancedMesh(st, mat, N); for (let i = 0; i < N; i++) { const a = (i + (yy > 0 ? 0 : .5)) / N * Math.PI * 2, rr = R * (Math.abs(yy) < .002 ? 1.016 : 1.008);
      d.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr); d.rotation.set(0, -a - Math.PI / 2 + (yy > 0 ? .5 : -.5), 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } g.add(im); }
  return g;
}

/* ---------- panel balls: seams are real grooves in the surface, panels carry leather grain ---------- */
function panelBall(T, R, classify, colours, key, opts = {}) {
  const geo = once(key, () => {
    const g = new T.SphereGeometry(R, 256, 160), P = g.attributes.position, n = P.count, col = new Float32Array(n * 3), v = new T.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).normalize(); const { id, edge } = classify(v);
      const groove = 1 - sst(0, opts.seamW || .022, edge), depth = (opts.depth || .0016) * groove, bulge = (opts.bulge || .0006) * sst(.02, .12, edge);
      v.multiplyScalar(R - depth + bulge); P.setXYZ(i, v.x, v.y, v.z);
      const c = colours[id % colours.length], dk = 1 - .45 * groove; col[i * 3] = c.r * dk; col[i * 3 + 1] = c.g * dk; col[i * 3 + 2] = c.b * dk; }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  });
  const mat = once(key + '-mat', () => new T.MeshPhysicalMaterial({ vertexColors: true, normalMap: normalFrom(T, leatherHeight(256, 4), 2.5, [6, 3]), normalScale: new T.Vector2(.25, .25), roughness: opts.rough || .45, clearcoat: opts.coat ?? .4, clearcoatRoughness: .3 }));
  const m = new T.Mesh(geo, mat); m.castShadow = true; return m;
}
/* football: 12 pentagons and 20 hexagons (truncated icosahedron) */
export function makeFootball(T, o = {}) {
  const R = o.r || .11, t = (1 + Math.sqrt(5)) / 2;
  const ico = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(a => new T.Vector3(...a).normalize());
  const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const cen = ico.map(v => [v, 0]).concat(F.map(f => [ico[f[0]].clone().add(ico[f[1]]).add(ico[f[2]]).normalize(), 1]));
  /* each panel's own plane: distance to the edge measured as the gap between the nearest and second nearest panel, scaled for pentagons */
  const classify = v => { let b = -2, b2 = -2, id = 0; for (let i = 0; i < cen.length; i++) { const d = v.dot(cen[i][0]) * (cen[i][1] ? 1 : .9743); if (d > b) { b2 = b; b = d; id = i; } else if (d > b2) b2 = d; } return { id: cen[id][1], edge: (b - b2) * 3.2 }; };
  return panelBall(T, R, classify, [new T.Color(o.dark || '#141414'), new T.Color(o.light || '#f4f4f0')], 'football|' + R, { seamW: .028, depth: .0022 });
}
/* volleyball: 18 panels, three strips on each face of a cube, strips turned between neighbouring faces */
export function makeVolleyball(T, o = {}) {
  const R = o.r || .105;
  const classify = v => { const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], f = a[0] > a[1] ? (a[0] > a[2] ? 0 : 2) : (a[1] > a[2] ? 1 : 2);
    const c = [v.x, v.y, v.z].map(x => x / a[f]), s = c[(f + 1) % 3], q = c[(f + 2) % 3];   /* strips run along q, split across s */
    const strip = s < -1 / 3 ? 0 : s > 1 / 3 ? 2 : 1, ds = Math.min(Math.abs(s + 1 / 3), Math.abs(s - 1 / 3)), de = Math.min(1 - Math.abs(s), 1 - Math.abs(q));
    return { id: strip + (f * 2 + (c[f] > 0 ? 0 : 1)) % 3 * 0, edge: Math.min(ds, de) * .62, strip, f }; };
  const C = o.colours || ['#f2c230', '#1d4fa3', '#f6f6f2'];
  return panelBall(T, R, v => { const r = classify(v); return { id: (r.strip + r.f) % 3, edge: r.edge }; }, C.map(c => new T.Color(c)), 'volley|' + R + C.join(), { seamW: .02, depth: .0014, bulge: .001, rough: .5, coat: .25 });
}

/* ---------- shuttlecock: cork base in white leather, 16 goose feathers with quills, two thread bands ---------- */
export function makeShuttlecock(T) {
  const m = once('shuttle-mats', () => {
    const fc = canvas(128, 256, g => { g.clearRect(0, 0, 128, 256);
      /* vane: a rounded feather tip, fine barbs, slight translucency toward the edge */
      g.save(); g.beginPath(); g.moveTo(64, 256); g.bezierCurveTo(10, 200, 4, 60, 30, 14); g.quadraticCurveTo(64, -6, 98, 14); g.bezierCurveTo(124, 60, 118, 200, 64, 256); g.closePath(); g.clip();
      g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, 128, 256); seed = 13; for (let y = 0; y < 256; y += 1.6) { g.strokeStyle = `rgba(170,170,165,${.12 + rnd() * .12})`; g.lineWidth = .7; g.beginPath(); g.moveTo(64, y + 10); g.lineTo(0, y - 18); g.moveTo(64, y + 10); g.lineTo(128, y - 18); g.stroke(); }
      const gr = g.createRadialGradient(64, 130, 20, 64, 130, 90); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 256); g.restore();
      g.strokeStyle = '#e9e6dc'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 256); g.lineTo(64, 18); g.stroke(); });
    const feather = new T.MeshStandardMaterial({ map: tex(T, fc), alphaTest: .4, side: T.DoubleSide, roughness: .85, transparent: false });
    const quill = new T.MeshStandardMaterial({ color: '#f1eee4', roughness: .5 });
    const cork = new T.MeshPhysicalMaterial({ color: '#f7f7f4', roughness: .55, sheen: .3, normalMap: normalFrom(T, leatherHeight(128, 6), 2, [3, 3]), normalScale: new T.Vector2(.2, .2) });
    const tape = new T.MeshStandardMaterial({ color: '#1f5fb8', roughness: .6 });
    const thread = new T.MeshStandardMaterial({ color: '#2b2b2b', roughness: .8 });
    return { feather, quill, cork, tape, thread };
  });
  const g = new T.Group(); g.name = 'sh-shuttlecock';
  const R0 = .0128, R1 = .0335, H = .062, base = .0;   /* feathers from the cork rim (R0 at y=0) to the skirt (R1 at y=H) */
  const cork = new T.Mesh(once('sh-cork', () => new T.SphereGeometry(R0, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), m.cork); g.add(cork);
  const neck = new T.Mesh(once('sh-neck', () => new T.CylinderGeometry(R0, R0, .007, 32, 1, true)), m.tape); neck.position.y = .0035; g.add(neck);
  const fg = once('sh-feather', () => { const p = new T.PlaneGeometry(.026, H + .004, 2, 8), P = p.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i) / (H + .004) + .5, x = P.getX(i); P.setZ(i, -Math.abs(x) * .25 - y * y * .002); } p.computeVertexNormals(); return p; });
  const qg = once('sh-quill', () => new T.CylinderGeometry(.0007, .0011, H * .92, 6));
  const n = 16, splay = Math.atan2(R1 - R0, H);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, piv = new T.Group(); piv.rotation.y = -a; piv.position.y = .006; g.add(piv);
    const f = new T.Mesh(fg, m.feather); f.position.set(0, (H + .004) / 2, R0 + Math.sin(splay) * (H / 2)); f.rotation.x = splay; f.rotation.y = .32; piv.add(f);   /* each feather overlaps the next, like a real skirt */
    const q = new T.Mesh(qg, m.quill); q.position.set(0, H * .46, R0 + Math.sin(splay) * H * .46 - .0012); q.rotation.x = splay; piv.add(q); }
  for (const [y, w] of [[.021, .0007], [.036, .0007]]) { const r = R0 + (y / H) * (R1 - R0) - .0006, t = new T.Mesh(new T.TorusGeometry(r, w, 6, 64), m.thread); t.rotation.x = Math.PI / 2; t.position.y = y + .006; g.add(t); }
  g.traverse(x => { if (x.isMesh) x.castShadow = true; });
  return g;
}
