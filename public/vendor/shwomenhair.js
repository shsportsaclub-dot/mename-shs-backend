/* Scoring Heroes women's hair: lightweight geometry attached to the existing GLB Head bone.
   This module does not replace the player mesh, skeleton, face materials, or animation rig. */
const VALID = new Set(['ponytail','single_braid','hair_band','tied_back']);

function tube(T, points, radius, material, segments=28, radial=7) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  return new T.Mesh(new T.TubeGeometry(curve, segments, radius, radial, false), material);
}

export function createWomenHair(T, headBone, options={}) {
  if (!T || !headBone) return null;
  const color = options.color || '#241a16';
  const style = VALID.has(options.style) ? options.style : 'ponytail';
  const mat = new T.MeshStandardMaterial({color, roughness:.88, metalness:0});
  const tieMat = new T.MeshStandardMaterial({color:options.tieColor || '#b91c1c', roughness:.72});
  const root = new T.Group();
  root.name = 'SH_Women_Hair';
  headBone.add(root);

  // Hair is kept behind the face (+Z is the face direction in the existing avatar rig).
  const tail = new T.Group();
  tail.position.set(0, -.005, -.075);
  root.add(tail);
  const details = new T.Group();
  root.add(details);
  const crown = new T.Mesh(new T.SphereGeometry(.105,24,14,0,Math.PI*2,0,Math.PI*.52),mat);
  crown.name = 'SH_Women_Hair_Crown';
  crown.position.set(0,.018,-.012);
  root.add(crown);

  function pony() {
    const pts = [[0,.015,0],[0,-.035,-.018],[.006,-.095,-.035],[.012,-.17,-.045],[.018,-.235,-.05]];
    tail.add(tube(T,pts,.018,mat,34,8));
    tail.add(tube(T,[[0,.005,.002],[.012,-.06,-.012],[.022,-.14,-.025],[.026,-.21,-.035]],.006,tieMat,24,6));
  }
  function braid() {
    for (let strand=0; strand<3; strand++) {
      const pts=[];
      for(let i=0;i<=26;i++){
        const t=i/26, phase=t*Math.PI*10+strand*Math.PI*2/3;
        pts.push([Math.sin(phase)*.009, .01-t*.245, -Math.cos(phase)*.008-t*.025]);
      }
      tail.add(tube(T,pts,.0075,mat,42,6));
    }
    const band=new T.Mesh(new T.TorusGeometry(.009,.003,6,12),tieMat);
    band.position.set(0,-.235,-.05); tail.add(band);
  }
  function tiedBack() {
    const bun=new T.Mesh(new T.SphereGeometry(.032,14,10),mat);
    bun.position.set(0,.005,-.018); details.add(bun);
    pony();
  }
  function hairBand() {
    const pts=[];
    for(let i=0;i<=24;i++){
      const a=Math.PI*(.08+i/24*.84);
      pts.push([Math.cos(a)*.103, .055+Math.sin(a)*.012, Math.sin(a)*.018]);
    }
    details.add(tube(T,pts,.0065,tieMat,32,6));
    // Short, tucked-back hair at the nape; no strands cross the eyes or face.
    details.add(tube(T,[[0,-.015,-.07],[0,-.055,-.085],[.008,-.10,-.09]],.012,mat,18,7));
  }

  if(style==='ponytail') pony();
  else if(style==='single_braid') braid();
  else if(style==='tied_back') tiedBack();
  else hairBand();

  // Under a batting helmet, keep only the rear hair/tail visible; the front band stays hidden.
  function setHelmet(on) {
    crown.visible = !on;
    details.visible = !on || style!=='hair_band';
    tail.visible = true;
  }
  function setStyle(next) {
    if(!VALID.has(next) || next===style) return false;
    // Style changes are intentionally explicit: callers should rebuild through dress() so
    // the old geometry is disposed with its owning player rig.
    return false;
  }
  let disposed=false;
  function update(time=0) {
    if(disposed) return;
    const t=Number(time)||0;
    tail.rotation.x = Math.sin(t*2.1)*.035;
    tail.rotation.z = Math.sin(t*1.55+.4)*.025;
  }
  function dispose() {
    if(disposed) return;
    disposed=true;
    headBone.remove(root);
    root.traverse(o=>{if(o.geometry)o.geometry.dispose();});
    mat.dispose(); tieMat.dispose();
  }
  return {root, style, setHelmet, setStyle, update, dispose};
}
