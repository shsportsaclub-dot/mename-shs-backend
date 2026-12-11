// Reduce authored garment expansion by region. Never shrink base anatomy,
// alter face/skin morphology, change skeleton weights, or stretch pads.
const ramp=(a,b,x)=>{const c=Math.max(0,Math.min(1,(x-a)/(b-a)));return c*c*(3-2*c)};
function bell(centre,width,x){return 1-ramp(0,width,Math.abs(x-centre));}
export function tailoringAt(x,y){
 const width=Math.abs(x);
 const shoulder=bell(.244,.137,width)*bell(1.459,.114,y);
 const sleeve=bell(.370,.093,width)*bell(1.436,.104,y);
 const hem=bell(1.015,.084,y)*(1-ramp(.146,.221,width));
 // Region weights change continuously, so skinning does not create a rigid seam.
 return {x:1-.36*shoulder-.14*sleeve-.22*hem,
   y:1-.37*shoulder-.10*sleeve-.13*hem,
   z:1-.22*shoulder-.13*sleeve-.20*hem};
}

// Narrow knit collar wings just below the neck, only over the front garment.
export function collarRelief(x,y,z){
 const w=Math.abs(x);
 const edgeY=1.494+.34*w;
 const wing=bell(edgeY,.026,y)*ramp(.022,.042,w)*(1-ramp(.091,.122,w));
 return .015*wing*ramp(.061,.104,z)*(1-ramp(1.537,1.542,y));
}

const cache=new WeakMap();
export function tailoredGeometry(geometry,jerseyIndex){
 if(!Number.isSafeInteger(jerseyIndex)||!geometry?.morphAttributes?.position?.[jerseyIndex])return geometry;
 let seen=cache.get(geometry);
 if(seen?.has(jerseyIndex))return seen.get(jerseyIndex);
 if(!geometry.morphTargetsRelative)return geometry;
 const mesh=geometry.clone(), rest=geometry.attributes.position;
 const move=mesh.morphAttributes.position[jerseyIndex],normal=mesh.morphAttributes.normal?.[jerseyIndex];
 for(let i=0;i<rest.count;i++){
  const f=tailoringAt(rest.getX(i),rest.getY(i));
  move.setXYZ(i,move.getX(i)*f.x,move.getY(i)*f.y,move.getZ(i)*f.z+collarRelief(rest.getX(i),rest.getY(i),rest.getZ(i)));
  if(normal){const n=(f.x+f.y+f.z)/3;normal.setXYZ(i,normal.getX(i)*n,normal.getY(i)*n,normal.getZ(i)*n);}
 }
 if(!seen){seen=new Map();cache.set(geometry,seen);}
 seen.set(jerseyIndex,mesh);
 return mesh;
}
