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

// Some Rocketbox jerseys use disjoint skin/cloth triangles for rolled sleeves.
// Repair an asymmetric long sleeve on the original skinned forearm surface;
// changing arm width alone cannot bridge a gap between those material panels.
export function closeRocketboxSleeveGap(T,root,color) {
  const shirts=[],skins=[];
  root.updateMatrixWorld(true);
  root.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    if(m.material?.name==='Football shirt'&&m.material.userData.rbx)shirts.push(m);
    if(m.material?.name==='Skin'&&m.material.userData.tex==='body')skins.push(m);
  });
  if(!shirts.length||!skins.length)return;
  const axes=(m,side)=>{
    const bones=m.skeleton.bones, ids=['Arm','ForeArm','Hand'].map(n=>bones.findIndex(b=>b.name===side+n));
    if(ids.some(i=>i<0))return null;
    const origin=m.worldToLocal(bones[ids[1]].getWorldPosition(new T.Vector3()));
    const arm=m.worldToLocal(bones[ids[2]].getWorldPosition(new T.Vector3())).sub(origin);
    const len2=arm.lengthSq();
    return len2>0?{ids,origin,arm,invLength2:1/len2,unit:arm.clone().multiplyScalar(1/len2)}:null;
  };
  const count=(m,axis,lo,hi)=>{
    const {position:p,skinIndex:si,skinWeight:sw}=m.geometry.attributes,index=m.geometry.index;
    if(!axis||!p||!si||!sw||!index)return 0;
    const {ids,origin,unit}=axis,tmp=new T.Vector3();
    const from=m.geometry.drawRange.start,to=Math.min(index.count,from+m.geometry.drawRange.count);
    let n=0;
    for(let i=from;i+2<to;i+=3){
      let along=0,influence=0;
      for(let j=0;j<3;j++){
        const v=index.getX(i+j);
        along+=tmp.fromBufferAttribute(p,v).sub(origin).dot(unit);
        for(let k=0;k<4;k++)if(ids.includes(si.getComponent(v,k)))influence+=sw.getComponent(v,k);
      }
      if(influence>1.8&&along>3*lo&&along<3*hi)n++;
    }
    return n;
  };
  for(const skin of skins){
    for(const side of ['Left','Right']){
      const other=side==='Left'?'Right':'Left', axis=axes(skin,side);
      // Require a bare patch on one side, a real cuff beyond it, and an
      // uninterrupted opposite sleeve. Deliberately short sleeves stay short.
      if(!axis||count(skin,axis,.28,.64)<8||
         skins.some(m=>count(m,axes(m,other),.26,.76)>2)||
         !shirts.some(m=>count(m,axes(m,side),.78,.98)>8)||
         !shirts.some(m=>count(m,axes(m,other),.84,1.025)>8))continue;
      const material=skin.material.clone();
      material.userData.shSleeveRepair=side;
      material.customProgramCacheKey=()=> 'sh-rocketbox-forearm-repair-v1';
      material.onBeforeCompile=sh=>{
        sh.uniforms.shSleeveElbow={value:axis.origin};
        sh.uniforms.shSleeveAlong={value:axis.unit};
        sh.uniforms.shSleeveAxis={value:axis.arm};
        sh.uniforms.shSleeveInvLength2={value:axis.invLength2};
        sh.uniforms.shSleeveColor={value:color};
        sh.vertexShader='varying vec3 shSleeveOffset;\nuniform vec3 shSleeveElbow,shSleeveAlong,shSleeveAxis;\nuniform float shSleeveInvLength2;\n'+
          sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          shSleeveOffset=position-shSleeveElbow;
          float shT=dot(shSleeveOffset,shSleeveAlong);
          vec3 shRadial=shSleeveOffset-shSleeveAxis*shT;
          float shLift=smoothstep(.19,.33,shT)*(1.0-smoothstep(.84,.98,shT));
          shLift*=1.0-smoothstep(.10,.145,dot(shRadial,shRadial)*shSleeveInvLength2);
          transformed+=normalize(objectNormal)*length(shSleeveAxis)*.019*shLift;`);
        sh.fragmentShader='varying vec3 shSleeveOffset;\nuniform vec3 shSleeveColor,shSleeveAlong,shSleeveAxis;\nuniform float shSleeveInvLength2;\n'+
          sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          float shSleeveT=dot(shSleeveOffset,shSleeveAlong);
          vec3 shSleeveRadial=shSleeveOffset-shSleeveAxis*shSleeveT;
          float shHemAA=clamp(fwidth(shSleeveT),.001,.015);
          float shFabric=smoothstep(.12,.19,shSleeveT)*(1.0-smoothstep(1.015-shHemAA,1.015+shHemAA,shSleeveT));
          shFabric*=1.0-smoothstep(.115,.15,dot(shSleeveRadial,shSleeveRadial)*shSleeveInvLength2);
          diffuseColor.rgb=mix(diffuseColor.rgb,shSleeveColor*.94,shFabric);
          `).replace('#include <roughnessmap_fragment>',
            '#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.86,shFabric);');
      };
      skin.material=material;
      skin.userData.ownMat=1;
      return;
    }
  }
}
