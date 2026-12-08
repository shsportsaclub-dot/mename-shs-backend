/**
 * ============================================================================
 * SCORING HEROES 3D — STANDALONE PRO CRICKET BATTING PADS MODULE
 * ============================================================================
 * Same style as the helmet module (sh-helmet.js). The LockedPadsAPI block at the
 * end is the owner's own code, unchanged. Above it: the pad itself.
 *
 *  - derivePadsColorsFromJersey: the SH pad photo carries its own colours (keepers get a cream tint)
 *  - buildCricketPads: one pad. Local frame: +y up the leg (about -0.28 .. +0.31),
 *    +z the front of the shin, the leg sits inside around z = -0.05.
 *    opts.side 'LEFT' | 'RIGHT' puts the strap buckles on the outer side.
 *
 * Usage:
 *   const pad = ScoringHeroesPads.create({ jerseyPrimary:'#1d74d8', jerseySecondary:'#f97316', jerseyDark:'#0f2d6b', side:'LEFT' });
 *   ScoringHeroesPads.syncToJersey(pad, newJerseyConfig);
 * ============================================================================
 */
(function (global) {
      const T = global.THREE;

      // Built dot to dot from the owner's SH pad photo: the photo itself is the pad's skin (front, inside and strap),
      // and a height map scanned from the photo's shading raises the bolsters, flap and knee roll and sinks the grooves.
      const BASE = global.SH_VENDOR_BASE || '/vendor/';
      const HX = 60, HY = 136;   // scanned height map: 60 x 136 samples over the pad face (0 = groove/edge, 255 = top of a bolster)
      const HMAP = Uint8Array.from(atob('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'), (c) => c.charCodeAt(0));
      const hAt = (u, v) => {   // bilinear sample, u/v in 0..1, v = 0 at the top of the pad
        const x = Math.min(HX - 1.001, Math.max(0, u * (HX - 1))), y = Math.min(HY - 1.001, Math.max(0, v * (HY - 1)));
        const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, I = (i, j) => HMAP[j * HX + i] / 255;
        return I(x0, y0) * (1 - fx) * (1 - fy) + I(x0 + 1, y0) * fx * (1 - fy) + I(x0, y0 + 1) * (1 - fx) * fy + I(x0 + 1, y0 + 1) * fx * fy;
      };
      const texCache = {};
      // The photo's navy and maroon are repainted in the team's colours (same shading, same design), so each team's pads match its jersey.
      const NAVY_REF = 52, RED_REF = 70;   // average brightness of the photo's navy and maroon
      const lumOf = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
      const rgbOf = (hex) => { const h = new T.Color(hex).getHexString(); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
      const WHITE_REF = 225;   // the photo's white padding, so its folds and shading carry over onto the team colour
      function recolor(img, navyHex, redHex, bodyHex) {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        if (!navyHex && !redHex && !bodyHex) return c;
        const d = g.getImageData(0, 0, c.width, c.height), p = d.data, N = navyHex ? rgbOf(navyHex) : null, R = redHex ? rgbOf(redHex) : null, B = bodyHex ? rgbOf(bodyHex) : null;
        for (let i = 0; i < p.length; i += 4) {
          const r = p[i], gg = p[i + 1], b = p[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
          if (mx < 25) continue;   // black stays black
          if (mx - mn < 0.22 * mx) {   // the white body takes the jersey colour, keeping the photo's shading
            if (B && mx >= 120) { const k = Math.max(0.45, Math.min(1.12, lumOf(r, gg, b) / WHITE_REF)); for (let j = 0; j < 3; j++) p[i + j] = Math.min(255, Math.round(B[j] * k + (k > 1 ? (k - 1) * 255 : 0))); }
            continue;
          }
          let h = 0; const dd = mx - mn;
          if (mx === r) h = ((gg - b) / dd + 6) % 6; else if (mx === gg) h = (b - r) / dd + 2; else h = (r - gg) / dd + 4;
          h *= 60;
          const isRed = h > 300 || h < 40, isNavy = h > 190 && h < 280;
          const T2 = isRed ? R : isNavy ? N : null; if (!T2) continue;
          const sat = Math.min(1, dd / mx / 0.6), k = lumOf(r, gg, b) / (isRed ? RED_REF : NAVY_REF);
          const sc = Math.max(0.25, Math.min(2.4, k));
          for (let j = 0; j < 3; j++) { const v = Math.min(255, T2[j] * sc); p[i + j] = Math.round(p[i + j] * (1 - sat) + v * sat); }
        }
        g.putImageData(d, 0, 0);
        return c;
      }
      const photoTex = (file, flip, cols) => {
        const navy = cols && cols.navy, red = cols && cols.maroon, body = cols && cols.body, k = file + (flip ? '|f' : '') + '|' + (navy || '') + '|' + (red || '') + '|' + (body || '');
        if (texCache[k]) return texCache[k];
        const t = new T.CanvasTexture(document.createElement('canvas'));
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 8;
        if (flip) { t.wrapS = T.RepeatWrapping; t.repeat.x = -1; }
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => { t.image = recolor(img, navy, red, body); t.dispose(); t.needsUpdate = true; };   // dispose: a pad drawn before its photo arrived has a GPU texture of the old size, which cannot take the new picture (it stays black)
        img.src = BASE + file;
        return (texCache[k] = t);
      };
      // a team colour that is too light (white Test kit) would wash the logos out: fall back to the photo's own colour
      const usable = (hex) => { if (!hex) return null; const [r, g, b] = rgbOf(hex); return lumOf(r, g, b) > 200 ? null : hex; };

      const near = (a, b) => { const A = rgbOf(a), B = rgbOf(b); return Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]) < 90; };
      // Pad colours from the jersey: the white body takes the jersey colour, the photo's navy the team's dark colour, its maroon a white or contrast stripe.
      // A white (Test) kit keeps white pads with the team colours on the logos.
      function derivePadsColorsFromJersey(jerseyCfg = {}) {
        const keeping = jerseyCfg.keeping === true || jerseyCfg.subMode === 'KEEPING';
        const body = usable(jerseyCfg.jerseyPrimary);
        if (!body) return { tint: keeping ? '#f6efdc' : '#ffffff', navy: usable(jerseyCfg.jerseyDark), maroon: usable(jerseyCfg.jerseySecondary), body: null, side: jerseyCfg.side || 'LEFT' };
        let navy = usable(jerseyCfg.jerseyDark); if (!navy || near(navy, body)) navy = '#ffffff';
        let maroon = jerseyCfg.jerseyAccent && !near(jerseyCfg.jerseyAccent, body) ? jerseyCfg.jerseyAccent : '#ffffff';
        return { tint: '#ffffff', navy, maroon, body, side: jerseyCfg.side || 'LEFT' };
      }

      // One pad. Local frame: +y up the leg (-0.29 .. +0.31), +z the front of the shin, the leg sits inside round z = -0.05.
      function buildCricketPads(opts = {}) {
        const outer = opts.side === 'RIGHT' ? -1 : 1;
        const CZ = -0.05, Y0 = -0.29, HH = 0.6, A = 1.7, NX = 61, NY = 141, DEPTH = 0.017, XS = 1.42;   // a real pad is wider than the leg and flatter across the front
        const padRoot = new T.Group();
        padRoot.name = 'cricket_pad_mesh';
        const baseR = (v) => 0.088 + (1 - v) * 0.007 + (v < 0.2 ? (0.2 - v) * 0.06 : 0) + (v > 0.2 && v < 0.37 ? 0.006 * Math.sin((v - 0.2) / 0.17 * Math.PI) : 0) + (v > 0.92 ? (v - 0.92) * 0.12 : 0);
        const pos = new Float32Array(NX * NY * 3), uv = new Float32Array(NX * NY * 2), idx = [];
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
          const u = i / (NX - 1), v = j / (NY - 1), th = (u - 0.5) * 2 * A * outer, r = baseR(v) + hAt(outer > 0 ? u : 1 - u, v) * DEPTH, k = j * NX + i;
          pos[k * 3] = Math.sin(th) * r * XS;
          pos[k * 3 + 1] = Y0 + (1 - v) * HH;
          pos[k * 3 + 2] = CZ + Math.cos(th) * r;
          uv[k * 2] = outer > 0 ? u : 1 - u;
          uv[k * 2 + 1] = 1 - v;
        }
        for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
          const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
          if (outer > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const frontMat = new T.MeshStandardMaterial({ map: photoTex('sh-pad-front.webp', false, opts), color: opts.tint || '#ffffff', transparent: true, alphaTest: 0.5, roughness: 0.55, metalness: 0.02, side: T.FrontSide });
        const backMat = new T.MeshStandardMaterial({ map: photoTex('sh-pad-back.webp', true, opts), alphaMap: photoTex('sh-pad-front.webp'), alphaTest: 0.5, roughness: 0.75, side: T.BackSide });
        padRoot.add(new T.Mesh(geo, frontMat), new T.Mesh(geo, backMat));

        // where the pad's two side edges are (local frame), and a strap band that runs from one edge round the back of the calf to the other
        const EX = Math.sin(A) * baseR(0.5) * XS, EZ = CZ + Math.cos(A) * baseR(0.5), LEGC = -0.045;
        const strapGeo = (y, legR = 0.08) => {   // legR: how far the back of his calf (trousers included) is from the leg's centre
          const N = 40, P = [], U = [], I = [], a = EX, b = Math.max(0.02, EZ - (LEGC - legR - 0.006));
          for (let k = 0; k <= N; k++) { const f = k / N * Math.PI, x = a * Math.cos(f), z = EZ - b * Math.sin(f);
            P.push(x, y - 0.018, z, x, y + 0.018, z); U.push(k / N, 0, k / N, 1);
            if (k < N) { const q = k * 2; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
          const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
        };
        // three white SH SPORTS straps (cut from the photo) round the back of the calf: buckle on the inner side, SH tab on the outer side
        const strapTex = photoTex('sh-pad-strap.webp', false, opts);
        const strapMat = new T.MeshStandardMaterial({ map: strapTex, roughness: 0.6, side: T.DoubleSide });
        const buckleMat = new T.MeshStandardMaterial({ color: '#d7dee8', roughness: 0.25, metalness: 0.85 });
        const bands = [];
        // once the pad knows his leg (shdress measures it), the straps are pulled in to sit just on the back of the calf
        padRoot.userData.fitStraps = (legR) => { if (!(legR > 0.03 && legR < 0.2)) return; for (const bd of bands) { bd.geometry.dispose(); bd.geometry = strapGeo(bd.userData.y, legR); } };
        [0.27, 0.5, 0.79].forEach((v) => {
          const y = Y0 + (1 - v) * HH;
          // the strap is pulled tight: it leaves the pad's side edges and runs close round the back of the calf (a loose strap would let the pad slip)
          const band = new T.Mesh(strapGeo(y), strapMat); band.userData.y = y; bands.push(band);
          padRoot.add(band);
          const loop = new T.Mesh(new T.TorusGeometry(0.008, 0.002, 6, 14), buckleMat);
          loop.rotation.y = Math.PI / 2;
          loop.position.set(-outer * EX * 0.96, y, EZ - 0.012);
          padRoot.add(loop);
        });

        padRoot.userData.setColors = (cols = {}) => {
          if (cols.tint) frontMat.color.set(cols.tint);
          frontMat.map = photoTex('sh-pad-front.webp', false, cols);
          backMat.map = photoTex('sh-pad-back.webp', true, cols);
          strapMat.map = photoTex('sh-pad-strap.webp', false, cols);
          frontMat.needsUpdate = backMat.needsUpdate = strapMat.needsUpdate = true;
        };
        return padRoot;
      }

      // Export Locked & Frozen Pads Module API (Production Final Lock v1.0)
      const LockedPadsAPI = Object.freeze({
        LOCKED: true,
        VERSION: '1.0.0-LOCKED',
        create: (jerseyCfg) => buildCricketPads(derivePadsColorsFromJersey(jerseyCfg)),
        createPair: (jerseyCfg) => {
          const opts = derivePadsColorsFromJersey(jerseyCfg);
          const pair = new T.Group();
          pair.name = 'scoring_heroes_pads_pair';
          const leftPad = buildCricketPads({ ...opts, side: 'LEFT' });
          leftPad.position.set(-0.135, 0, 0);
          const rightPad = buildCricketPads({ ...opts, side: 'RIGHT' });
          rightPad.position.set(0.135, 0, 0);
          rightPad.rotation.y = Math.PI;
          pair.add(leftPad, rightPad);
          return pair;
        },
        buildRaw: buildCricketPads,
        deriveColors: derivePadsColorsFromJersey,
        syncToJersey: (padsMesh, jerseyCfg) => {
          const colors = derivePadsColorsFromJersey(jerseyCfg);
          if (padsMesh && padsMesh.userData && padsMesh.userData.setColors) {
            padsMesh.userData.setColors(colors);
          }
          if (padsMesh && padsMesh.traverse) {
            padsMesh.traverse((child) => {
              if (child.userData && child.userData.setColors) {
                child.userData.setColors(colors);
              }
            });
          }
        }
      });

      Object.defineProperty(global, 'ScoringHeroesPads', {
        value: LockedPadsAPI,
        writable: false,
        configurable: false
      });
    })(window);
