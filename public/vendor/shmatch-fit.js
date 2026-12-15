export function keeperClothAllowance(keeper,shirt){
 if(!keeper)return {ease:1,fold:1,hem:shirt?.004:0};
 return shirt?{ease:.72,fold:.56,hem:.003}:{ease:.54,fold:.50,hem:0};
}
const smooth=t=>{const x=Math.min(1,Math.max(0,t));return x*x*(3-2*x)};
export const matchClothRelief=(name,natural)=>natural?0:name==='Football shirt'?.018:.019;
export const matchTrouserHex=kit=>kit?.trousers||(kit?.id==='test-whites'?'#f1f0e9':null);

// All changes are in the garment's rest shape. The arm bend never changes the amount
// of cloth, and no vertex of the player, helmet, skeleton or skin is deformed.
export function matchClothFit([x,y,z],ref,axes,bodyPanel,profile,athleticSleeve=false) {
 const {hem,top,side,centerZ}=ref, span=top-hem, scale=Math.max(.70,Math.min(1.22,span/.487));
 if(profile==='keeper-flex'&&bodyPanel&&y>=hem-.00005&&y<hem+span*.35&&Math.abs(x)<side*.68){
  const w=(1-smooth((y-hem)/(span*.35)))*smooth((side*.68-Math.abs(x))/(side*.18));
  return [x*(1+.10*w),y-.038*scale*w,centerZ+(z-centerZ)*(1+.13*w)];
 }
 if(profile==='clean-waist'&&bodyPanel&&y>=hem-.00005&&y<hem+span*.54&&Math.abs(x)<side*.68){
  const w=(1-smooth((y-hem)/(span*.54)))*smooth((side*.68-Math.abs(x))/(side*.20));
  return [x*(1+.22*w),y-.052*scale*w,centerZ+(z-centerZ)*(1+.24*w)];
 }
 if(profile!=='clean-waist'&&profile!=='keeper-flex'&&bodyPanel&&y>=hem-.00005&&y<hem+span*.30&&Math.abs(x)<side*.68){
  const w=(1-smooth((y-hem)/(span*.30)))*smooth((side*.68-Math.abs(x))/(side*.18));
  return [x*(1+.19*w),y-.076*scale*w,centerZ+(z-centerZ)*(1+.255*w)];
 }
 if(y<hem+span*.51||Math.abs(x)<side*.535)return [x,y,z];
 for(const a of axes){
  if(x*a.x<=0)continue;
  const rx=x-a.x,ry=y-a.y,rz=z-a.z, t=rx*a.dx+ry*a.dy+rz*a.dz, u=t/a.length;
  if(u<.10||u>.72)continue;
  const mid=smooth((u-.10)/.19)*(1-smooth((u-.57)/.15));
  // Fit only the upper-sleeve radius in the rest shape. Leave the neck,
  // shoulder attachment and outer cuff edge in their original position.
  const k=mid*(athleticSleeve?.15:.085);
  return [x-k*(rx-t*a.dx),y-k*(ry-t*a.dy),z-k*(rz-t*a.dz)];
 }
 return [x,y,z];
}

const fitted=new WeakMap();
export function applyMatchClothFit(T,root,shirtMeshes,profile,athleticSleeve=false){
 const torso=shirtMeshes.find(m=>m.material.name==='Football shirt');
 if(!torso)return;
 const g=torso.geometry, pos=g.attributes.position;
 if(!pos||!g.index||torso.material.userData?.rbx)return;
 let hem=Infinity,top=-Infinity,side=0;
 for(let i=0;i<g.index.count;i++){const v=g.index.getX(i);hem=Math.min(hem,pos.getY(v));top=Math.max(top,pos.getY(v));side=Math.max(side,Math.abs(pos.getX(v)))}
 if(!(top-hem>.22&&top-hem<.70&&side>.19&&side<.51))return;
 const ref={hem,top,side,centerZ:0.013};
 const axes=[];root.updateMatrixWorld(true);
 for(const label of ['Left','Right']){
  const bone=n=>root.getObjectByName(label+n)||root.getObjectByName('mixamorig'+label+n);
  const shoulder=bone('Arm'), elbow=bone('ForeArm');if(!shoulder||!elbow)continue;
  const a=torso.worldToLocal(shoulder.getWorldPosition(new T.Vector3())), b=torso.worldToLocal(elbow.getWorldPosition(new T.Vector3())).sub(a), length=b.length();
  if(!(length>.15&&length<.5))continue;b.divideScalar(length);
  axes.push({x:a.x,y:a.y,z:a.z,dx:b.x,dy:b.y,dz:b.z,length});
 }
 for(const mesh of shirtMeshes){
  const src=mesh.geometry,p=src.attributes.position;if(!p)continue;
  const isBody=mesh.material.name==='Football shirt',key=mesh.material.name+'|'+(profile||'standard')+'|'+(athleticSleeve?'athletic':'regular');
  let cached=fitted.get(src);
  if(cached?.[key]){mesh.geometry=cached[key];continue}
  const copy=src.clone(), out=copy.attributes.position;
  for(let i=0;i<p.count;i++)out.setXYZ(i,...matchClothFit([p.getX(i),p.getY(i),p.getZ(i)],ref,axes,isBody,profile,athleticSleeve));
  out.needsUpdate=true;copy.computeBoundingSphere();
  // Preserve the source tangent/normal seams and the skin/morph weights.
  copy.userData={...copy.userData,shMatchDrape:true,shMatchFit:profile||'standard',shSleeveFit:athleticSleeve?'athletic-seam':'regular'};
  if(!cached){cached={};fitted.set(src,cached)}cached[key]=copy;
  mesh.geometry=copy;
 }
}
