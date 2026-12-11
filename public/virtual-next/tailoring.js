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

// Two folded knit leaves, raised away from the chest above the placket.
export function collarRelief(x,y,z){
 const w=Math.abs(x);
 const edgeY=1.493+.30*w;
 const wing=bell(edgeY,.026,y)*ramp(.018,.041,w)*(1-ramp(.093,.129,w));
 const opening=bell(1.528,.024,y)*(1-ramp(.009,.035,w));
 return (.014*wing-.004*opening)*ramp(.024,.071,z)*(1-ramp(1.538,1.551,y));
}
export function waistGather(x,y,z){
 const w=Math.abs(x);
 // A few shallow rolls at the tucked edge, with no additional torso bulk.
 const height=1.027+.009*ramp(.08,.17,w);
 const roll=bell(height,.020,y)*(.54+.46*Math.sin((w+.017)*133)**2);
 return .0055*roll*(1-ramp(.139,.182,w))*Math.sign(z)*ramp(.025,.064,Math.abs(z));
}

// Local fabric shading in the authored bind pose; the crests and team base
// colors remain in the caller. Front split, folded leaves, cuff and tucked hem.
export const poloConstructionGLSL=`
      float poloX=abs(rest.x), poloDrop=neck-rest.y;
      float poloFront=smoothstep(.020,.058,rest.z);
      float foldFloor=.013+.98*(poloX-.019);
      float foldEdge=.020+1.02*(.124-poloX);
      float poloLeaf=smoothstep(.005,.012,poloDrop)*(1.0-smoothstep(foldFloor,foldFloor+.004,poloDrop))
        *(1.0-smoothstep(foldEdge,foldEdge+.004,poloDrop))*smoothstep(.014,.021,poloX)*(1.0-smoothstep(.116,.125,poloX));
      float innerLimit=max(.003,.025-.39*poloDrop);
      float opening=(1.0-smoothstep(innerLimit,innerLimit+.003,poloX))*smoothstep(.001,.008,poloDrop)
        *(1.0-smoothstep(.048,.055,poloDrop));
      float underleaf=max(0.0,1.0-smoothstep(.001,.007,min(abs(poloDrop-foldFloor),abs(poloDrop-foldEdge))))
        *smoothstep(.018,.03,poloX)*(1.0-smoothstep(.109,.125,poloX))
        *smoothstep(.016,.022,poloDrop)*(1.0-smoothstep(.068,.076,poloDrop));
      float placket=(1.0-smoothstep(.007,.011,poloX))*smoothstep(.018,.029,poloDrop)*(1.0-smoothstep(.080,.088,poloDrop));
      float buttons=1.0-smoothstep(.0016,.0032,min(length(vec2(rest.x-.002,poloDrop-.037)),length(vec2(rest.x-.002,poloDrop-.063))));
      vec3 leafColour=mix(theatreShirt,theatreTrim,.18);
      cloth=mix(cloth,leafColour*(1.0+.12*(1.0-smoothstep(.021,.050,poloDrop))),poloLeaf*poloFront);
      cloth*=1.0-poloFront*(.39*opening+.21*underleaf+.11*placket);
      cloth=mix(cloth,mix(theatreShirt,theatreTrim,.3)*.63,buttons*poloFront*.67);
      float cuffEdge=1.0-smoothstep(.002,.006,abs(poloX-seamLimit+.010));
      cloth=mix(cloth,mix(theatreShirt,theatreTrim,.62),cuffEdge*hem);
      float cuffStitch=1.0-smoothstep(.0008,.0028,abs(poloX-seamLimit+.014));
      float tuck=1.0-smoothstep(.001,.0044,abs(rest.y-hemBase-.005));
      float tuckWidth=1.0-smoothstep(.145,.181,poloX);
      float roll=(sin((poloX+.017)*133.0)*.5+.5)*(1.0-smoothstep(.003,.024,abs(rest.y-hemBase-.015)));
      cloth*=1.0-.13*cuffStitch*hem-(.11*tuck+.075*roll)*tuckWidth;
`;

const cache=new WeakMap();
export function tailoredGeometry(geometry,jerseyIndex){
 if(!Number.isSafeInteger(jerseyIndex)||!geometry?.morphAttributes?.position?.[jerseyIndex])return geometry;
 let seen=cache.get(geometry);
 if(seen?.has(jerseyIndex))return seen.get(jerseyIndex);
 if(!geometry.morphTargetsRelative)return geometry;
 const mesh=geometry.clone(), rest=geometry.attributes.position;
 const move=mesh.morphAttributes.position[jerseyIndex],normal=mesh.morphAttributes.normal?.[jerseyIndex];
 for(let i=0;i<rest.count;i++){
  const x=rest.getX(i),y=rest.getY(i),z=rest.getZ(i),f=tailoringAt(x,y);
  move.setXYZ(i,move.getX(i)*f.x,move.getY(i)*f.y,move.getZ(i)*f.z+collarRelief(x,y,z)+waistGather(x,y,z));
  if(normal){const n=(f.x+f.y+f.z)/3;normal.setXYZ(i,normal.getX(i)*n,normal.getY(i)*n,normal.getZ(i)*n);}
 }
 if(!seen){seen=new Map();cache.set(geometry,seen);}
 seen.set(jerseyIndex,mesh);
 return mesh;
}
