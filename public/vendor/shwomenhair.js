/* Scoring Heroes women's hair styles, attached to the existing GLB Head bone.
   Uses the current human avatar skeleton; it never replaces the body, face, or animation rig. */
const VALID = new Set(['ponytail', 'single_braid', 'hair_band', 'tied_back']);

function makeTube(T, points, radius, material, segments=32, radial=8) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  return new T.Mesh(new T.TubeGeometry(curve, segments, radius, radial, false), material);
}

export function createWomenHair(T, headBone, options={}) {
  if (!T || !headBone) return null;
  const hairMat = new T.MeshStandardMaterial({color: options.color || '#241a16', roughness: .9, metalness: 0});
  const tieMat = new T.MeshStandardMaterial({color: options.tieColor || '#b91c1c', roughness: .72, metalness: 0});
  const root = new T.Group();
  root.name = 'SH_Women_Hair';
  headBone.add(root);

  const crown = new T.Mesh(new T.SphereGeometry(.105, 28, 16, 0, Math.PI*2, 0, Math.PI*.54), hairMat);
  crown.name = 'SH_Women_Hair_Crown';
  crown.position.set(0, .018, -.012);
  root.add(crown);

  const tail = new T.Group();
  tail.name = 'SH_Women_Hair_Tail';
  root.add(tail);
  const details = new T.Group();
  details.name = 'SH_Women_Hair_Details';
  root.add(details);

  let style = VALID.has(options.style) ? options.style : 'ponytail';
  let helmetOn = false;
  let disposed = false;

  function clearGroup(group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse(obj => { if (obj.geometry) obj.geometry.dispose(); });
    }
  }
  function ponytail() {
    tail.add(makeTube(T, [[0,.005,0],[0,-.035,-.025],[.006,-.09,-.045],[.012,-.16,-.06],[.018,-.235,-.065]], .019, hairMat, 38, 9));
    tail.add(makeTube(T, [[0,.008,.002],[.008,-.06,-.025],[.018,-.13,-.045],[.022,-.205,-.05]], .006, tieMat, 28, 7));
  }
  function singleBraid() {
    const strands = [];
    for (let strand=0; strand<3; strand++) {
      const pts=[];
      for (let i=0;i<=30;i++) {
        const t=i/30, phase=t*Math.PI*11+strand*Math.PI*2/3;
        pts.push([Math.sin(phase)*.009, .012-t*.255, -.012-Math.cos(phase)*.008-t*.035]);
      }
      strands.push(makeTube(T, pts, .008, hairMat, 48, 7));
    }
    strands.forEach(mesh=>tail.add(mesh));
    const band=new T.Mesh(new T.TorusGeometry(.01,.0035,7,14),tieMat);
    band.position.set(0,-.245,-.05);
    tail.add(band);
  }
  function tiedBack() {
    const bun=new T.Mesh(new T.SphereGeometry(.034,18,12),hairMat);
    bun.position.set(0,.002,-.035);
    details.add(bun);
    ponytail();
  }
  function hairBand() {
    const pts=[];
    for(let i=0;i<=32;i++){
      const a=Math.PI*(.08+i/32*.84);
      pts.push([Math.cos(a)*.101, .052+Math.sin(a)*.014, Math.sin(a)*.025]);
    }
    details.add(makeTube(T,pts,.0065,tieMat,40,7));
    details.add(makeTube(T,[[0,-.015,-.07],[0,-.055,-.09],[.008,-.105,-.095]],.012,hairMat,22,8));
  }
  function build(next) {
    clearGroup(tail);
    clearGroup(details);
    style=next;
    if(style==='ponytail') ponytail();
    else if(style==='single_braid') singleBraid();
    else if(style==='tied_back') tiedBack();
    else hairBand();
    applyHelmet();
  }
  function applyHelmet() {
    crown.visible=!helmetOn;
    details.visible=!helmetOn;
    tail.visible=true;
    if(helmetOn) {
      tail.position.set(0,-.045,-.095);
      tail.scale.set(.68,.68,.68);
    } else {
      tail.position.set(0,-.005,-.075);
      tail.scale.set(1,1,1);
    }
  }
  function setHelmet(on) {
    helmetOn=!!on;
    applyHelmet();
  }
  function setStyle(next) {
    if(disposed || !VALID.has(next) || next===style) return false;
    build(next);
    return true;
  }
  function update(time=0) {
    if(disposed) return;
    const t=Number(time)||0;
    tail.rotation.x=Math.sin(t*2.0)*.025;
    tail.rotation.z=Math.sin(t*1.45+.35)*.018;
  }
  function dispose() {
    if(disposed) return;
    disposed=true;
    headBone.remove(root);
    clearGroup(tail);
    clearGroup(details);
    root.remove(crown);
    crown.geometry.dispose();
    hairMat.dispose();
    tieMat.dispose();
  }

  build(style);
  return {root, get style(){return style;}, setHelmet, setStyle, update, dispose};
}
