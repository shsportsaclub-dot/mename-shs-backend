import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, Group, SRGBColorSpace } from '../vendor/three.module.js';
export const STADIUM_BRAND=Object.freeze({primary:'SH SPORTS',secondary:'SCORING HEROES',kicker:'MATCH THEATRE'});
export function stadiumBoardLayout(n=24){
 const count=Math.min(36,Math.max(12,Math.floor(n)||24)),radius=73.4;
 return Array.from({length:count},(_,i)=>{
  const a=(i+.5)*2*Math.PI/count;
  return {x:radius*Math.sin(a),z:radius*Math.cos(a)-10,y:1.02};
 });
}
function paint(w,h,wide){
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');
 const wash=ctx.createLinearGradient(0,0,w,0);wash.addColorStop(0,'#0d1c2e');wash.addColorStop(.58,'#1d3752');wash.addColorStop(1,'#101f33');
 ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
 ctx.fillStyle='#9c3048';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(w*.13,0);ctx.lineTo(w*.09,h);ctx.lineTo(0,h);ctx.fill();
 ctx.fillStyle='#d1b072';ctx.fillRect(w*.118,0,w*.008,h);
 ctx.fillStyle='#f7f4eb';ctx.font=`800 ${wide?91:87}px system-ui, sans-serif`;
 ctx.textBaseline='middle';ctx.fillText(wide?STADIUM_BRAND.secondary:STADIUM_BRAND.primary,w*.16,h*.45);
 if(wide){ctx.fillStyle='#d2b379';ctx.font='700 28px system-ui, sans-serif';ctx.fillText(STADIUM_BRAND.kicker,w*.17,h*.79);}
 const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;t.anisotropy=4;return t;
}
export function addStadiumMarks(scene,{small=false}={}){
 const group=new Group();group.name='Scoring Heroes stadium signage';scene.add(group);
 const boundary=new PlaneGeometry(13.8,1.21), boundaryMat=new MeshStandardMaterial({map:paint(1024,146,false),roughness:.88,emissive:'#d7e4ef',emissiveIntensity:.08});
 // Front faces point inward and keep the official teams' match data untouched.
 for(const p of stadiumBoardLayout(small?22:28)){
  const mesh=new Mesh(boundary,boundaryMat);
  mesh.position.set(p.x,p.y,p.z);
  mesh.lookAt(0,p.y,-10);group.add(mesh);
 }
 const backdrop=new MeshStandardMaterial({map:paint(1120,170,true),roughness:.84,emissive:'#eff6fd',emissiveIntensity:.06});
 const board=new Mesh(new PlaneGeometry(23,2.15),backdrop);board.position.set(0,4.39,67.6);board.rotation.y=Math.PI;group.add(board);
 return group;
}
