import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, DoubleSide } from '../vendor/three.module.js';

// A generic illustrated variation, not an assertion about the real player's hair.
export function groomFor(role,women,covered){
 if(covered)return {style:'covered',pony:0,band:false};
 if(role==='keeper')return {style:'headband',pony:women?.16:0,band:true};
 if(women&&role==='bowler')return {style:'tied',pony:.71,band:false};
 return {style:'short',pony:0,band:false};
}
export function addHeadband(socket,owner){
 if(!socket?.isObject3D)return null;
 const count=48,vertices=[],indices=[];
 // Thumb-thick elastic following the same fitted head socket as protective gear.
 for(let k=0;k<count;k++){
  const a=k/count*Math.PI*2,side=Math.sin(a),front=Math.cos(a);
  const h=.169+.008*front;
  for(const offset of [-.007,.007])vertices.push(side*.096,h+offset,front*.093+.003);
  const n=(k+1)%count;indices.push(k*2,n*2,k*2+1,k*2+1,n*2,n*2+1);
 }
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();
 const m=new MeshStandardMaterial({color:'#19283a',roughness:.91,metalness:0,side:DoubleSide});
 const band=new Mesh(g,m);band.name='Soft cloth sports headband';
 band.receiveShadow=true;
 socket.add(band);owner?.add(g);owner?.add(m);return band;
}
