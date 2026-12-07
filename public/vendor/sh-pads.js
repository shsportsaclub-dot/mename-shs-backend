/**
 * ============================================================================
 * SCORING HEROES 3D — STANDALONE PRO CRICKET BATTING PADS MODULE
 * ============================================================================
 * Same style as the helmet module (sh-helmet.js). The LockedPadsAPI block at the
 * end is the owner's own code, unchanged. Above it: the pad itself.
 *
 *  - derivePadsColorsFromJersey: pad colours from the team jersey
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

      // 1. SH SCORING HEROES badge for the knee roll
      function makePadBadgeTex(accentHex, darkHex) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 128;
        const g = c.getContext('2d');
        g.clearRect(0, 0, 256, 128);
        g.fillStyle = darkHex || '#0f2d6b';
        g.beginPath();
        g.roundRect(6, 10, 244, 108, 22);
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = accentHex || '#1d74d8';
        g.stroke();
        g.fillStyle = '#ffffff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'italic 900 52px Arial Black, Arial, sans-serif';
        g.fillText('SH', 128, 52);
        g.font = '900 20px Arial, sans-serif';
        g.fillText('SCORING HEROES', 128, 96);
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
      }

      // 2. Light leather grain for the pad face
      function makePadLeatherTex(baseHex) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 256;
        const g = c.getContext('2d');
        g.fillStyle = baseHex || '#f7f7f4';
        g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.05)';
          g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
        }
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        tex.wrapS = T.RepeatWrapping;
        tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(2, 3);
        return tex;
      }

      // 3. Pad colours from the jersey: white pad, team-colour trim and straps
      function derivePadsColorsFromJersey(jerseyCfg = {}) {
        const primary = jerseyCfg.jerseyPrimary || jerseyCfg.accent || '#1d74d8';
        const secondary = jerseyCfg.jerseySecondary || jerseyCfg.trim || '#f97316';
        const dark = jerseyCfg.jerseyDark || jerseyCfg.sole || '#0f2d6b';
        const keeping = jerseyCfg.keeping === true || jerseyCfg.subMode === 'KEEPING';
        return {
          face: keeping ? '#ece7d6' : '#f7f7f4',
          bolster: keeping ? '#e1d9c2' : '#eef0f5',
          accent: primary,
          trim: secondary,
          strap: dark,
          side: jerseyCfg.side || 'LEFT'
        };
      }

      // 4. One pro batting pad
      function buildCricketPads(opts = {}) {
        const faceHex = opts.face || '#f7f7f4';
        const bolsterHex = opts.bolster || '#eef0f5';
        const accentHex = opts.accent || '#1d74d8';
        const trimHex = opts.trim || '#f97316';
        const strapHex = opts.strap || '#0f2d6b';
        const outer = opts.side === 'RIGHT' ? -1 : 1;
        const CZ = -0.05;

        const padRoot = new T.Group();
        padRoot.name = 'cricket_pad_mesh';

        const faceMat = new T.MeshStandardMaterial({ color: '#ffffff', map: makePadLeatherTex(faceHex), roughness: 0.6, metalness: 0.02 });
        const bolsterMat = new T.MeshStandardMaterial({ color: bolsterHex, roughness: 0.55, metalness: 0.02 });
        const accentMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.5, metalness: 0.05 });
        const trimMat = new T.MeshStandardMaterial({ color: trimHex, roughness: 0.5, metalness: 0.05 });
        const strapMat = new T.MeshStandardMaterial({ color: strapHex, roughness: 0.72, metalness: 0.02 });
        const linerMat = new T.MeshStandardMaterial({ color: strapHex, roughness: 0.85, side: T.BackSide });
        const buckleMat = new T.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.22, metalness: 0.88 });
        const stitchMat = new T.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.7 });

        const shellPart = (rt, rb, h, a0, a1, mat, y, seg) => {
          const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 32, 6, true, a0, a1 - a0), mat);
          m.position.set(0, y, CZ);
          padRoot.add(m);
          return m;
        };

        // A. Main shell wrapped round the shin, inner lining in the strap colour
        shellPart(0.092, 0.082, 0.4, -1.85, 1.85, faceMat, 0);
        shellPart(0.0905, 0.0805, 0.4, -1.85, 1.85, linerMat, 0);

        // B. Instep flap over the top of the foot, with the ankle cut-outs either side
        const instep = shellPart(0.082, 0.072, 0.075, -1.2, 1.2, faceMat, -0.237);
        instep.material = faceMat;

        // C. Seven raised vertical bolsters following the curve, each with a stitch line
        for (let k = -3; k <= 3; k++) {
          const a = k * 0.3;
          const r = 0.094;
          const b = new T.Mesh(new T.CapsuleGeometry(0.017, 0.31, 6, 12), bolsterMat);
          b.scale.set(1, 1, 0.6);
          b.position.set(Math.sin(a) * r, -0.03, CZ + Math.cos(a) * r);
          b.rotation.y = a;
          padRoot.add(b);
          const st = new T.Mesh(new T.BoxGeometry(0.0016, 0.3, 0.0016), stitchMat);
          st.position.set(Math.sin(a + 0.15) * (r + 0.006), -0.03, CZ + Math.cos(a + 0.15) * (r + 0.006));
          padRoot.add(st);
        }

        // D. Side wings: the flat outer edge that protects the side of the leg
        [-1, 1].forEach((sd) => {
          const w = new T.Mesh(new T.BoxGeometry(0.012, 0.34, 0.05), bolsterMat);
          w.position.set(sd * 0.088, -0.02, CZ + 0.035);
          w.rotation.y = sd * -0.5;
          padRoot.add(w);
        });

        // E. Knee roll with the SH SCORING HEROES badge on the front
        const kneeRoll = new T.Mesh(new T.TorusGeometry(0.094, 0.028, 12, 32, 3.4), faceMat);
        kneeRoll.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.7);
        kneeRoll.position.set(0, 0.165, CZ);
        kneeRoll.scale.set(1, 1, 0.9);
        padRoot.add(kneeRoll);

        const badgeGeo = new T.PlaneGeometry(0.07, 0.035, 8, 4);
        const bp = badgeGeo.attributes.position;
        for (let i = 0; i < bp.count; i++) bp.setZ(i, -(bp.getX(i) * bp.getX(i)) * 6);
        badgeGeo.computeVertexNormals();
        const badgeMat = new T.MeshStandardMaterial({ map: makePadBadgeTex(accentHex, strapHex), transparent: true, alphaTest: 0.05, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -4 });
        const badge = new T.Mesh(badgeGeo, badgeMat);
        badge.position.set(0, 0.165, CZ + 0.124);
        padRoot.add(badge);

        // F. Top flap above the knee with the team-colour trim on its edge
        shellPart(0.098, 0.094, 0.08, -1.6, 1.6, faceMat, 0.235);
        const flapTrim = new T.Mesh(new T.TorusGeometry(0.1, 0.011, 8, 28, 3.2), accentMat);
        flapTrim.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.6);
        flapTrim.position.set(0, 0.277, CZ);
        padRoot.add(flapTrim);

        // G. Team-colour stripe down the outer bolster
        const stripe = new T.Mesh(new T.BoxGeometry(0.006, 0.3, 0.012), trimMat);
        stripe.position.set(outer * Math.sin(0.9) * 0.112, -0.03, CZ + Math.cos(0.9) * 0.112);
        stripe.rotation.y = outer * 0.9;
        padRoot.add(stripe);

        // H. Three straps round the back of the calf, buckles on the outer side
        [-0.18, -0.04, 0.09].forEach((y) => {
          const strap = new T.Mesh(new T.TorusGeometry(0.086, 0.009, 6, 24, 3.0), strapMat);
          strap.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - 1.5);
          strap.scale.set(1, 1, 2.2);
          strap.position.set(0, y, CZ);
          padRoot.add(strap);
          const buckle = new T.Mesh(new T.BoxGeometry(0.012, 0.026, 0.022), buckleMat);
          buckle.position.set(outer * 0.093, y, CZ - 0.01);
          padRoot.add(buckle);
          const tab = new T.Mesh(new T.BoxGeometry(0.008, 0.018, 0.03), strapMat);
          tab.position.set(outer * 0.096, y, CZ - 0.035);
          padRoot.add(tab);
        });

        // I. Binding along the bottom edges in the jersey colour
        shellPart(0.0835, 0.0815, 0.018, -1.85, 1.85, accentMat, -0.2);
        shellPart(0.075, 0.073, 0.016, -1.2, 1.2, accentMat, -0.272);

        // Dynamic colour updater (used by syncToJersey)
        padRoot.userData.setColors = ({ face, bolster, accent, trim, strap } = {}) => {
          if (face) {
            faceMat.map = makePadLeatherTex(face);
            faceMat.needsUpdate = true;
          }
          if (bolster) bolsterMat.color.set(bolster);
          if (accent) {
            accentMat.color.set(accent);
            badgeMat.map = makePadBadgeTex(accent, strap || strapHex);
            badgeMat.needsUpdate = true;
          }
          if (trim) trimMat.color.set(trim);
          if (strap) {
            strapMat.color.set(strap);
            linerMat.color.set(strap);
          }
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
