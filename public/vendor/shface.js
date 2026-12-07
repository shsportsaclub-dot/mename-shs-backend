/* SH face capture: finds the face in a selfie (MediaPipe Face Mesh, free, runs on the phone), levels the eyes and cuts a square face image
   with the eyes and mouth at fixed places. The 3D avatar paints that face onto its own head, so the avatar has the user's real face. */
(function () {
  const BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/';
  let fm = null, pending = null;
  const load = () => fm ? Promise.resolve(fm) : new Promise((res, rej) => {
    if (window.FaceMesh) return res(init());
    const s = document.createElement('script'); s.src = (window.SHFACE_BASE || BASE) + 'face_mesh.js'; s.crossOrigin = 'anonymous';
    s.onload = () => res(init()); s.onerror = () => rej(new Error('face finder did not load')); document.head.appendChild(s);
  });
  function init() {
    fm = new window.FaceMesh({ locateFile: f => (window.SHFACE_BASE || BASE) + f });
    fm.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    fm.onResults(r => { const p = pending; pending = null; if (p) p(r); });
    return fm;
  }
  const avg = (L, ids, W, H) => { let x = 0, y = 0; for (const i of ids) { x += L[i].x; y += L[i].y; } return [x / ids.length * W, y / ids.length * H]; };
  // subject's left eye = image right (non-mirrored photo)
  const EYE_L = [362, 263, 386, 374], EYE_R = [33, 133, 159, 145];
  async function crop(img, size = 384) {
    const f = await load();
    const r = await new Promise(res => { pending = res; f.send({ image: img }); });
    const L = r && r.multiFaceLandmarks && r.multiFaceLandmarks[0]; if (!L) return null;
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    const el = avg(L, EYE_L, W, H), er = avg(L, EYE_R, W, H), ed = Math.hypot(el[0] - er[0], el[1] - er[1]); if (ed < 12) return null;
    const ang = Math.atan2(el[1] - er[1], el[0] - er[0]), mid = [(el[0] + er[0]) / 2, (el[1] + er[1]) / 2];
    // square around the face: eyes on a level line 38% from the top, eye distance = 36% of the width
    const side = ed / 0.36, c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    // and the mouth always 72% from the top (stretched up or down a little), so the 3D head can line up eyes and mouth
    const mo = avg(L, [13, 14, 78, 308], W, H), dy = (-(mo[0] - mid[0]) * Math.sin(ang) + (mo[1] - mid[1]) * Math.cos(ang)) * size / side;
    const sy = Math.min(1.4, Math.max(0.7, dy > 1 ? 0.34 * size / dy : 1));
    g.translate(size / 2, size * 0.38); g.scale(1, sy); g.rotate(-ang); g.scale(size / side, size / side); g.translate(-mid[0], -mid[1]); g.drawImage(img, 0, 0);
    let out = c.toDataURL('image/jpeg', 0.85); if (out.length > 120000) out = c.toDataURL('image/jpeg', 0.7);
    return { img: out, le: [0.68, 0.38], re: [0.32, 0.38], mo: [0.5, 0.72] };
  }
  window.SHFace = { crop, load };
})();
