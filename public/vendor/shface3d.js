/* Scoring Heroes: a person's real face on the 3D head. The face photo (eyes levelled, eye distance = 36% of the image, eyes 38% and mouth 72%
   from the top: made on the phone by shface.js) is projected onto the front of the head, lined up on the avatar's own eyes and mouth.
   Brows and lashes come from the photo, so the 3D ones are hidden; above the brows the photo fades out so the 3D hairline shows.
   Used by the profile 360° viewer and by the game/broadcast players. */
export async function paintFace(THREE, root, blob, fit, options = {}) {
  if (!blob || !root) return false;
  fit = fit || blob.fit || null;
  const owner = options.owner || root;
  owner.userData ||= {};
  const requestId = options.requestId ?? ((owner.userData.faceRequestId || 0) + 1);
  owner.userData.faceRequestId = requestId;
  const bmp = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  const isAvatarInScene = () => {
    if (!root || root.userData?.isDisposed || owner.userData.isDisposed) return false;
    let current = root;
    while (current.parent) current = current.parent;
    return current.isScene === true;
  };
  const stillCurrent = () => owner.userData.faceRequestId === requestId &&
    !owner.userData.isDisposed && root &&
    (() => { let n=root; while(n){if(n===owner)return true;n=n.parent} return root===owner; })() &&
    isAvatarInScene();
  if (!stillCurrent()) { bmp.close?.(); return false; }
  cleanupPaintState(root);
  const tex = new THREE.Texture(bmp); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  const avg = (src, x0, y0, w, h) => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(src, x0, y0, w, h, 0, 0, 16, 16); const d = x.getImageData(0, 0, 16, 16).data; let a = [0, 0, 0], n = 0; for (let i = 0; i < d.length; i += 4) { a[0] += d[i]; a[1] += d[i + 1]; a[2] += d[i + 2]; n++; } return new THREE.Color().setRGB(a[0] / n / 255, a[1] / n / 255, a[2] / n / 255, THREE.SRGBColorSpace); };
  const W = bmp.width, H = bmp.height, photo = avg(bmp, W * 0.3, H * 0.3, W * 0.4, H * 0.25);   // cheeks + nose (image is flipped: lower half of the face sits higher)
  const eyes = [], skins = []; let mouth = null;
  root.traverse(m => { if (!m.isMesh || !m.material) return; const n = m.material.name; if (n === 'Eyes') eyes.push(m); else if (n === 'Mouth') mouth = m; else if (n === 'Skin' || n === 'Skin details') skins.push(m); else if (n === 'Eyebrows' || n === 'Eyelashes') m.visible = false; });
  if (!eyes.length || !skins.length) { tex.dispose(); bmp.close?.(); return false; }
  // the body parts share one vertex buffer: the eye vertices are the ones the Eyes part's triangles use
  const P = eyes[0].geometry.attributes.position, I = eyes[0].geometry.index, ids = [...new Set(I ? Array.from(I.array) : Array.from({ length: P.count }, (_, i) => i))];
  let cx = 0; for (const i of ids) cx += P.getX(i); cx /= ids.length;
  const L = new THREE.Vector3(), Rr = new THREE.Vector3(); let nl = 0, nr = 0; const v = new THREE.Vector3();
  for (const i of ids) { v.fromBufferAttribute(P, i); if (v.x > cx) { L.add(v); nl++; } else { Rr.add(v); nr++; } } L.divideScalar(nl || 1); Rr.divideScalar(nr || 1);
  const X = L.clone().sub(Rr), ed = X.length(); X.normalize(); // face direction: the eyes sit at the front of the head, so the head's middle (skin at eye height) is behind them
  const hm = L.clone().add(Rr).multiplyScalar(0.5); let hz = 0, hn = 0; { const SP = skins[0].geometry.attributes.position; for (let i = 0; i < SP.count; i++) { const y = SP.getY(i), x = SP.getX(i); if (Math.abs(y - hm.y) < ed && Math.abs(x - hm.x) < ed * 1.3) { hz += SP.getZ(i); hn++; } } }
  const F = new THREE.Vector3(0, 0, hn && hm.z < hz / hn ? -1 : 1), Y = new THREE.Vector3().crossVectors(F, X).normalize(); F.crossVectors(X, Y).normalize();
  if (Y.y < 0) Y.negate();
  const mid = L.clone().add(Rr).multiplyScalar(0.5);
  // mouth: the photo mouth sits 72% down the image; stretch the picture up/down so it lands on the 3D mouth
  let sv = 0.36 / ed, mDrop = 0.9 * ed; const mm = mouth && mouth.geometry.index; if (mm) { const mi = [...new Set(Array.from(mm.array))], c = new THREE.Vector3(); for (const i of mi) c.add(v.fromBufferAttribute(P, i)); c.divideScalar(mi.length);
    const drop = c.clone().sub(mid).dot(Y); if (drop < -0.4 * ed) mDrop = -drop; if (drop < -0.3 * ed) sv = Math.min(1.5, Math.max(0.6, (0.34 / -drop) / (0.36 / ed))) * (0.36 / ed); }
  // face shape: the photo's own cheek width (at the eyes) and jaw width (at the mouth) are put on the 3D head's cheeks and jaw.
  // The middle of the face (eyes, nose, mouth) stays locked on the 3D eyes; only the part outside the eyes is widened or narrowed.
  let rc = 1, rj = 1;
  if (fit) { const SP = skins[0].geometry.attributes.position, w = [0, 0], d = new THREE.Vector3();
    for (let i = 0; i < SP.count; i++) { d.fromBufferAttribute(SP, i).sub(mid); if (d.dot(F) < -0.55 * ed) continue; const y = -d.dot(Y), x = Math.abs(d.dot(X));
      if (Math.abs(y) < 0.18 * ed) w[0] = Math.max(w[0], x); else if (Math.abs(y - mDrop) < 0.18 * ed) w[1] = Math.max(w[1], x); }
    const ratio = (photoHalf, meshHalf) => meshHalf > 0.6 * ed ? Math.min(1.6, Math.max(0.6, (photoHalf / 0.36 - 0.5) / (meshHalf / ed - 0.5))) : 1;
    rc = ratio(fit.cw, w[0]); rj = ratio(fit.jw, w[1]); try { window.__faceW = [w[0] / ed, w[1] / ed]; } catch (e) {} }
  // the photo is used only inside its own face outline (a little inside the cheeks and chin, so no background comes in)
  const ovB = fit ? Math.min(1.0, fit.ch - 0.01) : 1.0, ov = fit ? new THREE.Vector3(Math.min(0.42, Math.max(0.3, fit.cw - 0.035)), (0.06 + ovB) / 2, (ovB - 0.06) / 2) : new THREE.Vector3(0.37, 0.53, 0.47);
  try { window.__faceFit = { rc: +rc.toFixed(3), rj: +rj.toFixed(3), ov: ov.toArray().map(x => +x.toFixed(3)) }; } catch (e) {}
  let skinCol = new THREE.Color(1, 1, 1); const sm = skins[0].material; if (sm.map && sm.map.image) { try { const im = sm.map.image; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data; let a = [0, 0, 0], n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 60) { a[0] += d[i]; a[1] += d[i + 1]; a[2] += d[i + 2]; n++; }   // whole skin texture, no empty corners
      if (n > 20) skinCol = new THREE.Color().setRGB(a[0] / n / 255, a[1] / n / 255, a[2] / n / 255, THREE.SRGBColorSpace); } catch (e) {} }
  // keep the photo's own colours (that is the likeness) and bring the rest of the body's skin to the same tone so the face has no edge
  const gain = new THREE.Vector3(1, 1, 1), tint = new THREE.Vector3(photo.r / Math.max(0.02, skinCol.r), photo.g / Math.max(0.02, skinCol.g), photo.b / Math.max(0.02, skinCol.b)).clampScalar(0.2, 1.6);   // new skin colour = photo / texture
  const U = { fTex: { value: tex }, fM: { value: mid }, fX: { value: X }, fY: { value: Y }, fF: { value: F }, fEd: { value: ed }, fSv: { value: sv }, fGain: { value: gain }, fRc: { value: rc }, fRj: { value: rj }, fOv: { value: ov } };
  const painted = [];
  root.userData ||= {};
  root.userData.__shFaceState = { tex, bmp, painted };
  for (const m of [...skins, ...eyes]) {
    const original = m.material;
    const mat = m.material = original.clone();
    painted.push({ mesh: m, original, painted: mat });
    const isEye = mat.name === 'Eyes', prev = mat.onBeforeCompile;
    if (!isEye) mat.color.setRGB(tint.x, tint.y, tint.z);
    mat.onBeforeCompile = (sh, rr) => { if (prev) prev.call(mat, sh, rr); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vFP;\nvarying vec3 vFN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFP = position; vFN = normal;');
      sh.fragmentShader = 'varying vec3 vFP;\nvarying vec3 vFN;\nuniform sampler2D fTex;\nuniform vec3 fM,fX,fY,fF,fGain;\nuniform float fEd, fSv, fRc, fRj;\nuniform vec3 fOv;\nvec2 fUV(vec3 d) { float t = dot(d, fX) / fEd, v = 0.38 - dot(d, fY) * fSv, a = abs(t), r = mix(fRc, fRj, smoothstep(0.38, 0.72, v)); if (a > 0.5) a = 0.5 + (a - 0.5) * r; return vec2(0.5 + sign(t) * a * 0.36, v); }\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 d = vFP - fM; vec2 fuv = fUV(d); float u = fuv.x, v = fuv.y;
        float face = smoothstep(0.05, 0.5, dot(normalize(vFN), fF)) * step(-0.9 * fEd, dot(d, fF));
        float oval = 1.0 - smoothstep(0.78, 1.0, length(vec2((u - 0.5) / fOv.x, (v - fOv.y) / fOv.z)));
        float k = ${isEye ? '1.0' : 'face * oval * smoothstep(0.15, 0.26, v)'} * step(0.0, u) * step(u, 1.0) * step(0.0, v) * step(v, 1.0);
        vec3 ph = texture2D(fTex, vec2(u, 1.0 - v)).rgb * fGain;
        diffuseColor.rgb = mix(diffuseColor.rgb, ph, k); }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 d = vFP - fM; vec2 fuv = fUV(d); float u = fuv.x, v = fuv.y;
        float k = ${isEye ? '1.0' : '(1.0 - smoothstep(0.78, 1.0, length(vec2((u - 0.5) / fOv.x, (v - fOv.y) / fOv.z)))) * smoothstep(0.15, 0.26, v)'} * smoothstep(0.05, 0.5, dot(normalize(vFN), fF)) * step(0.0, u) * step(u, 1.0) * step(0.0, v) * step(v, 1.0);
        totalEmissiveRadiance += texture2D(fTex, vec2(u, 1.0 - v)).rgb * k * 0.18; }`);
    };
    mat.customProgramCacheKey = () => 'shface-' + mat.name + (prev ? '+' : '');
  }
  if (!stillCurrent()) { cleanupPaintState(root); return false; }
  return true;
}

function cleanupPaintState(root) {
  const state = root?.userData?.__shFaceState;
  if (!state) return;
  for (const item of state.painted || []) {
    if (item.mesh && item.mesh.material === item.painted) item.mesh.material = item.original;
    item.painted?.dispose?.();
  }
  state.tex?.dispose?.();
  state.bmp?.close?.();
  delete root.userData.__shFaceState;
}

export function cleanupFace(root) {
  if (!root) return;
  root.userData ||= {};
  root.userData.isDisposed = true;
  root.userData.faceRequestId = (root.userData.faceRequestId || 0) + 1;
  cleanupPaintState(root);
  root.traverse?.(obj => {
    if (obj !== root && obj.userData?.__shFaceState) {
      obj.userData.isDisposed = true;
      obj.userData.faceRequestId = (obj.userData.faceRequestId || 0) + 1;
      cleanupPaintState(obj);
    }
  });
}
