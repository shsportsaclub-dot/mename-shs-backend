/**
 * ============================================================================
 * SCORING HEROES 3D — STANDALONE PRO CRICKET HELMET MODULE
 * ============================================================================
 * Includes:
 *  - Cloth weave texture generator (makeClothHelmetTex)
 *  - SH SCORING HEROS crest & side-bracket texture generators
 *  - Precision-graphed 3D Helmet builder (buildCricketHelmet)
 *  - Automatic Jersey-to-Helmet color sync (deriveHelmetColorsFromJersey)
 *
 * Usage with Three.js (r128+):
 *   const helmetMesh = ScoringHeroesHelmet.create({
 *     jerseyPrimary: '#1d74d8',
 *     jerseySecondary: '#f97316',
 *     jerseyDark: '#0f2d6b',
 *     teamCode: 'IND'
 *   });
 *   playerHeadBone.add(helmetMesh);
 *   // Update dynamically on jersey change:
 *   ScoringHeroesHelmet.syncToJersey(helmetMesh, newJerseyConfig);
 * ============================================================================
 */
(function (global) {
  const T = global.THREE;

  // 1. Official SH SCORING HEROS Crest Canvas & Texture
  const exactLogoCanvas = document.createElement('canvas');
  exactLogoCanvas.width = 512;
  exactLogoCanvas.height = 512;
  const exactLogoCtx = exactLogoCanvas.getContext('2d');
  const exactLogoTex = new T.CanvasTexture(exactLogoCanvas);
  exactLogoTex.anisotropy = 8;

  function drawOfficialSHCrest(g, cx, cy, scale) {
    g.save();
    g.translate(cx, cy);
    g.scale(scale, scale);

    // Swept Red Upper Metallic Helmet Wing
    const redGrad = g.createLinearGradient(-46, 4, 52, -46);
    redGrad.addColorStop(0, '#7f1d1d');
    redGrad.addColorStop(0.35, '#dc2626');
    redGrad.addColorStop(0.55, '#fca5a5');
    redGrad.addColorStop(0.75, '#b91c1c');
    redGrad.addColorStop(1, '#450a0a');
    g.fillStyle = redGrad;
    g.beginPath();
    g.moveTo(-48, 4);
    g.bezierCurveTo(-34, -26, 4, -44, 52, -50);
    g.bezierCurveTo(24, -32, 6, -14, -6, 4);
    g.closePath();
    g.fill();
    g.strokeStyle = '#f8fafc';
    g.lineWidth = 2.6;
    g.stroke();

    // Swept Blue Lower Metallic Fin
    const blueGrad = g.createLinearGradient(-32, 48, 46, -6);
    blueGrad.addColorStop(0, '#172554');
    blueGrad.addColorStop(0.45, '#2563eb');
    blueGrad.addColorStop(0.65, '#93c5fd');
    blueGrad.addColorStop(1, '#0f172a');
    g.fillStyle = blueGrad;
    g.beginPath();
    g.moveTo(-36, 48);
    g.bezierCurveTo(-6, 44, 28, 26, 46, -6);
    g.lineTo(6, -6);
    g.bezierCurveTo(-4, 18, -20, 34, -36, 48);
    g.closePath();
    g.fill();
    g.strokeStyle = '#f8fafc';
    g.lineWidth = 2.6;
    g.stroke();

    // Brushed Steel SH SCORING HEROS Plate
    const steelGrad = g.createLinearGradient(-4, -18, 38, 8);
    steelGrad.addColorStop(0, '#f8fafc');
    steelGrad.addColorStop(0.5, '#94a3b8');
    steelGrad.addColorStop(1, '#e2e8f0');
    g.fillStyle = steelGrad;
    g.beginPath();
    g.moveTo(2, -17);
    g.lineTo(40, -17);
    g.lineTo(31, 7);
    g.lineTo(-7, 7);
    g.closePath();
    g.fill();
    g.strokeStyle = '#e2e8f0';
    g.lineWidth = 2.0;
    g.stroke();

    g.fillStyle = '#090d16';
    g.font = 'italic 900 12px Inter, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SH', 17, -10);
    g.font = '900 4.6px Inter, Arial, sans-serif';
    g.fillText('SCORING', 16, -2);
    g.fillText('HEROS', 15, 3.5);

    // Chrome Titanium Face Grill Cage
    g.strokeStyle = '#f1f5f9';
    g.lineWidth = 2.8;
    g.beginPath();
    g.moveTo(-44, 8);
    g.lineTo(-6, 8);
    g.lineTo(-14, 38);
    g.lineTo(-38, 44);
    g.quadraticCurveTo(-48, 28, -44, 8);
    g.stroke();

    g.beginPath();
    g.moveTo(-46, 21);
    g.lineTo(-10, 21);
    g.moveTo(-43, 33);
    g.lineTo(-13, 33);
    g.moveTo(-29, 8);
    g.lineTo(-31, 42);
    g.stroke();

    g.restore();
  }

  // Draw default vector crest immediately
  drawOfficialSHCrest(exactLogoCtx, 250, 265, 4.4);
  exactLogoTex.needsUpdate = true;

  // Optional: Load external exact PNG/JPG crest file with black-background alpha keying
  function setCustomLogoImage(imgEl) {
    exactLogoCtx.clearRect(0, 0, 512, 512);
    exactLogoCtx.drawImage(imgEl, 0, 0, 512, 512);
    const imgData = exactLogoCtx.getImageData(0, 0, 512, 512);
    const px = imgData.data;
    const isBlackBg = px[0] < 18 && px[1] < 18 && px[2] < 18 && px[3] > 240;
    if (isBlackBg) {
      for (let i = 0; i < px.length; i += 4) {
        const maxC = Math.max(px[i], px[i + 1], px[i + 2]);
        if (maxC < 22) {
          px[i + 3] = 0;
        } else if (maxC < 44) {
          px[i + 3] = Math.round(((maxC - 22) / 22) * 255);
        }
      }
      exactLogoCtx.putImageData(imgData, 0, 0);
    }
    exactLogoTex.needsUpdate = true;
  }

  // 2. Cloth Weave Texture Generator
  function makeClothHelmetTex(baseHex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = baseHex || '#0f2d6b';
    g.fillRect(0, 0, 512, 512);

    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < 512; y += 3) g.fillRect(0, y, 512, 1);

    g.fillStyle = 'rgba(0,0,0,0.04)';
    for (let x = 0; x < 512; x += 3) g.fillRect(x, 0, 1, 512);

    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.lineWidth = 2;
    g.setLineDash([5, 4]);
    [128, 256, 384].forEach((sx) => {
      g.beginPath();
      g.moveTo(sx, 0);
      g.lineTo(sx, 512);
      g.stroke();
    });
    g.setLineDash([]);

    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }

  // 3. Temple Side Bracket Plate Texture Generator
  function makeSideMountPlateTex(trimHex, accentHex) {
    const c = document.createElement('canvas');
    c.width = 340;
    c.height = 88;
    const g = c.getContext('2d');

    const grad = g.createLinearGradient(0, 0, 340, 88);
    grad.addColorStop(0, '#090d16');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(1, '#090d16');
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(2, 2, 336, 84, 14);
    g.fill();

    g.strokeStyle = trimHex || '#cbd5e1';
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(4, 4, 332, 80, 12);
    g.stroke();

    g.drawImage(exactLogoCanvas, 16, 6, 76, 76);

    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#f8fafc';
    g.font = '900 22px Inter, Arial, sans-serif';
    g.fillText('SCORING', 102, 32);
    g.fillStyle = accentHex || '#38bdf8';
    g.font = '900 22px Inter, Arial, sans-serif';
    g.fillText('HEROS', 102, 58);

    const tex = new T.CanvasTexture(c);
    tex.anisotropy = 8;
    return tex;
  }

  // 4. Derive Helmet Colors Automatically From Jersey Colors
  function deriveHelmetColorsFromJersey(jerseyCfg = {}) {
    const primary = jerseyCfg.jerseyPrimary || jerseyCfg.accent || '#1d74d8';
    const secondary = jerseyCfg.jerseySecondary || jerseyCfg.trim || '#f97316';
    const dark = jerseyCfg.jerseyDark || jerseyCfg.sole || '#0f2d6b';
    const isTestWhite = jerseyCfg.teamCode === 'WHITE';

    return {
      upper: isTestWhite ? '#0f2d6b' : dark,
      accent: primary,
      trim: secondary,
      sole: isTestWhite ? '#cbd5e1' : '#e2e8f0'
    };
  }

  // 5. Main Precision-Graphed 3D Pro Cricket Helmet Builder
  function buildCricketHelmet(opts = {}) {
    const shellHex = opts.upper || '#0f2d6b';
    const accentHex = opts.accent || '#1d74d8';
    const trimHex = opts.trim || '#f97316';
    const grillHex = opts.sole || '#cbd5e1';

    const helmRoot = new T.Group();
    helmRoot.name = 'cricket_helmet_mesh';

    const RX = 0.106;
    const RY = 0.100;
    const RZ = 0.131;
    const CY = 0.118;
    const CZ = -0.008;

    const shellMat = new T.MeshStandardMaterial({
      color: '#ffffff',
      map: makeClothHelmetTex(shellHex),
      roughness: 0.78,
      metalness: 0.03
    });
    const darkClothMat = new T.MeshStandardMaterial({ color: '#0b1220', roughness: 0.88, metalness: 0.02 });
    const accentMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.34, metalness: 0.18 });
    const trimMat = new T.MeshStandardMaterial({ color: trimHex, roughness: 0.38, metalness: 0.16 });
    const grillMat = new T.MeshStandardMaterial({ color: grillHex, roughness: 0.18, metalness: 0.92 });
    const linerMat = new T.MeshStandardMaterial({ color: '#111827', roughness: 0.88 });
    const jawPadMat = new T.MeshStandardMaterial({ color: '#334155', roughness: 0.46, metalness: 0.08 });
    const hardwareMat = new T.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.22, metalness: 0.88 });

    function domePoint(theta, phi, offset = 0) {
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const taper = .95 + .05 * Math.sin(phi);
      return new T.Vector3(
        (RX * taper + offset) * sinP * Math.sin(theta),
        CY + (RY + offset) * cosP,
        CZ + (RZ + offset) * sinP * Math.cos(theta)
      );
    }

    // A. Unified Sculpted Cloth Dome + Ear-Arch Cutout + Inner Liner
    // Keep the side/back shell deep, but lift the front rim to the forehead.
    // Apply the same silhouette to the liner so it cannot show in the eye opening.
    const shellGeometry = (inset, segments, rows) => {
      const geometry = new T.SphereGeometry(1, segments, rows, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
        const theta = Math.atan2(x,z), facing = Math.cos(theta);
        const highForehead = .62 - .218 * Math.pow(Math.max(0,facing),1.25) + .022 * Math.max(0,-facing);
        const phi = Math.acos(T.MathUtils.clamp(y,-1,1)) * highForehead / .62;
        const taper = .95 + .05 * Math.sin(phi);
        pos.setXYZ(i,(RX*taper-inset)*Math.sin(phi)*Math.sin(theta),(RY-inset)*Math.cos(phi),(RZ-inset)*Math.sin(phi)*Math.cos(theta));
      }
      geometry.computeVertexNormals();
      return geometry;
    };
    const dome = new T.Mesh(shellGeometry(0,56,36), shellMat);
    dome.name = 'sh-helmet-shell';
    dome.position.set(0, CY, CZ);
    dome.castShadow = true;
    dome.receiveShadow = true;
    helmRoot.add(dome);
    const liner = new T.Mesh(shellGeometry(.004,40,24),linerMat);
    liner.position.copy(dome.position);
    helmRoot.add(liner);

    // B. Stitched Panel Seams, Crown Button & Flush Air Vents
    [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].forEach((theta) => {
      const pts = [];
      const maxPhi = Math.abs(Math.sin(theta)) > 0.5 ? Math.PI * 0.55 : (theta === 0 ? Math.PI * 0.395 : Math.PI * 0.60);
      for (let s = 0; s <= 18; s++) {
        pts.push(domePoint(theta, (s / 18) * maxPhi, 0.0012));
      }
      const seamCurve = new T.CatmullRomCurve3(pts);
      helmRoot.add(new T.Mesh(new T.TubeGeometry(seamCurve, 22, 0.0013, 8, false), shellMat));
    });

    const crownCap = new T.Mesh(new T.CylinderGeometry(0.013, 0.015, 0.0045, 20), shellMat);
    crownCap.position.set(0, CY + RY + 0.0012, CZ);
    helmRoot.add(crownCap);

    [
      [0.72, 0.44],
      [-0.72, 0.44],
      [2.42, 0.44],
      [-2.42, 0.44]
    ].forEach(([theta, phi]) => {
      const pos = domePoint(theta, phi, 0.0008);
      const norm = new T.Vector3(pos.x / RX, (pos.y - CY) / RY, (pos.z - CZ) / RZ).normalize();
      const ventGrp = new T.Group();
      ventGrp.position.copy(pos);
      ventGrp.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), norm);
      const ring = new T.Mesh(new T.TorusGeometry(0.0075, 0.0018, 8, 18), darkClothMat);
      ring.rotation.x = Math.PI / 2;
      ventGrp.add(ring);
      helmRoot.add(ventGrp);
    });

    // C. Seamless Fader (Sun Peak) & Front Forehead SH Crest Badge
    const peakShape = new T.Shape();
    peakShape.moveTo(-0.105, -0.078);
    peakShape.quadraticCurveTo(0, -0.068, 0.105, -0.078);
    peakShape.quadraticCurveTo(0.103, 0.008, 0.092, 0.038);
    peakShape.quadraticCurveTo(0.084, 0.058, 0.044, 0.070);
    peakShape.quadraticCurveTo(0, 0.077, -0.044, 0.070);
    peakShape.quadraticCurveTo(-0.084, 0.058, -0.092, 0.038);
    peakShape.quadraticCurveTo(-0.103, 0.008, -0.105, -0.078);

    const peakGeo = new T.ExtrudeGeometry(peakShape, {
      depth: 0.0052,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: 0.0020,
      bevelThickness: 0.0018
    });
    peakGeo.rotateX(Math.PI / 2 + 0.04);
    const pPos = peakGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const innerEmbed = Math.max(0, -vz) * 0.16;
      const camberDrop = (vx * vx) * 1.42 + Math.max(0, vz) * 0.045 - innerEmbed;
      pPos.setXYZ(i,vx,vy-camberDrop,vz>0?vz*.88:vz);
    }
    peakGeo.computeVertexNormals();

    const peak = new T.Mesh(peakGeo, shellMat);
    peak.name = 'sh-helmet-peak';
    peak.position.set(0, CY + .042, CZ + RZ * 0.66);
    peak.castShadow = true;
    helmRoot.add(peak);

    const frontCrestGeo = new T.PlaneGeometry(0.050, 0.050, 14, 14);
    const fcPos = frontCrestGeo.attributes.position;
    for (let i = 0; i < fcPos.count; i++) {
      const fx = fcPos.getX(i);
      const fy = fcPos.getY(i);
      const fz = fcPos.getZ(i);
      const curveZ = (fx * fx) * 4.4 + (fy * fy) * 3.8;
      fcPos.setXYZ(i, fx, fy, fz - curveZ);
    }
    frontCrestGeo.computeVertexNormals();

    const frontCrestMat = new T.MeshStandardMaterial({
      map: exactLogoTex,
      transparent: true,
      alphaTest: 0.06,
      roughness: 0.24,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    const frontCrestMesh = new T.Mesh(frontCrestGeo, frontCrestMat);
    frontCrestMesh.position.set(0, CY + 0.056, CZ + RZ * 0.899);
    frontCrestMesh.rotation.x = -0.32;
    frontCrestMesh.renderOrder = 3;
    helmRoot.add(frontCrestMesh);

    // D. Curved Temple Grill-Mount Brackets & Inner Cheek Pads
    const plateTex = makeSideMountPlateTex(trimHex, accentHex);
    const plateMat = new T.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.34,
      metalness: 0.42
    });

    const curvedPlateGeo = new T.BoxGeometry(0.0034, 0.0185, 0.074, 1, 4, 16);
    const plPos = curvedPlateGeo.attributes.position;
    for (let i = 0; i < plPos.count; i++) {
      const px = plPos.getX(i);
      const py = plPos.getY(i);
      const pz = plPos.getZ(i);
      const curveBend = (pz * pz) * 1.85;
      plPos.setXYZ(i, px - curveBend, py, pz);
    }
    curvedPlateGeo.computeVertexNormals();

    const cheekPadShape = new T.Shape();
    cheekPadShape.moveTo(-0.016, 0.020);
    cheekPadShape.lineTo(0.015, 0.016);
    cheekPadShape.quadraticCurveTo(0.022, 0.0, 0.014, -0.022);
    cheekPadShape.lineTo(-0.012, -0.024);
    cheekPadShape.quadraticCurveTo(-0.020, -0.004, -0.016, 0.020);
    const cheekPadGeo = new T.ExtrudeGeometry(cheekPadShape, {
      depth: 0.0045,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.0020,
      bevelThickness: 0.0020
    });
    cheekPadGeo.rotateY(Math.PI / 2);

    [-1, 1].forEach((side) => {
      const bracketGrp = new T.Group();
      bracketGrp.position.set(side * (RX * 1.005), CY - 0.006, CZ + 0.008);
      bracketGrp.rotation.set(0.02, side * -0.05, side * -0.01);

      const plate = new T.Mesh(curvedPlateGeo, plateMat);
      if (side < 0) plate.rotation.y = Math.PI;
      plate.castShadow = true;
      bracketGrp.add(plate);

      [-0.028, 0.028].forEach((kz) => {
        const surfX = side * (0.0017 - (kz * kz) * 1.85);
        const screwCap = new T.Mesh(new T.CylinderGeometry(0.0034, 0.0038, 0.0020, 14), hardwareMat);
        screwCap.rotation.z = Math.PI / 2;
        screwCap.position.set(surfX + side * 0.0009, 0, kz);
        bracketGrp.add(screwCap);
      });

      helmRoot.add(bracketGrp);

      const cheekPad = new T.Mesh(cheekPadGeo, jawPadMat);
      cheekPad.position.set(side * 0.082, 0.072, 0.014);
      cheekPad.rotation.set(0.05, side * -0.16, side * -0.08);
      helmRoot.add(cheekPad);
    });

    // E. Sleek Open-Jaw Titanium Wire Face Grill (No Chin Cup)
    const wireR = 0.0021;
    function addTitaniumWire(points, r = wireR, name = 'sh-helmet-grille') {
      const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(p[0], p[1], p[2])));
      const tube = new T.Mesh(new T.TubeGeometry(curve, 36, r, 10, false), grillMat);
      tube.name = name;
      tube.castShadow = true;
      helmRoot.add(tube);
    }

    addTitaniumWire([
      [-0.101, 0.104,  0.024],
      [-0.095, 0.076,  0.056],
      [-0.074, 0.074,  0.118],
      [ 0.0,   0.074,  0.144],
      [ 0.074, 0.074,  0.118],
      [ 0.095, 0.076,  0.056],
      [ 0.101, 0.104,  0.024]
    ], wireR, 'sh-helmet-upper-wire');

    addTitaniumWire([
      [-0.092, 0.052,  0.002],
      [-0.086, 0.046,  0.054],
      [-0.064, 0.044,  0.114],
      [ 0.0,   0.043,  0.136],
      [ 0.064, 0.044,  0.114],
      [ 0.086, 0.046,  0.054],
      [ 0.092, 0.052,  0.002]
    ]);

    addTitaniumWire([
      [-0.101, 0.104, -0.018],
      [-0.090, 0.046,  0.006],
      [-0.064, 0.018,  0.074],
      [-0.028, 0.010,  0.108],
      [ 0.0,   0.009,  0.115],
      [ 0.028, 0.010,  0.108],
      [ 0.064, 0.018,  0.074],
      [ 0.090, 0.046,  0.006],
      [ 0.101, 0.104, -0.018]
    ]);

    [-1, 1].forEach((side) => {
      addTitaniumWire([
        [side * 0.101, 0.104,  0.024],
        [side * 0.082, 0.076,  0.096],
        [side * 0.046, 0.074,  0.130],
        [side * 0.032, 0.044,  0.126],
        [side * 0.018, 0.010,  0.112]
      ]);

      addTitaniumWire([
        [side * 0.101, 0.104,  0.002],
        [side * 0.091, 0.050,  0.026],
        [side * 0.072, 0.022,  0.056]
      ]);
    });

    // Dynamic Color Updater
    helmRoot.userData.setColors = ({ upper, accent, trim, sole } = {}) => {
      if (upper) {
        shellMat.map = makeClothHelmetTex(upper);
        shellMat.needsUpdate = true;
      }
      if (accent) {
        accentMat.color.set(accent);
        plateMat.map = makeSideMountPlateTex(trim || trimHex, accent);
        plateMat.needsUpdate = true;
      }
      if (trim) {
        trimMat.color.set(trim);
        plateMat.map = makeSideMountPlateTex(trim, accent || accentHex);
        plateMat.needsUpdate = true;
      }
      if (sole) grillMat.color.set(sole);
    };

    return helmRoot;
  }

  // Export Locked & Frozen Avatar Module API (Production Final Lock v1.0)
  const LockedHelmetAPI = Object.freeze({
    LOCKED: true,
    VERSION: '1.0.0-LOCKED',
    create: (jerseyCfg) => buildCricketHelmet(deriveHelmetColorsFromJersey(jerseyCfg)),
    buildRaw: buildCricketHelmet,
    deriveColors: deriveHelmetColorsFromJersey,
    syncToJersey: (helmetMesh, jerseyCfg) => {
      if (helmetMesh && helmetMesh.userData && helmetMesh.userData.setColors) {
        helmetMesh.userData.setColors(deriveHelmetColorsFromJersey(jerseyCfg));
      }
    },
    setLogoImage: setCustomLogoImage
  });

  Object.defineProperty(global, 'ScoringHeroesHelmet', {
    value: LockedHelmetAPI,
    writable: false,
    configurable: false
  });
})(window);