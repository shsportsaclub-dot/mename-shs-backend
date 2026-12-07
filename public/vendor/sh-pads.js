/**
 * ============================================================================
 * SCORING HEROES 3D — STANDALONE PRO CRICKET BATTING PADS MODULE
 * ============================================================================
 * Same style as the helmet module (sh-helmet.js). The LockedPadsAPI block at the
 * end is the owner's own code, unchanged. Above it: the pad itself.
 *
 *  - derivePadsColorsFromJersey: the SH pad colours (white, navy, maroon), team can override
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

      // Design taken from the owner's SH pad photo: white pad, tall flap with "SH", knee roll with the red/navy SH swoosh,
      // five white bolsters, navy-to-maroon outer wing with "SH SPORTS", tagline on the inner edge, swoosh at the foot,
      // two lobes over the foot; back: navy/maroon padding, white centre with "SH SPORTS", three white SH SPORTS straps.
      const W = 512, H = 1024;

      // 1. The red/navy SH swoosh (two blades)
      function drawSwoosh(g, cx, cy, s, red, navy) {
        g.save();
        g.translate(cx, cy);
        g.scale(s, s);
        g.fillStyle = red;
        g.beginPath();
        g.moveTo(-40, 8);
        g.bezierCurveTo(-30, -24, 6, -42, 46, -46);
        g.bezierCurveTo(20, -30, 4, -14, -6, 6);
        g.closePath();
        g.fill();
        g.fillStyle = navy;
        g.beginPath();
        g.moveTo(-30, 46);
        g.bezierCurveTo(-4, 40, 26, 22, 40, -6);
        g.lineTo(6, -6);
        g.bezierCurveTo(-2, 16, -16, 32, -30, 46);
        g.closePath();
        g.fill();
        g.restore();
      }

      // 2. Pad outline on the canvas: rounded flap top, two lobes over the foot
      function padOutline(g) {
        g.beginPath();
        g.moveTo(0, 280);
        g.bezierCurveTo(30, 60, 150, 14, 256, 14);
        g.bezierCurveTo(362, 14, 482, 60, 512, 280);
        g.lineTo(512, 960);
        g.quadraticCurveTo(512, 1010, 440, 1012);
        g.quadraticCurveTo(350, 1012, 330, 950);
        g.quadraticCurveTo(256, 910, 182, 950);
        g.quadraticCurveTo(162, 1012, 72, 1012);
        g.quadraticCurveTo(0, 1010, 0, 960);
        g.closePath();
      }

      // 3. Front face texture (outer = +1: outer side on the right of the canvas)
      function makePadFrontTex(c0, outer) {
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const g = c.getContext('2d');
        g.clearRect(0, 0, W, H);
        g.save();
        padOutline(g);
        g.clip();
        g.fillStyle = c0.face;
        g.fillRect(0, 0, W, H);
        for (let i = 0; i < 4000; i++) {
          g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.05)';
          g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
        }
        const groove = (x0, y0, x1, y1) => {
          g.strokeStyle = 'rgba(120,130,150,0.35)';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.stroke();
        };
        const ox = (x) => (outer > 0 ? x : W - x);   // mirror for the other leg
        // embossed SH at the top of the flap
        g.fillStyle = 'rgba(150,160,175,0.6)';
        g.font = 'italic 900 70px Arial Black, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SH', 256, 82);
        // soft shading under the knee roll and the flap bolsters
        g.fillStyle = 'rgba(0,0,0,0.06)';
        g.fillRect(0, 296, W, 10);
        g.fillRect(0, 426, W, 10);
        // inner side: the big SH swoosh, tagline running up the inner edge
        drawSwoosh(g, ox(112), 600, 1.25, c0.maroon, c0.navy);
        g.save();
        g.translate(ox(62), 830);
        g.rotate(outer > 0 ? -Math.PI / 2 : Math.PI / 2);
        g.fillStyle = 'rgba(100,110,128,0.85)';
        g.font = '700 17px Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText('PLAY ANY THING. TRUST ONE.', 0, 0);
        g.restore();
        // swoosh over the foot
        drawSwoosh(g, 256, 905, 0.6, c0.maroon, c0.navy);
        g.restore();
        // edge binding
        g.lineWidth = 6;
        g.strokeStyle = 'rgba(200,205,215,1)';
        padOutline(g);
        g.stroke();
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        tex.anisotropy = 8;
        return tex;
      }

      // 4. Back (inside) texture: navy/maroon padding, white centre with SH SPORTS
      function makePadBackTex(c0) {
        const c = document.createElement('canvas');
        c.width = 256;
        c.height = 512;
        const g = c.getContext('2d');
        const grd = g.createLinearGradient(0, 0, 0, 512);
        grd.addColorStop(0, c0.navy);
        grd.addColorStop(1, c0.maroon);
        g.fillStyle = grd;
        g.fillRect(0, 0, 256, 512);
        g.fillStyle = '#f1f2f5';
        g.fillRect(100, 0, 56, 512);
        g.save();
        g.translate(128, 260);
        g.rotate(-Math.PI / 2);
        g.fillStyle = c0.navy;
        g.font = '900 30px Arial Black, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SH SPORTS', 0, 0);
        g.restore();
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        return tex;
      }

      // 5. White strap printed SH SPORTS
      function makeStrapTex(c0) {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 48;
        const g = c.getContext('2d');
        g.fillStyle = '#f4f5f8';
        g.fillRect(0, 0, 512, 48);
        g.fillStyle = c0.navy;
        g.fillRect(0, 0, 512, 4);
        g.fillRect(0, 44, 512, 4);
        g.font = '900 26px Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = c0.navy;
        g.fillText('SH', 140, 25);
        g.fillStyle = c0.maroon;
        g.fillText('SPORTS', 220, 25);
        g.fillStyle = c0.navy;
        g.fillText('SH', 330, 25);
        g.fillStyle = c0.maroon;
        g.fillText('SPORTS', 410, 25);
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        return tex;
      }

      // 6. Colours: the SH pad is white with navy and maroon (the photo); a team can pass its own navy/maroon
      function derivePadsColorsFromJersey(jerseyCfg = {}) {
        const keeping = jerseyCfg.keeping === true || jerseyCfg.subMode === 'KEEPING';
        return {
          face: keeping ? '#f1ede2' : '#f7f7f5',
          navy: jerseyCfg.padNavy || '#1f2a5c',
          maroon: jerseyCfg.padMaroon || '#8e1b2e',
          side: jerseyCfg.side || 'LEFT'
        };
      }

      // 7. Navy-to-maroon wing panel texture with SH SPORTS down it
      function makeWingTex(c0, outer) {
        const c = document.createElement('canvas');
        c.width = 128;
        c.height = 512;
        const g = c.getContext('2d');
        const grd = g.createLinearGradient(0, 0, 0, 512);
        grd.addColorStop(0, c0.navy);
        grd.addColorStop(0.45, c0.navy);
        grd.addColorStop(1, c0.maroon);
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 512);
        const sh = g.createLinearGradient(0, 0, 128, 0);   // rounded edge shading
        sh.addColorStop(0, 'rgba(0,0,0,0.35)');
        sh.addColorStop(0.25, 'rgba(255,255,255,0.08)');
        sh.addColorStop(0.75, 'rgba(255,255,255,0.0)');
        sh.addColorStop(1, 'rgba(0,0,0,0.35)');
        g.fillStyle = sh;
        g.fillRect(0, 0, 128, 512);
        g.save();
        g.translate(64, 200);
        g.rotate(Math.PI / 2);
        g.fillStyle = 'rgba(255,255,255,0.28)';
        g.font = '900 40px Arial Black, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SH SPORTS', 0, 0);
        g.restore();
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        return tex;
      }

      // 8. One pad (front built like the photo: flap with 5 bolsters, wide knee roll, 4 shin bolsters + the coloured wing)
      function buildCricketPads(opts = {}) {
        const c0 = { face: opts.face || '#f7f7f5', navy: opts.navy || '#1f2a5c', maroon: opts.maroon || '#8e1b2e' };
        const outer = opts.side === 'RIGHT' ? -1 : 1;
        const CZ = -0.05, Y0 = -0.29, HH = 0.6, A = 1.7, R0 = 0.094, R1 = 0.086;
        const padRoot = new T.Group();
        padRoot.name = 'cricket_pad_mesh';
        const vY = (row) => Y0 + (1 - row / H) * HH;
        const rAt = (y) => { const k = (y - Y0) / HH; return R1 + (R0 - R1) * k + (k > 0.6 ? (k - 0.6) * 0.07 : 0); };   // shell radius at a height (flap leans out)
        const onShell = (ang, y, lift) => { const r = rAt(y) + (lift || 0); return new T.Vector3(Math.sin(ang) * r * 1.08, y, CZ + Math.cos(ang) * r); };

        // shell: one curved sheet, design painted on, outline from the alpha
        const frontMat = new T.MeshStandardMaterial({ map: makePadFrontTex(c0, outer), transparent: true, alphaTest: 0.5, roughness: 0.55, metalness: 0.02 });
        const shellGeo = new T.CylinderGeometry(R0, R1, HH, 56, 30, true, -A, 2 * A);
        const sp = shellGeo.attributes.position;
        for (let i = 0; i < sp.count; i++) {
          const y = sp.getY(i), x = sp.getX(i), z = sp.getZ(i), r = Math.hypot(x, z) || 1, wy = y + Y0 + HH / 2, ang = Math.atan2(x, z), rr = rAt(wy);
          const lobe = wy < vY(950) ? (vY(950) - wy) * 0.6 : 0;   // the foot lobes curl forward a little
          sp.setX(i, Math.sin(ang) * (rr + lobe) * 1.08);
          sp.setZ(i, Math.cos(ang) * (rr + lobe));
        }
        shellGeo.computeVertexNormals();
        const shell = new T.Mesh(shellGeo, frontMat);
        shell.position.set(0, Y0 + HH / 2, CZ);
        padRoot.add(shell);
        const backMat = new T.MeshStandardMaterial({ map: makePadBackTex(c0), alphaMap: frontMat.map, alphaTest: 0.5, roughness: 0.75, side: T.BackSide });
        const lining = new T.Mesh(shellGeo, backMat);
        lining.position.copy(shell.position);
        padRoot.add(lining);

        const bolsterMat = new T.MeshStandardMaterial({ color: c0.face, roughness: 0.5, metalness: 0.02 });
        const bolster = (ang, rowTop, rowBot, rad, flat) => {
          const yT = vY(rowTop), yB = vY(rowBot), len = Math.max(0.01, yT - yB - 2 * rad);
          const b = new T.Mesh(new T.CapsuleGeometry(rad, len, 6, 14), bolsterMat);
          const mid = (yT + yB) / 2, p = onShell(ang, mid, rad * 0.35);
          b.position.copy(p);
          b.rotation.y = ang;
          b.scale.set(1, 1, flat);
          padRoot.add(b);
          return b;
        };
        // top flap: five rounded bolsters under the SH
        for (let k = -2; k <= 2; k++) bolster(k * 0.26, 120, 296, 0.017, 0.55);
        // shin: four bolsters from the inner swoosh across to the wing
        [-0.5, -0.2, 0.1, 0.4].forEach((a) => bolster(outer * a, 440, 905, 0.018, 0.6));

        // the coloured wing on the outer edge: a raised curved panel, navy into maroon, SH SPORTS
        const wingMat = new T.MeshStandardMaterial({ map: makeWingTex(c0, outer), roughness: 0.45, metalness: 0.05 });
        const wA0 = outer > 0 ? 0.56 : -1.2, wA1 = outer > 0 ? 1.2 : -0.56, wyT = vY(432), wyB = vY(985);
        const wingGeo = new T.CylinderGeometry(1, 1, 1, 10, 16, true, wA0, wA1 - wA0);
        const wp = wingGeo.attributes.position;
        for (let i = 0; i < wp.count; i++) {
          const t = wp.getY(i) + 0.5, y = wyB + (wyT - wyB) * t, ang = Math.atan2(wp.getX(i), wp.getZ(i)), e = Math.min(ang - wA0, wA1 - ang) / ((wA1 - wA0) / 2);
          const q = onShell(ang, y, 0.006 + 0.012 * Math.sqrt(Math.max(0, Math.min(1, e))));
          wp.setXYZ(i, q.x, q.y, q.z);
        }
        wingGeo.computeVertexNormals();
        padRoot.add(new T.Mesh(wingGeo, wingMat));

        // knee roll: a wide padded band, wider than the pad, two rows of stitch dots, SH swoosh on the outer end
        const kr = new T.Mesh(new T.TorusGeometry(0.108, 0.032, 14, 40, 3.9), bolsterMat);
        kr.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.95);
        kr.position.set(0, vY(362), CZ);
        kr.scale.set(1.08, 1, 1.45);
        padRoot.add(kr);
        const dotMat = new T.MeshStandardMaterial({ color: '#9aa3b2', roughness: 0.8 });
        [-0.012, 0.012].forEach((dy) => {
          [-0.75, -0.45, -0.15, 0.15].forEach((a0) => {
            const a = outer * a0, d = new T.Mesh(new T.SphereGeometry(0.0028, 6, 6), dotMat);
            d.position.set(Math.sin(a) * 0.14 * 1.08, vY(362) + dy, CZ + Math.cos(a) * 0.14);
            padRoot.add(d);
          });
        });
        const swc = document.createElement('canvas');
        swc.width = swc.height = 128;
        drawSwoosh(swc.getContext('2d'), 64, 64, 1.2, c0.maroon, c0.navy);
        const swTex = new T.CanvasTexture(swc);
        swTex.colorSpace = T.SRGBColorSpace;
        const swMat = new T.MeshStandardMaterial({ map: swTex, transparent: true, alphaTest: 0.3, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
        const sw = new T.Mesh(new T.PlaneGeometry(0.055, 0.055), swMat);
        const sa = outer * 0.62;
        sw.position.set(Math.sin(sa) * 0.142 * 1.08, vY(362), CZ + Math.cos(sa) * 0.142);
        sw.rotation.y = sa;
        if (outer < 0) sw.scale.x = -1;
        padRoot.add(sw);

        // three white SH SPORTS straps round the back of the calf: buckle loop on the inner side, SH tab on the outer side
        const strapMat = new T.MeshStandardMaterial({ map: makeStrapTex(c0), roughness: 0.6, side: T.DoubleSide });
        const tabMat = new T.MeshStandardMaterial({ color: '#f4f5f8', roughness: 0.5 });
        const velMat = new T.MeshStandardMaterial({ color: c0.navy, roughness: 0.9 });
        const buckleMat = new T.MeshStandardMaterial({ color: '#d7dee8', roughness: 0.25, metalness: 0.85 });
        [vY(250), vY(560), vY(835)].forEach((y) => {
          const band = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.034, 32, 1, true, Math.PI - 1.45, 2.9), strapMat);
          band.scale.set(1.08, 1, 1.3);
          band.position.set(0, y, CZ);
          padRoot.add(band);
          const tab = new T.Mesh(new T.BoxGeometry(0.01, 0.036, 0.045), tabMat);
          tab.position.set(outer * 0.108, y, CZ - 0.022);
          padRoot.add(tab);
          const vel = new T.Mesh(new T.BoxGeometry(0.011, 0.036, 0.014), velMat);
          vel.position.set(outer * 0.108, y, CZ - 0.05);
          padRoot.add(vel);
          const loop = new T.Mesh(new T.TorusGeometry(0.008, 0.002, 6, 14), buckleMat);
          loop.rotation.y = Math.PI / 2;
          loop.position.set(-outer * 0.1, y, CZ - 0.03);
          padRoot.add(loop);
        });

        padRoot.userData.setColors = ({ face, navy, maroon } = {}) => {
          if (navy) c0.navy = navy;
          if (maroon) c0.maroon = maroon;
          if (face) { c0.face = face; bolsterMat.color.set(face); }
          frontMat.map = makePadFrontTex(c0, outer);
          frontMat.needsUpdate = true;
          wingMat.map = makeWingTex(c0, outer);
          wingMat.needsUpdate = true;
          velMat.color.set(c0.navy);
          strapMat.map = makeStrapTex(c0);
          strapMat.needsUpdate = true;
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
