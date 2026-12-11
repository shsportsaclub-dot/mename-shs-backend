import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, Raycaster, Vector3,
} from '../vendor/three.module.js';

const NAME='SH SPORTS pad finish';
const NAVY='#13294d';
const MAROON='#912e48';
const INK='#243552';

// Stroke centre-lines in 0–1 x by 0–1 y glyph space, used to mould the
// wordmark as geometry (no billboards, images, fonts or canvas required).
const letters = {
  S:[[[1,1],[.22,1],[0,.83],[0,.62],[.22,.5],[.78,.5],[1,.38],[1,.17],[.78,0],[0,0]]],
  H:[[[0,0],[0,1]],[[1,0],[1,1]],[[0,.5],[1,.5]]],
  P:[[[0,0],[0,1],[.78,1],[1,.85],[1,.62],[.78,.47],[0,.47]]],
  O:[[[.24,0],[0,.21],[0,.79],[.24,1],[.76,1],[1,.79],[1,.21],[.76,0],[.24,0]]],
  R:[[[0,0],[0,1],[.78,1],[1,.85],[1,.62],[.78,.47],[0,.47]],[[.44,.47],[1,0]]],
  T:[[[0,1],[1,1]],[[.5,1],[.5,0]]],
};
function lettering(x,y){
  const label='SH SPORTS';
  const paths=[];
  for(const char of label){
    for(const points of letters[char]||[]) {
      paths.push(points.map(([px,py])=>[x+px*.0067,y+py*.0078]));
    }
    x+=char===' '? .0053 : .0093;
  }
  return paths;
}
function mouldedInsignia(c){
  const lift=points=>points.map(([x,y])=>[x,y+c]);
  return [
    // Joined SH: the middle sweep of the S continues directly across the H.
    lift([[.002,.016],[-.024,.016],[-.031,.010],[-.029,.004],[-.022,0],[.033,0]]),
    lift([[-.020,0],[-.007,-.006],[-.006,-.012],[-.015,-.017],[-.033,-.017]]),
    lift([[.005,-.017],[.005,.017]]),
    lift([[.033,-.017],[.033,.017]]),
  ];
}

function surfaceProjector(pad,parts) {
  const ray=new Raycaster();
  const origin=new Vector3(), end=new Vector3(), localHit=new Vector3();
  return (x,y,lift) => {
    pad.localToWorld(origin.set(x,y,.24));
    pad.localToWorld(end.set(x,y,-.15));
    ray.set(origin,end.sub(origin).normalize());
    const hit=ray.intersectObjects(parts,false)[0];
    if(!hit) return null;
    const z=pad.worldToLocal(localHit.copy(hit.point)).z;
    return [x,y,z+lift];
  };
}

// Build a thin relief ribbon. Subdivide along the path and across its width,
// so it can track both the knee-roll curvature and the coarser side seams.
function relief(paths, width, lift, project) {
  const positions=[],indices=[];
  for(const path of paths) {
    for(let k=1;k<path.length;k++){
      const [ax,ay]=path[k-1], [bx,by]=path[k];
      const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
      if(len===0) continue;
      const nx=-dy/len,ny=dx/len;
      const count=Math.ceil(len/.0032);
      let before=null;
      for(let i=0;i<=count;i++){
        const t=i/count,x=ax+t*dx,y=ay+t*dy;
        const next=[];
        for(const side of [-1,0,1]){
          const u=width*.5*side;
          const p=project(x+nx*u,y+ny*u,lift+(side===0 ? .00024 : 0));
          if(!p) break;
          next.push(p);
        }
        if(next.length!==3){before=null;continue;}
        const first=positions.length/3;
        for(const p of next) positions.push(...p);
        if(before!==null) {
          for(let col=0;col<2;col++) {
            const a=before+col,b=first+col;
            indices.push(a,b,a+1,a+1,b,b+1);
          }
        }
        before=first;
      }
    }
  }
  if(!indices.length) return null;
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Brand the actual player/keeper pad shell, using the pad-local knee and shin
 * surface, rather than a floating prop. Can be called before or after fitting
 * the pad to its shin socket. Add the allocated GPU objects to an optional
 * owner Set so its scene cleanup can dispose them.
 */
export function brandLegPad(pad,owned) {
  if(!pad?.isObject3D || !/^(?:keeper_)?pad_[lr]$/.test(pad.name)) return null;
  const existing=pad.children.find(child=>child.name===NAME);
  if(existing) return existing;
  const parts=[];
  pad.traverse(object=>{ if(object.isMesh && object.geometry?.attributes?.position) parts.push(object); });
  if(!parts.length) return null;
  pad.updateWorldMatrix(true,true);
  const project=surfaceProjector(pad,parts);
  const branded=new Group();
  branded.name=NAME;
  const keeper=pad.name.startsWith('keeper_');
  const center=keeper?.052:.113;
  function mount(name,paths,width,lift,color,roughness=.57){
    const geometry=relief(paths,width,lift,project);
    if(!geometry) return;
    const material=new MeshStandardMaterial({color,roughness,metalness:0});
    const face=new Mesh(geometry,material);
    face.name=name;
    face.receiveShadow=true;
    // Millimetric inlays should not cast detached shadow outlines.
    face.castShadow=false;
    branded.add(face);
    owned?.add(geometry);
    owned?.add(material);
  }

  mount('SH joined relief',mouldedInsignia(center),.0064,.00165,NAVY,.48);
  mount('SH maroon knee pinstripe',[[[-.037,center+.027],[.029,center+.027],[.037,center+.021]]],.004,.00105,MAROON);
  mount('SH SPORTS lettering',lettering(-.0395,center-.035),.00155,.00105,INK,.65);
  const x=(pad.name.endsWith('_l')?-1:1);
  const makeSide=(s,w)=>[[[s*w,-.373],[s*(w+.004),-.31],[s*(w+.007),-.19],[s*(w+.008),-.07],[s*(w+.007),-.021]]];
  mount('SH navy side binding',makeSide(x,.067),.008,.001,NAVY);
  mount('SH maroon side binding',makeSide(-x,.067),.007,.001,MAROON);
  if(!branded.children.length) return null;
  pad.add(branded);
  return branded;
}
