// SH LED stumps: light bands on the stumps and bails of a 3D wicket, each match event with its own SH pattern.
// Our own design. LED wickets in real cricket light up the moment a bail leaves its groove; the patterns, colours and timings here are SH's.
//   wicket  : white/red strobe, then a red -> orange -> gold -> white flame climbing each stump (bails strobe white-gold)
//   four    : emerald and cyan bands chasing up and across the three stumps
//   six     : SH red, gold, white and navy bands racing up, fast
//   noball  : top and bottom halves swap red and white
//   wide    : the two outer stumps pulse amber, middle stays dark
//   over    : slow navy and red breathing at both ends between overs
// Usage: const led = createLED(THREE, { st:[stumpMesh x3], bails:[baliMesh x2], height }, { lite }); led.play('wicket'); led.tick(dt) each frame; led.stop()
// The bands are children of each stump/bail mesh, so they fall and cartwheel with them.

const C = {
  white: [1, 1, 1], red: [1, 0.08, 0.16], orange: [1, 0.42, 0.04], gold: [1, 0.76, 0.12], emerald: [0.06, 0.88, 0.54],
  cyan: [0.13, 0.83, 0.93], shred: [0.88, 0.11, 0.28], navy: [0.16, 0.26, 0.78], amber: [1, 0.62, 0.05], purple: [0.55, 0.2, 1],
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (stops, t) => { t = Math.min(0.9999, Math.max(0, t)) * (stops.length - 1); const i = Math.floor(t); return mix(stops[i], stops[i + 1], t - i); };
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// each pattern: (t, stump 0..2, h 0..1 band height) -> [r,g,b, alpha 0..1] or null (dark); bail(t, i) for bails
export const PATTERNS = {
  wicket: {
    dur: 3.6,
    stump(t, s, h) {
      if (t < 0.85) { const on = Math.floor(t * 14) % 2 === 0; return on ? [...(Math.floor(t * 7) % 2 ? C.red : C.white), 1] : [...C.red, 0.15]; }
      const u = t - 0.85, front = (u * 1.25) % 1.15, flick = 0.75 + 0.25 * hash(Math.floor(t * 20) + s * 7 + Math.floor(h * 9) * 3);
      if (h > front) return [...C.red, 0.12];
      return [...ramp([C.red, C.orange, C.gold, C.white], front > 0 ? h / front : 0), flick * (u > 2.4 ? Math.max(0, 1 - (u - 2.4) / 0.35) : 1)];
    },
    bail(t, i) { const on = Math.floor(t * 12 + i) % 2 === 0; return t < 3.3 ? [...(on ? C.white : C.gold), 1] : null; },
  },
  four: {
    dur: 2.6,
    stump(t, s, h) { const p = (h * 6 + s * 2 - t * 13) % 6, q = p < 0 ? p + 6 : p; return q < 2.2 ? [...(Math.floor((h * 6 - t * 13) / 6 + s) % 2 ? C.cyan : C.emerald), 1] : [...C.emerald, 0.1]; },
    bail(t, i) { return [...(Math.floor(t * 6 + i) % 2 ? C.cyan : C.emerald), 0.9]; },
  },
  six: {
    dur: 3.0,
    stump(t, s, h) { const k = Math.floor(h * 5 - t * 9 + s * 0.5); const band = ((k % 4) + 4) % 4; return [...[C.shred, C.gold, C.white, C.navy][band], 1]; },
    bail(t, i) { return [...(Math.floor(t * 10 + i) % 2 ? C.gold : C.white), 1]; },
  },
  noball: {
    dur: 2.2,
    stump(t, s, h) { const up = Math.floor(t * 4) % 2 === 0, top = h > 0.5; return [...((top === up) ? C.red : C.white), 0.95]; },
    bail(t, i) { return [...(Math.floor(t * 4 + i) % 2 ? C.red : C.white), 0.9]; },
  },
  wide: {
    dur: 1.8,
    stump(t, s) { if (s === 1) return null; const a = 0.35 + 0.65 * Math.abs(Math.sin(t * Math.PI * 2.2)); return [...C.amber, a]; },
    bail() { return null; },
  },
  over: {
    dur: 6.0,
    stump(t, s, h) { const b = 0.5 + 0.5 * Math.sin(t * 2.1 - h * 1.5), fade = t > 5.2 ? Math.max(0, 1 - (t - 5.2) / 0.8) : Math.min(1, t / 0.5); return [...mix(C.navy, C.shred, 0.5 + 0.5 * Math.sin(t * 0.9 + s)), (0.25 + 0.6 * b) * fade]; },
    bail(t) { const fade = t > 5.2 ? Math.max(0, 1 - (t - 5.2) / 0.8) : 1; return [...C.purple, 0.7 * fade]; },
  },
};

let GLOW = null;
function glowTex(THREE) {
  if (GLOW) return GLOW;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); GLOW = new THREE.CanvasTexture(c); return GLOW;
}

export function createLED(THREE, set, opt = {}) {
  const H = set.height || 0.711, N = opt.lite ? 5 : 7, segs = [], bails = [], glows = [];
  const segGeo = new THREE.CylinderGeometry(0.0186, 0.0186, (H / N) * 0.78, 12, 1, true);
  set.st.forEach((m, s) => {
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
      const seg = new THREE.Mesh(segGeo, mat); seg.position.y = (i + 0.5) * H / N; seg.visible = false; seg.renderOrder = 3; m.add(seg); segs.push({ seg, mat, s, h: (i + 0.5) / N });
    }
    const gm = new THREE.SpriteMaterial({ map: glowTex(THREE), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const gl = new THREE.Sprite(gm); gl.scale.set(0.28, H * 1.25, 1); gl.position.y = H * 0.5; gl.visible = false; m.add(gl); glows.push({ gl, gm, s });
  });
  const bailGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 0.1, 8, 1, true);
  set.bails.forEach((b, i) => { const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }); const m = new THREE.Mesh(bailGeo, mat); m.visible = false; m.renderOrder = 3; b.add(m); bails.push({ m, mat, i }); });
  let cur = null, t = 0;
  const off = () => { for (const o of segs) o.seg.visible = false; for (const o of glows) o.gl.visible = false; for (const o of bails) o.m.visible = false; };
  const api = {
    get playing() { return cur; },
    play(kind) { if (!PATTERNS[kind]) return false; cur = kind; t = 0; api.tick(0); return true; },
    stop(only) { if (only && cur !== only) return; cur = null; off(); },
    tick(dt) {
      if (!cur) return; t += dt; const P = PATTERNS[cur];
      if (t > P.dur) { cur = null; off(); return; }
      const sum = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
      for (const o of segs) {
        const c = P.stump(t, o.s, o.h);
        if (!c || c[3] <= 0.01) { o.seg.visible = false; continue; }
        o.seg.visible = true; o.mat.color.setRGB(c[0], c[1], c[2]); o.mat.opacity = Math.min(1, c[3]);
        const S = sum[o.s]; S[0] += c[0] * c[3]; S[1] += c[1] * c[3]; S[2] += c[2] * c[3]; S[3] += c[3];
      }
      for (const o of glows) { const S = sum[o.s], a = S[3] / N; if (a < 0.05) { o.gl.visible = false; continue; } o.gl.visible = true; o.gm.color.setRGB(S[0] / S[3], S[1] / S[3], S[2] / S[3]); o.gm.opacity = Math.min(0.85, a * 0.9); }
      for (const o of bails) { const c = P.bail(t, o.i); if (!c || c[3] <= 0.01) { o.m.visible = false; continue; } o.m.visible = true; o.mat.color.setRGB(c[0], c[1], c[2]); o.mat.opacity = Math.min(1, c[3]); }
    },
    // for tests: colour of one band right now
    sample(s, i) { const o = segs[s * N + i]; return o && o.seg.visible ? { r: +o.mat.color.r.toFixed(2), g: +o.mat.color.g.toFixed(2), b: +o.mat.color.b.toFixed(2), a: +o.mat.opacity.toFixed(2) } : null; },
    segs: N,
  };
  return api;
}

if (typeof window !== 'undefined') window.SHLED = { createLED, PATTERNS };
