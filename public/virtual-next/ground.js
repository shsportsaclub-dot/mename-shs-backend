import * as T from '../vendor/three.module.js';

const rng=seed=>()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
export function perimeterLayout(small=false){
 const rnd=rng(569261),spectators=[],trees=[];
 const people=small?528:984, treeCount=small?38:64;
 for(let i=0;i<people;i++){
  const row=i%3,a=(i/people)*Math.PI*2+(rnd()-.5)*.014;
  const r=75.3+row*1.12+rnd()*.48;
  spectators.push({x:r*Math.sin(a),z:r*Math.cos(a)-10,y:row*.26,h:1.34+rnd()*.52,c:i%11});
 }
 for(let i=0;i<treeCount;i++){
  const a=(i/treeCount)*Math.PI*2+(rnd()-.5)*.11,r=85+rnd()*13;
  trees.push({x:r*Math.sin(a),z:r*Math.cos(a)-10,y:0,h:3.8+rnd()*4.45,spread:2.5+rnd()*2.5,c:i%5,angle:a});
 }
 return {spectators,trees};
}

const lighting={
 day:{sky:'#73a9df',horizon:'#b9d1e7',glow:'#f9e6ba',fog:'#bfcec4',solar:2.42,ambient:1.32,flood:.12,bulbs:.12,fill:.38,exposure:1.02},
 dusk:{sky:'#495888',horizon:'#c39c8d',glow:'#f9ac71',fog:'#777f9f',solar:.95,ambient:.90,flood:1.32,bulbs:2.2,fill:.29,exposure:1.04},
 night:{sky:'#071426',horizon:'#253954',glow:'#537396',fog:'#33445c',solar:.05,ambient:.59,flood:2.65,bulbs:3.8,fill:.23,exposure:1.09}
};
for(const p of Object.values(lighting))Object.freeze(p);
export function lightPreset(phase){return Object.hasOwn(lighting,phase)?lighting[phase]:lighting.day;}

function mesh(geo,mat,{x=0,y=0,z=0}={},rot=0){
 const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.rotation.y=rot;return o;
}
function material(colour){return new T.MeshStandardMaterial({color:colour,roughness:.95});}
export function addPerimeter(scene,small=false){
 const group=new T.Group();group.name='SH ground, audience and tree line';scene.add(group);
 const {spectators,trees}=perimeterLayout(small);
 const rail=new T.Mesh(new T.CylinderGeometry(74.8,74.8,.88,96,1,true),new T.MeshStandardMaterial({color:'#45514d',side:T.DoubleSide,roughness:.9}));
 rail.position.set(0,.44,-10);group.add(rail);
 for(const [ri,high] of [[78.8,.32],[80.5,.64]]){
  const bank=new T.Mesh(new T.RingGeometry(ri-2.6,ri,96),new T.MeshStandardMaterial({color:'#677154',side:T.DoubleSide,roughness:1}));
  bank.rotation.x=-Math.PI/2;bank.position.set(0,high,-10);group.add(bank);
 }
 const people=new T.InstancedMesh(new T.BoxGeometry(.40,1,.32),material('#ffffff'),spectators.length);
 const heads=new T.InstancedMesh(new T.IcosahedronGeometry(.15,0),material('#ffffff'),spectators.length);
 const d=new T.Object3D(), colour=new T.Color();
 const shirts=['#e4ded0','#bcd2d3','#607487','#cc8e85','#878f92','#665d53','#839d87','#c9ae6d','#565b78','#a46856','#b9bec8'];
 const skin=['#ca9676','#b1805c','#956a54','#dfaa8a','#8c6258'];
 for(let i=0;i<spectators.length;i++){
  const p=spectators[i];
  d.position.set(p.x,p.y+p.h*.46,p.z);d.rotation.y=Math.atan2(p.x,p.z+10);d.scale.set(.92,p.h*.86,.92);d.updateMatrix();
  people.setMatrixAt(i,d.matrix);people.setColorAt(i,colour.set(shirts[p.c]));
  d.position.y=p.y+p.h*.99;d.scale.set(.86,1.04,.86);d.updateMatrix();heads.setMatrixAt(i,d.matrix);heads.setColorAt(i,colour.set(skin[i%skin.length]));
 }
 group.add(people,heads);
 const trunks=new T.InstancedMesh(new T.CylinderGeometry(.14,.30,1,6),material('#664f3c'),trees.length);
 const crownShape=new T.IcosahedronGeometry(1,2);
 const vertices=crownShape.attributes.position;
 for(let i=0;i<vertices.count;i++){
  const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
  const n=1+.10*Math.sin(14.7*x+15.1*y+18.1*z)+.075*Math.sin(23.2*x-8.6*y+25*z);
  vertices.setXYZ(i,n*x,n*y,n*z);
 }
 crownShape.computeVertexNormals();
 const clumps=small?5:7,crowns=new T.InstancedMesh(crownShape,material('#ffffff'),trees.length*clumps);
 const leaf=['#547240','#4a6137','#597a42','#667d47','#42683d'];
 for(let i=0;i<trees.length;i++){
  const p=trees[i];d.position.set(p.x,p.h*.32,p.z);d.rotation.y=p.angle;d.scale.set(1,p.h*.64,1);d.updateMatrix();trunks.setMatrixAt(i,d.matrix);
  for(let j=0;j<clumps;j++){
   const angle=p.angle+j*2.39996,index=i*clumps+j,reach=j?p.spread*(.26+.054*(j%4)):0;
   d.position.set(p.x+Math.sin(angle)*reach,p.h*(j?.67+.052*(j%5):.87),p.z+Math.cos(angle)*reach);
   d.rotation.set(.14*(j%3-1),angle,0);d.scale.set(p.spread*(j?.30:.47),p.h*(j?.24:.33),p.spread*(j?.32:.48));d.updateMatrix();
   crowns.setMatrixAt(index,d.matrix);crowns.setColorAt(index,colour.set(leaf[(p.c+j)%leaf.length]));
  }
 }
 group.add(trunks,crowns);
 const wall=material('#b5b9aa'),roof=material('#626f71'),glass=material('#3a505a');
 const walls=new T.BoxGeometry(13,2.2,4.8),eave=new T.BoxGeometry(13.8,.25,5.4),window=new T.BoxGeometry(9.8,.57,.07);
 for(const [x,z,angle] of [[-23,75,0],[31,-95,Math.PI]]){
  const pavilion=new T.Group();pavilion.position.set(x,.10,z);pavilion.rotation.y=angle;
  pavilion.add(mesh(walls,wall,{y:1.10}),mesh(eave,roof,{y:2.31}),mesh(window,glass,{y:1.42,z:-2.43}));
  group.add(pavilion);
 }
 const poles=new T.CylinderGeometry(.12,.24,13.4,8),frames=new T.BoxGeometry(3.1,1.13,.29);
 const lampMount=material('#55626b'),bulbs=new T.MeshStandardMaterial({color:'#dce7ee',emissive:'#dbeaee',emissiveIntensity:.1,roughness:.5});
 const panel=new T.PlaneGeometry(.24,.19);
 const bulbGrid=new T.InstancedMesh(panel,bulbs,4*6*3);
 for(const [i,[x,z]] of [[24,64],[-24,64],[24,-84],[-24,-84]].entries()){
  group.add(mesh(poles,lampMount,{x,y:6.7,z}));
  const fixture=new T.Group();fixture.position.set(x,13.4,z);fixture.lookAt(0,3,-10);fixture.updateMatrix();
  group.add(fixture);fixture.add(mesh(frames,lampMount));
  for(let row=0;row<3;row++)for(let col=0;col<6;col++){
   d.position.set((col-2.5)*.43,(row-1)*.30,.158);d.rotation.set(0,0,0);d.scale.set(1,1,1);d.updateMatrix();
   bulbGrid.setMatrixAt(i*18+row*6+col,new T.Matrix4().multiplyMatrices(fixture.matrix,d.matrix));
  }
 }
 group.add(bulbGrid);
 return bulbs;
}
