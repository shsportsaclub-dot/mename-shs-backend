// Original procedural broadcast art. The live fixture, venue clock, and roster don't affect these textures.
const seed = initial => {
  let n = initial;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};

export function drawTurf(ctx, w, h) {
  const mow = ctx.createLinearGradient(0,0,w,0);
  for (let band=0; band<6; band++) {
    const c=band%2?'#3d7041':'#47794a', next=band%2?'#47794a':'#3d7041';
    mow.addColorStop(band/6,c);
    mow.addColorStop((band+.97)/6,c);
    if(band<5)mow.addColorStop((band+1)/6,next);
  }
  ctx.fillStyle=mow;
  ctx.fillRect(0,0,w,h);
  const rand=seed(146);
  for(let i=0;i<55;i++){
    const x=rand()*w,y=rand()*h,r=w*(.015+rand()*.082);
    const tint=ctx.createRadialGradient(x,y,0,x,y,r);
    tint.addColorStop(0,i%2?'rgba(22,43,21,.13)':'rgba(161,169,102,.13)');
    tint.addColorStop(1,'rgba(90,112,54,0)');
    ctx.fillStyle=tint;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  for(let i=0;i<12500;i++){
    ctx.fillStyle=i%2?'rgba(28,61,34,.17)':'rgba(157,176,108,.14)';
    ctx.fillRect(rand()*w,rand()*h,.4+rand()*1.3,.6+rand()*2.5);
  }
}

export const spectatorColors=['#435f74','#516871','#456155','#687479','#878b7d','#967052','#8d6556','#394854','#b6b0a2','#6c514d','#586c80','#474a5e'];

export function drawTerraces(ctx,w,h) {
  const rand=seed(389),cols=64,rows=16,cw=w/cols,rh=h/rows;
  const skin=['#8a6c58','#9a7252','#65433b','#ae876e','#b0907b'];
  ctx.fillStyle='#4e5358';ctx.fillRect(0,0,w,h);
  for(let r=0;r<rows;r++){
    const y=r*rh;
    ctx.fillStyle=r%2?'#62666a':'#585c60';ctx.fillRect(0,y,w,rh);
    ctx.fillStyle='#31383e';ctx.fillRect(0,y+rh*.83,w,rh*.17);
    for(let i=0;i<cols;i++){
      const x=i*cw;
      if(i%16===15){ctx.fillStyle='#777a7c';ctx.fillRect(x,y,cw,rh);ctx.fillStyle='#474c53';ctx.fillRect(x,y+rh*.83,cw,rh*.17);continue}
      ctx.fillStyle=r%2?'#405d76':'#497088';
      ctx.fillRect(x+cw*.1,y+rh*.2,cw*.8,rh*.52);
      if(rand()>(.52+.29*Math.sin(i*.27+r*.16)**2))continue;
      const sx=x+cw*(.37+.26*rand()),sy=y+rh*(.23+.22*rand());
      const body=cw*(.47+rand()*.29),head=rh*(.115+rand()*.057),sh=sy+rh*.22;
      ctx.fillStyle='#34383c';ctx.fillRect(sx-body*.34,sh+rh*.32,body*.68,rh*.20);
      ctx.fillStyle=spectatorColors[(rand()*spectatorColors.length)|0];
      ctx.beginPath();ctx.moveTo(sx-body*.39,sh+rh*.33);
      ctx.quadraticCurveTo(sx-body*.59,sh-rh*.04,sx-body*.22,sh-rh*.05);
      ctx.lineTo(sx+body*.22,sh-rh*.05);
      ctx.quadraticCurveTo(sx+body*.59,sh-rh*.04,sx+body*.39,sh+rh*.33);
      ctx.closePath();ctx.fill();
      ctx.fillStyle=skin[(rand()*skin.length)|0];
      ctx.beginPath();ctx.ellipse(sx,sy,head*.8,head,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=rand()<.15?'#a9a6a0':'#383737';
      ctx.beginPath();ctx.ellipse(sx,sy-head*.23,head*.78,head*.72,0,Math.PI,Math.PI*2);ctx.fill();
    }
  }
}

export function drawWornWicket(ctx,w,h) {
  const rand=seed(129), dry=ctx.createLinearGradient(0,0,w,0);
  for (const [x,c] of [[0,'#a89773'],[.07,'#c2ad81'],[.23,'#b9a67e'],[.49,'#c8b68f'],[.81,'#b8a681'],[.95,'#c2ad81'],[1,'#9c8b6b']])dry.addColorStop(x,c);
  ctx.fillStyle=dry;ctx.fillRect(0,0,w,h);
  for(const end of [.095,.905]){
    for(let i=0;i<780;i++){
      const x=w*(.19+rand()*.65), y=h*(end+(rand()-.5)*.113);
      ctx.fillStyle=i%2?'rgba(147,104,71,.115)':'rgba(221,204,161,.15)';
      ctx.fillRect(x,y,.6+1.9*rand(),.7+3.3*rand());
    }
  }
  for(let i=0;i<9500;i++){
    ctx.fillStyle=i%2?'rgba(106,94,70,.13)':'rgba(223,209,173,.14)';
    ctx.fillRect(rand()*w,rand()*h,.6+rand()*1.2,.6+rand()*2.9);
  }
}

// These atlases bake strong dark shading into the original gray clothes. Keep
// folds and cutout alpha while allowing venue lighting to define the shadows.
export function setClothResponse(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
    #ifdef USE_MAP
      vec4 sampledDiffuseColor = texture2D(map, vMapUv);
      sampledDiffuseColor.rgb = mix(vec3(.57), sampledDiffuseColor.rgb, .68);
      diffuseColor *= sampledDiffuseColor;
    #endif
  `);
}

const ease=(lo,hi,x)=>{
  const t=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
};

export function sleeveShape(along, upperArmWeight) {
  return 1-.27*ease(-.22,.24,along)*(1-ease(.39,.84,along))*ease(.15,.84,upperArmWeight);
}

// Fit the sleeve in the rest shape, before skinning. Several material groups
// use the same positions but different atlas cutouts. Share the altered
// positions across them so a cuff or the skin next to it cannot pull apart.
const sleevePositions=new WeakMap(), sleeveGeometry=new WeakMap();
export function fitRocketboxSleeves(T,root) {
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const g=mesh.geometry, p=g.attributes.position, ids=g.attributes.skinIndex, weights=g.attributes.skinWeight;
    if(!p||!ids||!weights)return;
    const cached=sleeveGeometry.get(g);
    if(cached){mesh.geometry=cached;return}
    let positions=sleevePositions.get(p);
    if(!positions){
      const j=mesh.skeleton.bones, axes=[];
      for(const side of ['Left','Right']){
        const idx=j.findIndex(x=>x.name===side+'Arm'), elbow=j.find(x=>x.name===side+'ForeArm');
        if(idx<0||!elbow)continue;
        const base=mesh.worldToLocal(j[idx].getWorldPosition(new T.Vector3())),
          axis=mesh.worldToLocal(elbow.getWorldPosition(new T.Vector3())).sub(base);
        if(axis.lengthSq()>0)axes.push({idx,base,axis,length2:axis.lengthSq()});
      }
      if(!axes.length)return;
      positions=p.clone();
      const point=new T.Vector3(), offset=new T.Vector3(), radial=new T.Vector3();
      for(let i=0;i<p.count;i++){
        point.fromBufferAttribute(p,i);
        for(const {idx,base,axis,length2} of axes){
          let w=0;
          for(let k=0;k<4;k++)if(ids.getComponent(i,k)===idx)w+=weights.getComponent(i,k);
          if(w<=.15)continue;
          offset.copy(point).sub(base);
          const along=offset.dot(axis)/length2,keep=sleeveShape(along,w);
          if(keep<1){
            radial.copy(offset).addScaledVector(axis,-along);
            point.addScaledVector(radial,keep-1);
          }
        }
        positions.setXYZ(i,point.x,point.y,point.z);
      }
      sleevePositions.set(p,positions);
    }
    const cut=new T.BufferGeometry();
    cut.name=g.name;cut.setIndex(g.index);cut.setDrawRange(g.drawRange.start,g.drawRange.count);
    for(const [name,a] of Object.entries(g.attributes))cut.setAttribute(name,name==='position'?positions:a);
    for(const grp of g.groups)cut.addGroup(grp.start,grp.count,grp.materialIndex);
    cut.morphAttributes=g.morphAttributes;cut.morphTargetsRelative=g.morphTargetsRelative;
    cut.userData={...g.userData,shSleeveFit:true};
    sleeveGeometry.set(g,cut);mesh.geometry=cut;
  });
}
