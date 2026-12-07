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
        g.moveTo(0, 150);
        g.bezierCurveTo(10, 30, 120, 14, 256, 14);
        g.bezierCurveTo(392, 14, 502, 30, 512, 150);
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
        // flap: vertical bolster grooves and the embossed SH
        [150, 210, 256, 302, 362].forEach((x) => groove(x, 60, x, 300));
        g.fillStyle = 'rgba(150,160,175,0.55)';
        g.font = 'italic 900 64px Arial Black, Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('SH', 256, 92);
        // knee roll band
        g.fillStyle = 'rgba(0,0,0,0.05)';
        g.fillRect(0, 300, W, 8);
        g.fillRect(0, 418, W, 8);
        [150, 230, 290, 360].forEach((x) => {
          g.fillStyle = 'rgba(130,140,160,0.5)';
          g.beginPath();
          g.arc(x, 360, 3.5, 0, Math.PI * 2);
          g.fill();
        });
        drawSwoosh(g, ox(372), 358, 0.9, c0.maroon, c0.navy);
        // shin grooves between the five bolsters
        [150, 200, 250, 300].forEach((x) => groove(ox(x), 430, ox(x), 900));
        // outer wing: navy into maroon, SH SPORTS running down it
        const wx = outer > 0 ? 352 : 512 - 352 - 96;
        const grd = g.createLinearGradient(0, 430, 0, 960);
        grd.addColorStop(0, c0.navy);
        grd.addColorStop(1, c0.maroon);
        g.fillStyle = grd;
        g.fillRect(wx, 430, 96, 530);
        g.save();
        g.translate(outer > 0 ? 400 : 112, 690);
        g.rotate(outer > 0 ? Math.PI / 2 : -Math.PI / 2);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.font = '900 30px Arial Black, Arial, sans-serif';
        g.fillText('SH SPORTS', 0, 0);
        g.restore();
        // inner side: big swoosh, tagline along the edge
        drawSwoosh(g, ox(118), 600, 1.1, c0.maroon, c0.navy);
        g.save();
        g.translate(ox(70), 800);
        g.rotate(outer > 0 ? -Math.PI / 2 : Math.PI / 2);
        g.fillStyle = 'rgba(110,120,135,0.8)';
        g.font = '700 16px Arial, sans-serif';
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

      // 7. One pad
      function buildCricketPads(opts = {}) {
        const c0 = { face: opts.face || '#f7f7f5', navy: opts.navy || '#1f2a5c', maroon: opts.maroon || '#8e1b2e' };
        const outer = opts.side === 'RIGHT' ? -1 : 1;
        const CZ = -0.05, Y0 = -0.29, HH = 0.6, A = 1.7;
        const padRoot = new T.Group();
        padRoot.name = 'cricket_pad_mesh';

        // front face: one curved sheet wrapped round the shin, design painted on, outline cut by the alpha
        const frontMat = new T.MeshStandardMaterial({ map: makePadFrontTex(c0, outer), transparent: true, alphaTest: 0.5, roughness: 0.55, metalness: 0.02, side: T.FrontSide });
        const backMat = new T.MeshStandardMaterial({ map: makePadBackTex(c0), roughness: 0.75, side: T.BackSide });
        const shellGeo = new T.CylinderGeometry(0.094, 0.086, HH, 48, 24, true, -A, 2 * A);
        const sp = shellGeo.attributes.position;
        for (let i = 0; i < sp.count; i++) {   // flap leans out over the knee, foot lobes curl forward
          const y = sp.getY(i), k = y / HH + 0.5, x = sp.getX(i), z = sp.getZ(i), r = Math.hypot(x, z) || 1;
          const bulge = 1 + (k > 0.6 ? (k - 0.6) * 0.75 : 0) + (k < 0.12 ? (0.12 - k) * 0.5 : 0);
          sp.setX(i, (x / r) * r * bulge);
          sp.setZ(i, (z / r) * r * bulge);
        }
        shellGeo.computeVertexNormals();
        const shell = new T.Mesh(shellGeo, frontMat);
        shell.position.set(0, Y0 + HH / 2, CZ);
        padRoot.add(shell);
        backMat.alphaMap = frontMat.map;   // same outline as the front
        backMat.alphaTest = 0.5;
        const lining = new T.Mesh(shellGeo, backMat);
        lining.position.copy(shell.position);
        padRoot.add(lining);

        const vY = (row) => Y0 + (1 - row / H) * HH;
        const bolsterMat = new T.MeshStandardMaterial({ color: c0.face, roughness: 0.5, metalness: 0.02 });

        // five raised shin bolsters (between the knee roll and the foot)
        for (let k = -2; k <= 2; k++) {
          const a = k * 0.27 - outer * 0.16;
          const r = 0.097;
          const b = new T.Mesh(new T.CapsuleGeometry(0.016, vY(440) - vY(880), 6, 12), bolsterMat);
          b.scale.set(1, 1, 0.55);
          b.position.set(Math.sin(a) * r, (vY(440) + vY(880)) / 2, CZ + Math.cos(a) * r);
          b.rotation.y = a;
          padRoot.add(b);
        }
        // knee roll
        const kr = new T.Mesh(new T.TorusGeometry(0.104, 0.03, 12, 32, 3.2), bolsterMat);
        kr.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.6);
        kr.position.set(0, vY(362), CZ);
        kr.scale.set(1, 1, 1.5);
        padRoot.add(kr);
        // red/navy SH swoosh on the outer front of the knee roll
        const swc = document.createElement('canvas');
        swc.width = swc.height = 128;
        drawSwoosh(swc.getContext('2d'), 64, 64, 1.2, c0.maroon, c0.navy);
        const swTex = new T.CanvasTexture(swc);
        swTex.colorSpace = T.SRGBColorSpace;
        const swMat = new T.MeshStandardMaterial({ map: swTex, transparent: true, alphaTest: 0.3, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 });
        const sw = new T.Mesh(new T.PlaneGeometry(0.05, 0.05), swMat);
        const sa = outer * 0.75;
        sw.position.set(Math.sin(sa) * 0.137, vY(362), CZ + Math.cos(sa) * 0.137);
        sw.rotation.y = sa;
        if (outer < 0) sw.scale.x = -1;
        padRoot.add(sw);

        // three white SH SPORTS straps round the back of the calf, SH tab on the outer side
        const strapMat = new T.MeshStandardMaterial({ map: makeStrapTex(c0), roughness: 0.6, side: T.DoubleSide });
        const tabMat = new T.MeshStandardMaterial({ color: '#f4f5f8', roughness: 0.5 });
        const buckleMat = new T.MeshStandardMaterial({ color: '#d7dee8', roughness: 0.25, metalness: 0.85 });
        [vY(260), vY(560), vY(830)].forEach((y) => {
          const band = new T.Mesh(new T.CylinderGeometry(0.1, 0.1, 0.032, 32, 1, true, Math.PI - 1.45, 2.9), strapMat);
          band.scale.set(1, 1, 1.3);
          band.position.set(0, y, CZ);
          padRoot.add(band);
          const tab = new T.Mesh(new T.BoxGeometry(0.012, 0.034, 0.04), tabMat);
          tab.position.set(outer * 0.1, y, CZ - 0.02);
          padRoot.add(tab);
          const bk = new T.Mesh(new T.BoxGeometry(0.004, 0.03, 0.012), buckleMat);
          bk.position.set(outer * 0.107, y, CZ + 0.002);
          padRoot.add(bk);
        });

        padRoot.userData.setColors = ({ face, navy, maroon } = {}) => {
          if (navy) c0.navy = navy;
          if (maroon) c0.maroon = maroon;
          if (face) { c0.face = face; bolsterMat.color.set(face); }
          frontMat.map = makePadFrontTex(c0, outer);
          frontMat.needsUpdate = true;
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
