/* SH face capture: finds the face in a selfie (MediaPipe Face Landmarker, free, runs on the phone), levels the eyes and cuts a square face image
   with the eyes and mouth at fixed places. The 3D avatar paints that face onto its own head, so the avatar has the user's real face. */
(function () {
  // One free Google library for both jobs (MediaPipe Tasks Vision, Apache 2.0): the face finder and the hair finder. Both run on the phone.
  const TV = window.SHFACE_TVB || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/';
  const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  const HAIR_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/latest/hair_segmenter.tflite';
  let vP = null, fP = null, segP = null;
  const vision = () => vP || (vP = (async () => { const V = await import(TV + 'vision_bundle.mjs'); return { V, fs: await V.FilesetResolver.forVisionTasks(TV + 'wasm') }; })().catch(e => { vP = null; throw e; }));
  const load = () => fP || (fP = vision().then(({ V, fs }) => V.FaceLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: window.SHFACE_FACE || FACE_MODEL }, runningMode: 'IMAGE', numFaces: 4 })).catch(e => { fP = null; throw e; }));
  const segmenter = () => segP || (segP = vision().then(({ V, fs }) => V.ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: window.SHFACE_HAIR || HAIR_MODEL }, outputCategoryMask: true, outputConfidenceMasks: false, runningMode: 'IMAGE' })).catch(e => { segP = null; throw e; }));
  const avg = (L, ids, W, H) => { let x = 0, y = 0; for (const i of ids) { x += L[i].x; y += L[i].y; } return [x / ids.length * W, y / ids.length * H]; };
  // subject's left eye = image right (non-mirrored photo)
  const EYE_L = [362, 263, 386, 374], EYE_R = [33, 133, 159, 145];
  async function crop(img, size = 384) {
    const f = await load(), r = f.detect(img);
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    // a photo with several people (award presentations, team shots): the player is the biggest face in it
    const span = F => Math.hypot((F[263].x - F[33].x) * W, (F[263].y - F[33].y) * H);
    const L = r && r.faceLandmarks && r.faceLandmarks.slice().sort((a, b) => span(b) - span(a))[0]; if (!L) return null;
    const el = avg(L, EYE_L, W, H), er = avg(L, EYE_R, W, H), ed = Math.hypot(el[0] - er[0], el[1] - er[1]); if (ed < 12) return null;
    const ang = Math.atan2(el[1] - er[1], el[0] - er[0]), mid = [(el[0] + er[0]) / 2, (el[1] + er[1]) / 2];
    // square around the face: eyes on a level line 38% from the top, eye distance = 36% of the width
    const side = ed / 0.36, c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    // and the mouth always 72% from the top (stretched up or down a little), so the 3D head can line up eyes and mouth
    const mo = avg(L, [13, 14, 78, 308], W, H), dy = (-(mo[0] - mid[0]) * Math.sin(ang) + (mo[1] - mid[1]) * Math.cos(ang)) * size / side;
    const sy = Math.min(1.4, Math.max(0.7, dy > 1 ? 0.34 * size / dy : 1));
    g.translate(size / 2, size * 0.38); g.scale(1, sy); g.rotate(-ang); g.scale(size / side, size / side); g.translate(-mid[0], -mid[1]); g.drawImage(img, 0, 0);
    let hair = null; try { hair = await hairOf(img, L, W, H, el, er, ed, ang, mid); } catch (e) {}
    let out = c.toDataURL('image/jpeg', 0.85); if (out.length > 120000) out = c.toDataURL('image/jpeg', 0.7);
    // the face's own outline on the cut image (0..1): cheek width at the eyes, jaw width at the mouth, chin height. The 3D head uses it to fit the face shape.
    const cs = Math.cos(-ang), sn = Math.sin(-ang), P = i => { const x = (L[i].x * W - mid[0]) * size / side, y = (L[i].y * H - mid[1]) * size / side; return [(size / 2 + x * cs - y * sn) / size, (size * 0.38 + (x * sn + y * cs) * sy) / size]; };
    const hw = (a, b) => Math.abs(P(a)[0] - P(b)[0]) / 2, r3 = x => Math.round(x * 1000) / 1000;
    const fit = { cw: r3(hw(234, 454)), jw: r3(hw(172, 397)), ch: r3(P(152)[1]) };
    if (!(fit.cw > 0.2 && fit.cw < 0.7 && fit.jw > 0.15 && fit.jw < 0.6 && fit.ch > 0.75 && fit.ch < 1.2)) fit.bad = 1;   // a strange reading (profile shot, hand over the face): not used
    return { img: out, le: [0.68, 0.38], re: [0.32, 0.38], mo: [0.5, 0.72], hair, fit: fit.bad ? null : fit };
  }
  // Hair from the same photo: its colour, and how much of it there is on top, over the forehead, beside the jaw and below the chin.
  // Measured on a wider levelled copy of the photo (eye distance = 1/7 of it), all in eye-distance units so photo size does not matter.
  // Google's free hair segmenter (~0.8 MB) marks exactly which pixels are hair.
  async function hairMask(canvas) {
    const sg = await segmenter(), r = sg.segment(canvas), m = r.categoryMask; if (!m) return null;
    const a = m.getAsUint8Array(), w = m.width, h = m.height, S = canvas.width, out = new Uint8Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) out[y * S + x] = a[Math.floor(y * h / S) * w + Math.floor(x * w / S)] > 0 ? 1 : 0;
    m.close && m.close(); return out;
  }
  async function hairOf(img, L, W, H, el, er, ed, ang, mid) {
    const S = 320, k = S / 7 / ed, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
    g.translate(S / 2, S * 0.38); g.rotate(-ang); g.scale(k, k); g.translate(-mid[0], -mid[1]); g.drawImage(img, 0, 0);
    let MK = null; try { MK = await hairMask(c); } catch (e) { console.warn('hair segmenter', e && e.message); }
    const D = g.getImageData(0, 0, S, S).data, e = S / 7, cs = Math.cos(-ang), sn = Math.sin(-ang);
    const A = i => { const x = (L[i].x * W - mid[0]) * k, y = (L[i].y * H - mid[1]) * k; return [S / 2 + x * cs - y * sn, S * 0.38 + x * sn + y * cs]; };
    const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= S || y >= S) return null; const o = (y * S + x) * 4; return D[o + 3] > 200 ? [D[o], D[o + 1], D[o + 2]] : null; };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), lum = a => a[0] * .3 + a[1] * .59 + a[2] * .11;
    const region = (x0, x1, y0, y1, st = 2) => { const o = []; for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) { const p = px(x, y); if (p) o.push(p); } return o; };
    const mean = a => a.length ? [0, 1, 2].map(j => a.reduce((s, p) => s + p[j], 0) / a.length) : null;
    const top = A(10), chin = A(152), mouth = A(13), fl = A(234), fr = A(454), brow = (A(105)[1] + A(334)[1]) / 2;
    const skin = mean(region(A(50)[0] - 4, A(50)[0] + 4, A(50)[1] - 4, A(50)[1] + 4).concat(region(A(280)[0] - 4, A(280)[0] + 4, A(280)[1] - 4, A(280)[1] + 4)));
    if (!skin) return null;
    // background: the top corners of the wide copy, far from the head
    const bg = mean(region(2, S * 0.1, 2, S * 0.08).concat(region(S * 0.9, S - 3, 2, S * 0.08)));
    // hair colour: non-skin, non-background pixels in a thin band right at the hairline, middle half of them by brightness
    if (MK) {   // the model's own hair pixels
      const hp = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < S && y < S && MK[y * S + x] === 1; };
      const fr2 = (x0, x1, y0, y1) => { let n = 0, t = 0; for (let y = y0; y <= y1; y += 2) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 2) { if (!px(x, y)) continue; t++; if (hp(x, y)) n++; } return t < 6 ? 0 : n / t; };
      // colour from hair right at the hairline over this face only (not the background or people next to him)
      const hairPx = []; for (let y = Math.max(0, top[1] - 0.8 * e); y < top[1] + 0.3 * e; y += 1) for (let x = fl[0] - 0.2 * e; x < fr[0] + 0.2 * e; x += 1) if (hp(x, y)) { const p = px(x, y); if (p) hairPx.push(p); }
      const bald2 = hairPx.length < 30 || fr2(top[0] - 0.6 * e, top[0] + 0.6 * e, top[1] - 0.6 * e, top[1] - 0.05 * e) < 0.12;
      hairPx.sort((a, b) => lum(a) - lum(b)); const c2 = bald2 ? null : mean(hairPx.slice(hairPx.length >> 2, (hairPx.length * 3) >> 2));
      let tH = 0, miss = 0; for (let y = top[1]; y > Math.max(0, top[1] - 2.2 * e); y -= 0.05 * e) { if (fr2(top[0] - 0.4 * e, top[0] + 0.4 * e, y - 2, y + 2) > 0.35) { tH = (top[1] - y) / e; miss = 0; } else if (tH && ++miss > 2) break; }
      const out = { seg: true, color: c2 ? '#' + c2.map(v => Math.round(v).toString(16).padStart(2, '0')).join('') : null, bald: bald2, top: +tH.toFixed(2),
        fringe: +fr2(top[0] - 0.5 * e, top[0] + 0.5 * e, top[1] + 0.3 * (brow - top[1]), brow - 0.12 * e).toFixed(2),
        jaw: +((fr2(fl[0] - 0.55 * e, fl[0] - 0.1 * e, mouth[1], chin[1]) + fr2(fr[0] + 0.1 * e, fr[0] + 0.55 * e, mouth[1], chin[1])) / 2).toFixed(2),
        below: +((fr2(fl[0] - 0.7 * e, fl[0] - 0.1 * e, chin[1] + 0.15 * e, chin[1] + 0.8 * e) + fr2(fr[0] + 0.1 * e, fr[0] + 0.7 * e, chin[1] + 0.15 * e, chin[1] + 0.8 * e)) / 2).toFixed(2),
        wide: +((fr2(fl[0] - 1.2 * e, fl[0] - 0.6 * e, top[1], top[1] + 0.6 * e) + fr2(fr[0] + 0.6 * e, fr[0] + 1.2 * e, top[1], top[1] + 0.6 * e)) / 2).toFixed(2) };
      if (window.SHFACE_DEBUG) { const o = g.getImageData(0, 0, S, S); for (let i = 0; i < S * S; i++) if (MK[i]) { o.data[i * 4] = 255; o.data[i * 4 + 1] *= 0.4; } g.putImageData(o, 0, 0); window.SHFACE_DEBUG = c.toDataURL(); }
      return out;
    }
    // no model (offline / old phone): colour rules
    let band = region(top[0] - 0.5 * e, top[0] + 0.5 * e, top[1] - 0.35 * e, top[1] - 0.02 * e, 1).filter(p => dist(p, skin) > 60);
    const nb = bg ? band.filter(p => dist(p, bg) > 40) : band; if (nb.length >= 12) band = nb;
    band.sort((a, b) => lum(a) - lum(b));
    let col = band.length < 12 ? null : mean(band.slice(0, Math.max(6, band.length >> 1)));   // darker half: hair is darker than lit forehead skin
    const bald = !col || dist(col, skin) < 55; if (bald) col = null;
    const isH = p => col && dist(p, col) < 62 && dist(p, skin) > 38;
    const frac = (x0, x1, y0, y1) => { const r = region(Math.min(x0, x1), Math.max(x0, x1), y0, y1); return r.length < 6 ? 0 : r.filter(isH).length / r.length; };
    // height of hair above the forehead: start at the first hair row (the hairline can sit a little above the top face point), stop after 2 empty rows
    let topH = 0, gap = 0, on = false; if (col) for (let y = top[1] - 0.05 * e; y > 0; y -= 0.1 * e) { const h = frac(top[0] - 0.4 * e, top[0] + 0.4 * e, y - 2, y + 2) > 0.4;
      if (h) { on = true; topH = (top[1] - y) / e; gap = 0; } else if (on ? ++gap > 1 : top[1] - y > 0.7 * e) break; }
    const fringe = frac(top[0] - 0.5 * e, top[0] + 0.5 * e, top[1] + 0.3 * (brow - top[1]), brow - 0.12 * e);
    const jaw = (frac(fl[0] - 0.55 * e, fl[0] - 0.1 * e, mouth[1], chin[1]) + frac(fr[0] + 0.1 * e, fr[0] + 0.55 * e, mouth[1], chin[1])) / 2;
    const below = (frac(fl[0] - 0.7 * e, fl[0] - 0.1 * e, chin[1] + 0.15 * e, chin[1] + 0.8 * e) + frac(fr[0] + 0.1 * e, fr[0] + 0.7 * e, chin[1] + 0.15 * e, chin[1] + 0.8 * e)) / 2;
    const wide = (frac(fl[0] - 1.2 * e, fl[0] - 0.6 * e, top[1], top[1] + 0.6 * e) + frac(fr[0] + 0.6 * e, fr[0] + 1.2 * e, top[1], top[1] + 0.6 * e)) / 2;
    const hex = col ? '#' + col.map(v => Math.round(v).toString(16).padStart(2, '0')).join('') : null;
    if (window.SHFACE_DEBUG) window.SHFACE_DEBUG = c.toDataURL();
    return { color: hex, bald, top: +topH.toFixed(2), fringe: +fringe.toFixed(2), jaw: +jaw.toFixed(2), below: +below.toFixed(2), wide: +wide.toFixed(2) };
  }
  // pick the nearest of the free hair styles for what the photo shows
  function style(h, woman) {
    if (!h || h.bald) return 'buzz';
    if (h.below > 0.3) return woman ? (h.fringe > 0.5 ? 'long01' : 'culturalibre_hair_01') : 'culturalibre_hair_01';
    if (h.wide > 0.5 && h.top > 0.9) return 'afro01';
    if (h.jaw > 0.4) return h.fringe > 0.5 ? 'toigo_blunt_bob_with_bangs' : 'toigo_blunt_bob';
    if (h.top < 0.22) return 'short04';
    if (h.top > 1.1) return 'culturalibre_hair_05';   // lots of volume on top
    if (h.fringe > 0.5) return 'short02';               // hair down over the forehead
    return woman ? 'short02' : 'short01';
  }
  window.SHFace = { crop, load, style };
})();
