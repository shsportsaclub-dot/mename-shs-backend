/* Scoring Heroes: original kit for the animated human model. Everything here is generated in code (colours painted per body part from the skin weights, helmet, pads, gloves, caps, hats, name on the back). No bought or copied assets. */
import * as THREE_NS from 'three';
import {groomGeometry,clothFit,garmentFitBounds} from '../shb/js/player-appearance.js';
/* the owner's own pro helmet module (sh-helmet.js, used exactly as he made it): it reads THREE from window and registers window.ScoringHeroesHelmet */
try{if(!window.THREE)window.THREE=THREE_NS;if(!window.ScoringHeroesHelmet)await import(new URL('./sh-helmet.js',import.meta.url).href)}catch(e){console.warn('SH helmet module',e)}
try{window.SH_VENDOR_BASE=window.SH_VENDOR_BASE||new URL('./',import.meta.url).href;if(!window.ScoringHeroesPads)await import(new URL('./sh-pads.js',import.meta.url).href)}catch(e){console.warn('SH pads module',e)}   /* the owner's pads module (same API as his helmet) */
const geoCache=new Map(),matCache=new Map(),texCache=new Map(),fitCache=new WeakMap();
function fitBounds(geometry){
 let b=fitCache.get(geometry);
 if(!b){b=garmentFitBounds(geometry.attributes.position,geometry.index);fitCache.set(geometry,b)}
 return b;
}
function groupOf(b){b=b.replace('mixamorig','').replace(/^(Left|Right)/,'');
 if(/Head|Neck|Eye/.test(b))return'skin';
 if(/Hand|ForeArm/.test(b))return'skin';
 if(/Shoulder|Spine|Arm/.test(b))return'shirt';
 if(/UpLeg|Hips/.test(b))return'pants';
 if(/Foot|Toe/.test(b))return'shoes';
 if(/Leg/.test(b))return'shin';
 return'skin'}
export function palette(T,o){const sh=new T.Color(o.shirt||'#2563eb'),dk=(c,f)=>new T.Color(c).multiplyScalar(f);
 const kind=o.kit||'field',soccer=kind==='soccer',court=kind==='court'||kind==='vest';
 const pants=new T.Color(o.pants||(soccer||court?'#f3f4f6':dk(sh,.82).getStyle()));
 return{key:[sh.getHexString(),pants.getHexString(),kind,o.skin||''].join(),skin:new T.Color(o.skin||'#c68a5a'),shirt:sh,pants,shin:soccer?sh.clone():(kind==='ump'||kind==='field'||kind==='bat'||kind==='bowl'||kind==='wk'?pants.clone():new T.Color('#c68a5a')),shoes:new T.Color(kind==='ump'?'#111':'#f4f4f4')}}
function paint(T,mesh,names,pal){const k=mesh.name+'|'+pal.key;let g=geoCache.get(k);if(g)return g;g=mesh.geometry.clone();const si=g.attributes.skinIndex,sw=g.attributes.skinWeight,n=g.attributes.position.count,col=new Float32Array(n*3),gr=names.map(groupOf);
 for(let i=0;i<n;i++){let r=0,gg=0,b=0,t=0;for(let j=0;j<4;j++){const w=sw.getComponent(i,j);if(w<=0)continue;const c=pal[gr[si.getComponent(i,j)]]||pal.skin;r+=c.r*w;gg+=c.g*w;b+=c.b*w;t+=w}if(t>0){r/=t;gg/=t;b/=t}else{r=pal.skin.r;gg=pal.skin.g;b=pal.skin.b}col[i*3]=r;col[i*3+1]=gg;col[i*3+2]=b}
 g.setAttribute('color',new T.BufferAttribute(col,3));geoCache.set(k,g);return g}
function logoTex(T,col){const k='logo|'+col;let t=texCache.get(k);if(t)return t;const c=document.createElement('canvas');c.width=128;c.height=64;const x=c.getContext('2d');x.fillStyle=col;x.font='900 40px Arial Black,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('SH',64,24);x.font='700 11px Arial,sans-serif';x.fillText('SCORING HEROES',64,52);t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;texCache.set(k,t);return t}
function jerseyLogoTexture(T,url){let t=texCache.get(url);if(!t){t=new T.TextureLoader().load(url);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;texCache.set(url,t)}return t}
// Project the artwork on the FRONT of the shirt in its bind pose. It then skins with the cloth,
// rather than hovering in front of the player or sliding independently when the arms are raised.
function printJerseyLogo(T,material,geometry,uniform){
 geometry.computeBoundingBox();const box=geometry.boundingBox,h=box.max.y-box.min.y;
 if(!(h>0))return;
 const prior=material.onBeforeCompile,priorKey=material.customProgramCacheKey,art=jerseyLogoTexture(T,uniform.logo);
 const teamArt={value:art},hasTeam={value:0},teamCrop={value:new T.Vector4(0,0,1,1)},teamRound={value:0};
 const boardBadgeCrop={
  '/emblems/country-india.webp':[.395,.20,.54,.68],
  '/emblems/country-south-africa.webp':[.325,.215,.55,.575],
 };
 const setCrest=url=>{
  teamArt.value=url?jerseyLogoTexture(T,url):art;hasTeam.value=url?1:0;
  const crop=boardBadgeCrop[url];teamCrop.value.set(...(crop||[0,0,1,1]));teamRound.value=crop?1:0;
 };
 setCrest(uniform.crest);
 const fit=new T.Vector2(box.min.y,h),neckY=(fitBounds(geometry).frontNeck-box.min.y)/h;
 material.onBeforeCompile=function(shader,renderer){
  prior.call(this,shader,renderer);
  shader.uniforms.shJerseyArt={value:art};shader.uniforms.shTeamArt=teamArt;
  shader.uniforms.shHasTeam=hasTeam;shader.uniforms.shTeamCrop=teamCrop;shader.uniforms.shTeamRound=teamRound;shader.uniforms.shJerseyFit={value:fit};shader.uniforms.shNeckY={value:neckY};
  shader.vertexShader='uniform vec2 shJerseyFit; varying vec3 shJerseyLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nshJerseyLocal=vec3(position.x/shJerseyFit.y,(position.y-shJerseyFit.x)/shJerseyFit.y,normal.z);');
  shader.fragmentShader=`uniform sampler2D shJerseyArt,shTeamArt;
uniform float shHasTeam,shTeamRound,shNeckY; uniform vec4 shTeamCrop; varying vec3 shJerseyLocal;
float shCollarEdge(vec2 p,vec2 a,vec2 b){
 vec2 v=b-a,w=p-a;return (v.y*w.x-v.x*w.y)/length(v);
}
bool shInPrint(vec2 q){return all(greaterThanEqual(q,vec2(0.0))) && all(lessThanEqual(q,vec2(1.0)));}
`+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
vec2 shP=shJerseyLocal.xy; vec4 shBadge=vec4(0.0);
if(shJerseyLocal.z > 0.15){
 // Collar and placket are folded jersey cloth, projected onto the skinned front.
 float dy=shNeckY-shP.y; vec2 uvP=vec2(abs(shP.x),dy);
 vec2 ca=vec2(.061,-.010),cb=vec2(.005,.014),cc=vec2(.029,.050);
 float wing=min(shCollarEdge(uvP,ca,cb),min(shCollarEdge(uvP,cb,cc),shCollarEdge(uvP,cc,ca)));
 float fold=smoothstep(-.0016,.001,wing);
 float hem=smoothstep(-.0028,-.0014,wing)*(1.0-smoothstep(.0005,.0042,wing));
 float placket=(1.0-smoothstep(.006,.008,abs(shP.x)))*smoothstep(0.0,.012,dy)*(1.0-smoothstep(.060,.066,dy));
 float b1=1.0-smoothstep(.0010,.0017,length(vec2(shP.x+.001,dy-.026)));
 float b2=1.0-smoothstep(.0010,.0017,length(vec2(shP.x+.001,dy-.047)));
 diffuseColor.rgb*=1.0+.055*fold-.21*hem-.13*placket-.22*max(b1,b2);
 vec2 shHelmet=(shP-vec2(-0.049,0.745))/vec2(0.057,0.047)+0.5;
 vec2 shCrest=(shP-vec2(0.049,0.745))/vec2(0.047,0.047)+0.5;
 if(shInPrint(shHelmet)){
  vec2 shCutUv=vec2(shHelmet.x*0.454,shHelmet.y);
  float shCut=mix(0.373,0.410,smoothstep(0.13,0.68,shCutUv.y))+0.035*smoothstep(0.74,0.87,shCutUv.y);
  shBadge=texture2D(shJerseyArt,shCutUv);
  shBadge.a*=1.0-smoothstep(shCut-0.004,shCut,shCutUv.x);
 }else if(shHasTeam>0.5 && shInPrint(shCrest)){
  shBadge=texture2D(shTeamArt,shTeamCrop.xy+shCrest*shTeamCrop.zw);
  if(shTeamRound>0.5)shBadge.a*=1.0-smoothstep(0.46,0.50,length(shCrest-0.5));
 }
}else if(shJerseyLocal.z < -0.15){
 // Looking at the back reverses local X, so the full lettering stays readable.
 vec2 shBack=(vec2(-shP.x,shP.y)-vec2(0.0,0.644))/vec2(0.139,0.0497)+0.5;
 if(shInPrint(shBack))shBadge=texture2D(shJerseyArt,shBack);
}
diffuseColor.rgb=mix(diffuseColor.rgb,shBadge.rgb,shBadge.a*smoothstep(0.15,0.56,abs(shJerseyLocal.z)));
`);
 };
 material.customProgramCacheKey=()=>priorKey.call(material)+'|sh-jersey-print-three-slots-polo';
 return setCrest;
}
function nameTex(T,name,col){const k=name+'|'+col;let t=texCache.get(k);if(t)return t;const c=document.createElement('canvas');c.width=256;c.height=96;const x=c.getContext('2d');x.clearRect(0,0,256,96);x.fillStyle=col;x.font='900 44px Arial Black,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';let s=String(name).toUpperCase();while(x.measureText(s).width>240&&s.length>3)s=s.slice(0,-1);x.fillText(s,128,48);t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;texCache.set(k,t);return t}
const M=(T,c,r)=>new T.MeshStandardMaterial({color:c,roughness:r==null?.6:r,metalness:.05});
function cap(T,col){const g=new T.Group(),m=M(T,col,.72),btn=M(T,new T.Color(col).multiplyScalar(.75),.75);const d=new T.Mesh(new T.SphereGeometry(.126,20,12,0,Math.PI*2,0,Math.PI*.55),m);g.add(d);const topBtn=new T.Mesh(new T.SphereGeometry(.014,10,8),btn);topBtn.position.set(0,.128,0);g.add(topBtn);const pk=new T.Mesh(new T.CylinderGeometry(.105,.105,.009,24,1,false,-Math.PI*.42,Math.PI*.84),m);pk.scale.z=1.05;pk.position.set(0,.03,.07);pk.rotation.x=.2;g.add(pk);g.userData.setKitColor=color=>{m.color.set(color);btn.color.set(color).multiplyScalar(.75)};return g}
function hairShell(T,col){const g=new T.Group(),m=M(T,col,.9),A=new T.Mesh(new T.SphereGeometry(.134,20,10,0,Math.PI*2,0,Math.PI*.3),m),B=new T.Mesh(new T.SphereGeometry(.134,20,10,Math.PI/2+.95,Math.PI*2-1.9,Math.PI*.3,Math.PI*.3),m);A.scale.set(1,1,1.08);B.scale.set(1,1,1.08);g.add(A,B);return g}
/* Pro batting helmet, all generated here: cloth-weave shell in the team colour with stitched panel seams, crown button and vents, a cambered peak,
   the SH / SCORING HEROES crest on the front, temple plates carrying the grille, and an open-jaw titanium grille so the player's own face shows. */
function helmetCloth(T,col){const k='hcloth|'+col;let t=texCache.get(k);if(t)return t;const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle=col;x.fillRect(0,0,256,256);
 x.fillStyle='rgba(255,255,255,.05)';for(let y=0;y<256;y+=3)x.fillRect(0,y,256,1);x.fillStyle='rgba(0,0,0,.06)';for(let q=0;q<256;q+=3)x.fillRect(q,0,1,256);
 t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(4,3);texCache.set(k,t);return t}
function crestTex(T){let t=texCache.get('hcrest');if(t)return t;const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
 x.beginPath();x.moveTo(128,14);x.lineTo(226,50);x.lineTo(214,150);x.quadraticCurveTo(196,212,128,244);x.quadraticCurveTo(60,212,42,150);x.lineTo(30,50);x.closePath();   /* shield */
 const g=x.createLinearGradient(0,0,256,256);g.addColorStop(0,'#0b1a3a');g.addColorStop(1,'#14306b');x.fillStyle=g;x.fill();x.lineWidth=10;x.strokeStyle='#e8ecf4';x.stroke();x.lineWidth=4;x.strokeStyle='#c8102e';x.stroke();
 x.fillStyle='#c8102e';x.beginPath();x.moveTo(52,92);x.lineTo(204,60);x.lineTo(196,84);x.lineTo(56,112);x.fill();x.fillStyle='#2563eb';x.beginPath();x.moveTo(60,186);x.lineTo(200,154);x.lineTo(190,176);x.lineTo(70,204);x.fill();
 x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='italic 900 74px Arial Black,Arial,sans-serif';x.fillText('SH',128,128);x.font='900 19px Arial,sans-serif';x.fillText('SCORING',128,174);x.fillText('HEROES',128,196);
 t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;texCache.set('hcrest',t);return t}
function plateTex(T){let t=texCache.get('hplate');if(t)return t;const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,256,64);g.addColorStop(0,'#0b1220');g.addColorStop(.5,'#1e293b');g.addColorStop(1,'#0b1220');x.fillStyle=g;x.fillRect(0,0,256,64);
 x.strokeStyle='#c8102e';x.lineWidth=4;x.strokeRect(3,3,250,58);x.fillStyle='#fff';x.font='900 21px Arial,sans-serif';x.textBaseline='middle';x.fillText('SCORING',58,22);x.fillStyle='#60a5fa';x.fillText('HEROES',58,44);x.fillStyle='#fff';x.font='italic 900 30px Arial Black,Arial';x.fillText('SH',8,33);
 t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;texCache.set('hplate',t);return t}
/* his helmet, sized onto our head seat: his dome centre sits 0.118 above its origin and is ~0.106 wide, ours is centred at the seat and 0.137 wide */
function ownerHelmet(T,col,shirt){const H=window.ScoringHeroesHelmet;if(!H||!H.create)return null;const hx=c=>'#'+new T.Color(c).getHexString();
 const inner=H.create({jerseyPrimary:hx(shirt||col),jerseySecondary:'#c8102e',jerseyDark:hx(col)}),g=new T.Group();inner.position.y=-.118;g.add(inner);g.scale.setScalar(1.27);g.userData.setKit=cfg=>H.syncToJersey(inner,cfg);return g}
function helmet(T,col,shirt){const own=ownerHelmet(T,col,shirt);if(own)return own;const g=new T.Group(),hex='#'+new T.Color(col).getHexString(),R=.134,SX=1.02,SZ=1.12;
 const m=new T.MeshStandardMaterial({color:'#ffffff',map:helmetCloth(T,hex),roughness:.78,metalness:.03}),mt=new T.MeshStandardMaterial({color:'#d7dee8',roughness:.2,metalness:.9}),dk=M(T,'#111827',.75),pad=M(T,'#334155',.5);
 const shell=new T.SphereGeometry(R,48,24,0,Math.PI*2,0,Math.PI*.66),P=shell.attributes.position;   /* edge: high at the front (just above the brows, the face stays open), over the ears at the sides, low at the back */
 for(let i=0;i<P.count;i++){const x=P.getX(i),y=P.getY(i),z=P.getZ(i),th=Math.atan2(x,z),ph=Math.acos(Math.max(-1,Math.min(1,y/R))),c=Math.cos(th),lim=Math.PI*(c>0?.66-.2*Math.pow(c,1.5):.66+.04*-c),p2=ph/(Math.PI*.66)*lim;
  P.setXYZ(i,R*Math.sin(p2)*Math.sin(th),R*Math.cos(p2),R*Math.sin(p2)*Math.cos(th))}
 shell.computeVertexNormals();const d=new T.Mesh(shell,m);d.scale.set(SX,1,SZ);g.add(d);
 const liner=new T.Mesh(new T.SphereGeometry(R*.96,24,14,0,Math.PI*2,0,Math.PI*.62),new T.MeshStandardMaterial({color:'#0f172a',roughness:.9,side:T.BackSide}));liner.scale.set(SX,1,SZ);g.add(liner);
 const on=(th,ph,o=0)=>new T.Vector3((R+o)*SX*Math.sin(ph)*Math.sin(th),(R+o)*Math.cos(ph),(R+o)*SZ*Math.sin(ph)*Math.cos(th));
 for(const th of[0,Math.PI/2,Math.PI,Math.PI*1.5]){const pts=[];for(let k=0;k<=16;k++)pts.push(on(th,k/16*Math.PI*(th===0?.43:.58),.0012));g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),20,.0014,6,false),m))}   /* stitched seams */
 const btn=new T.Mesh(new T.CylinderGeometry(.013,.015,.005,16),m);btn.position.y=R+.002;g.add(btn);
 for(const [th,ph] of[[.75,.5],[-.75,.5],[2.4,.5],[-2.4,.5]]){const p=on(th,ph,.0008),v=new T.Mesh(new T.TorusGeometry(.008,.002,6,14),dk);v.position.copy(p);v.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),p.clone().normalize());g.add(v)}   /* air vents */
 const sh=new T.Shape();sh.moveTo(-.118,0);sh.quadraticCurveTo(0,.012,.118,0);sh.quadraticCurveTo(.11,.06,.05,.088);sh.quadraticCurveTo(0,.097,-.05,.088);sh.quadraticCurveTo(-.11,.06,-.118,0);   /* peak, cambered down at the sides */
 const pg=new T.ExtrudeGeometry(sh,{depth:.006,bevelEnabled:true,bevelSize:.002,bevelThickness:.002,bevelSegments:3});pg.rotateX(Math.PI/2);const PP=pg.attributes.position;for(let i=0;i<PP.count;i++){const x=PP.getX(i),z=PP.getZ(i);PP.setY(i,PP.getY(i)-x*x*1.3-Math.max(0,z)*.12)}pg.computeVertexNormals();
 const pk=new T.Mesh(pg,m);pk.position.set(0,.05,R*SZ*.8);g.add(pk);
 const cg=new T.PlaneGeometry(.06,.06,8,8),CP=cg.attributes.position;for(let i=0;i<CP.count;i++){const x=CP.getX(i),y=CP.getY(i);CP.setZ(i,-(x*x+y*y)*4)}cg.computeVertexNormals();
 const crest=new T.Mesh(cg,new T.MeshStandardMaterial({map:crestTex(T),transparent:true,alphaTest:.05,roughness:.35,metalness:.25,polygonOffset:true,polygonOffsetFactor:-4}));crest.position.set(0,.086,R*SZ*.9);crest.rotation.x=-.42;g.add(crest);
 const pm=new T.MeshStandardMaterial({map:plateTex(T),roughness:.35,metalness:.4});
 for(const s of[-1,1]){const pl=new T.Mesh(new T.BoxGeometry(.004,.022,.084),[pm,pm,dk,dk,dk,dk]);pl.position.set(s*R*SX*1.0,.012,.05);pl.rotation.y=s*-.12;g.add(pl);
  for(const z of[.022,.078]){const sc=new T.Mesh(new T.CylinderGeometry(.004,.0045,.003,12),mt);sc.rotation.z=Math.PI/2;sc.position.set(s*(R*SX+.004),.012,z);g.add(sc)}
  const ck=new T.Mesh(new T.BoxGeometry(.012,.05,.05),pad);ck.position.set(s*.112,-.03,.055);ck.rotation.y=s*.15;g.add(ck)}
 /* open-jaw titanium grille: three bars round the face into the temple mounts, two uprights, nothing over the mouth or chin */
 const wire=pts=>g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),32,.0028,8,false),mt));
 wire([[-.137,.012,.03],[-.13,-.004,.1],[-.085,-.008,.168],[0,-.008,.19],[.085,-.008,.168],[.13,-.004,.1],[.137,.012,.03]]);
 wire([[-.128,-.03,.05],[-.115,-.04,.115],[-.07,-.044,.168],[0,-.045,.184],[.07,-.044,.168],[.115,-.04,.115],[.128,-.03,.05]]);
 wire([[-.12,-.05,.04],[-.1,-.075,.1],[-.055,-.088,.15],[0,-.09,.165],[.055,-.088,.15],[.1,-.075,.1],[.12,-.05,.04]]);
 for(const s of[-1,1])wire([[s*.06,-.006,.179],[s*.057,-.044,.176],[s*.05,-.088,.152]]);
 const strap=new T.Mesh(new T.TorusGeometry(.075,.005,6,16,Math.PI),dk);strap.rotation.x=Math.PI;strap.position.set(0,-.085,.05);g.add(strap);return g}
function hat(T){const g=new T.Group(),m=M(T,'#2b2e33',.8);const cr=new T.Mesh(new T.CylinderGeometry(.1,.115,.1,18),m);cr.position.y=.1;g.add(cr);const br=new T.Mesh(new T.CylinderGeometry(.24,.24,.012,24),m);br.position.y=.04;g.add(br);return g}
/* root: cloned skinned model, g: the person group. returns {update(o)} */
/* stylised face built from primitives: brows, eyes, nose, beard, hair; front is +z of the head bone */
function faceGroup(T,skin,beard,hair){const g=new T.Group(),mat=(c,r)=>new T.MeshStandardMaterial({color:c,roughness:r||.8}),brows=[],irises=[];
 const eye=(sx)=>{const e=new T.Group(),w=new T.Mesh(new T.SphereGeometry(.0115,12,8),mat('#efe9dc',.4));w.scale.set(1.45,.6,.5);const i=new T.Mesh(new T.SphereGeometry(.0068,10,8),mat('#1d120b',.25));i.scale.set(1,.9,.8);i.position.z=.0035;irises.push(i);e.add(w,i);e.position.set(sx*.036,.012,.092);return e};
 g.add(eye(-1),eye(1));
 for(const sx of[-1,1]){const b=new T.Mesh(new T.BoxGeometry(.042,.0095,.01),mat('#1b1410'));b.position.set(sx*.037,.033,.097);b.rotation.z=sx*-.07;brows.push(b);g.add(b)}
 const nose=new T.Mesh(new T.SphereGeometry(.012,10,8),mat(skin,.7));nose.scale.set(.85,1.25,1.1);nose.position.set(0,-.012,.106);g.add(nose);
 const mo=new T.Mesh(new T.BoxGeometry(.032,.0055,.007),mat('#6b2f2a',.7));mo.position.set(0,-.052,.098);g.add(mo);g.userData={brows,irises,mo};
 if(beard){const bd=new T.Mesh(new T.SphereGeometry(.045,14,10),new T.MeshStandardMaterial({color:'#2a1c14',roughness:1,transparent:true,opacity:.55}));bd.scale.set(1.25,.85,.85);bd.position.set(0,-.07,.062);g.add(bd)}
 if(hair){const h=new T.Mesh(new T.SphereGeometry(.102,18,10,Math.PI*.5,Math.PI,0,Math.PI*.5),mat(hair,.9));h.position.set(0,.002,-.006);g.add(h)}
 g.scale.setScalar(1.22);return g}
/* the player's real photo wrapped on the front of the head (used when the data provider supplies a usable picture) */
function photoCap(T,img){window.__shPhoto=(window.__shPhoto||0)+1;const t=new T.CanvasTexture(img);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 const w=img.width||256,h=img.height||256,side=Math.min(w,h);t.repeat.set(side/w*.86,side/h*.9);t.offset.set((1-t.repeat.x)/2,Math.max(0,(1-t.repeat.y)*.4));
 const m=new T.Mesh(new T.SphereGeometry(.125,28,18,Math.PI/2-.55,1.1,Math.PI*.3,Math.PI*.4),new T.MeshStandardMaterial({map:t,roughness:.85,metalness:0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));return m}
function gAlign(T,hb){const c=hb.children.find(x=>/Middle1$/.test(x.name));const d=c?c.position.clone().normalize():new T.Vector3(0,1,0);return new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d)}
/* batting pad: rounded shell, seven padded cane ridges, domed top flap, knee roll and two straps (length 0.5 along y, scaled to the shin) */
/* batting / keeping pad: a curved shell that wraps the front and sides of the shin (open at the back), raised vertical cane bolsters following the curve,
   a rounded knee roll, a curved top flap over the thigh, and straps in the team colour wrapping round the calf with a buckle on the outside */
function padMesh(T,wk,sc,side,shirt){const P=window.ScoringHeroesPads;if(P&&P.create){try{const hx=c=>'#'+new T.Color(c).getHexString();return P.create({jerseyPrimary:hx(shirt||sc||'#1d74d8'),jerseyDark:hx(sc||'#0f2d6b'),keeping:!!wk,side:side==='r'?'RIGHT':'LEFT'})}catch(e){console.warn('pads',e)}}
 return padMesh0(T,wk,sc)}
function padMesh0(T,wk,sc){const g=new T.Group(),W=wk?'#ece7d6':'#f7f7f4',R=wk?'#e1d9c2':'#eef0f5',S=sc||'#27386b',cz=-.05,DS=T.DoubleSide;
 const arc=(rt,rb,h,a0,a1,c,ro,y,seg)=>{const m=new T.Mesh(new T.CylinderGeometry(rt,rb,h,seg||28,1,true,a0,a1-a0),new T.MeshStandardMaterial({color:c,roughness:ro,metalness:.03,side:DS}));m.position.set(0,y,cz);g.add(m);return m};
 const sh=arc(.092,.082,.40,-1.85,1.85,W,.62,0);sh.material.side=T.FrontSide;   /* main shell */
 const lin=arc(.0905,.0805,.40,-1.85,1.85,S,.85,0);lin.material.side=T.BackSide;  /* inner cushion lining in the team colour, seen at the edges */
 arc(.082,.074,.07,-1.25,1.25,W,.62,-.235).material.side=T.DoubleSide;         /* narrower instep flap: the ankle cut-out either side */
 for(let k=-2;k<=2;k++){const a=k*.42,r=.093,c=new T.Mesh(new T.CapsuleGeometry(.021,.31,6,12),M(T,R,.58));c.scale.set(1,1,.62);c.position.set(Math.sin(a)*r,-.03,cz+Math.cos(a)*r);c.rotation.y=a;g.add(c)}   /* five wide raised bolsters following the curve */
 const kr=new T.Mesh(new T.TorusGeometry(.094,.028,10,28,3.4),M(T,W,.58));kr.rotation.set(Math.PI/2,0,Math.PI/2-1.7);kr.position.set(0,.165,cz);kr.scale.set(1,1,.9);g.add(kr);   /* knee roll */
 arc(.098,.094,.08,-1.6,1.6,W,.62,.235);                                     /* top flap */
 const tf=new T.Mesh(new T.TorusGeometry(.096,.012,6,24,3.2),M(T,S,.6));tf.rotation.set(Math.PI/2,0,Math.PI/2-1.6);tf.position.set(0,.275,cz);g.add(tf);   /* trim on the flap edge */
 for(const y of[-.18,-.04,.09]){const st=new T.Mesh(new T.TorusGeometry(.086,.009,6,24,3.0),M(T,S,.7));st.rotation.set(Math.PI/2,0,-Math.PI/2-1.5);st.scale.set(1,1,2.2);st.position.set(0,y,cz);g.add(st);   /* strap round the back of the calf */
  const bk=new T.Mesh(new T.BoxGeometry(.012,.024,.02),M(T,'#d9dee7',.3));bk.position.set(.093,y,cz-.01);g.add(bk)}
 arc(.0835,.0815,.018,-1.85,1.85,S,.7,-.2);arc(.075,.073,.016,-1.25,1.25,S,.7,-.27);   /* binding along the bottom edges */
 return g}
/* batting glove: wrapped fingers, thumb, padded back and a long cuff. +y runs toward the fingertips, +z is the back of the hand (flipped for the left hand by the caller) */
/* keeping glove: one big rounded mitt (no separate finger tubes), wide padded back, dark rubber palm, webbing between thumb and index, short cuff */
function keeperMitt(T,side){const g=new T.Group(),inner=new T.Group(),W='#f2efe6',P='#2a2420',L=side==='l'?1:-1;inner.name='glv';g.add(inner);
 const sph=(r,c,sx,sy,sz,x,y,z,ro)=>{const m=new T.Mesh(new T.SphereGeometry(r,22,16),M(T,c,ro));m.scale.set(sx,sy,sz);m.position.set(x,y,z);inner.add(m);return m};
 sph(.07,W,1.12,1.0,.52,0,.05,.004,.75);                 /* padded back of the hand */
 sph(.068,W,1.08,.9,.5,0,.118,-.004,.75);                /* finger stall: fingers sit together in one rounded pocket */
 sph(.058,P,1.12,1.5,.18,0,.08,-.03,.55);                /* rubber palm and finger face */
 const th=sph(.032,W,.8,1.6,.75,L*.072,.06,-.012,.75);th.rotation.z=-L*.55;   /* thumb */
 const web=sph(.04,P,.9,1.1,.12,L*.05,.105,-.026,.6);web.rotation.z=-L*.35;     /* webbing */
 const cuff=new T.Mesh(new T.CylinderGeometry(.056,.05,.07,18),M(T,W,.8));cuff.position.set(0,-.03,0);cuff.scale.z=.72;inner.add(cuff);
 const band=new T.Mesh(new T.TorusGeometry(.054,.008,6,20),M(T,'#27386b',.6));band.rotation.x=Math.PI/2;band.position.set(0,-.062,0);band.scale.y=.72;inner.add(band);
 for(let i=0;i<3;i++){const r=new T.Mesh(new T.BoxGeometry(.1,.006,.01),M(T,'#d6d1c4',.8));r.position.set(0,.03+i*.03,.038);inner.add(r)}   /* stitched padding ridges on the back */
 g.userData.fl=1;return g}
function gloveMesh(T,wk,side,sc){if(wk)return keeperMitt(T,side);const g=new T.Group(),inner=new T.Group(),W='#f4f4f1',P='#e3e7ef',S=sc||'#27386b';inner.name='glv';inner.scale.set(1.38,1.18,1.45);g.add(inner);   /* chunkier gloves like the reference */
 const sph=(r,c,sx,sy,sz,x,y,z,ro)=>{const m=new T.Mesh(new T.SphereGeometry(r,20,14),M(T,c,ro));m.scale.set(sx,sy,sz);m.position.set(x,y,z);inner.add(m);return m};
 sph(.05,W,.92,.92,.42,0,.045,0,.8);                                          /* rounded palm and padded back, no box */
 const cuff=new T.Mesh(new T.CylinderGeometry(.046,.04,.1,18),M(T,W,.8));cuff.position.set(0,-.04,0);cuff.scale.z=.8;inner.add(cuff);
 const band=new T.Mesh(new T.TorusGeometry(.044,.008,8,20),M(T,S,.6));band.rotation.x=Math.PI/2;band.position.set(0,-.085,0);band.scale.y=.8;inner.add(band);
 const strap=new T.Mesh(new T.TorusGeometry(.043,.006,6,20),M(T,S,.6));strap.rotation.x=Math.PI/2;strap.position.set(0,-.005,0);strap.scale.y=.8;inner.add(strap);   /* wrist strap */
 for(let i=0;i<4;i++){const x=-.033+i*.022;   /* each finger curled round the handle, with two padded "sausage" rolls on the back */
  const f=new T.Mesh(new T.CapsuleGeometry(.0115,.04,6,10),M(T,W,.8));f.rotation.x=Math.PI/2;f.position.set(x,.088,-.02);inner.add(f);
  for(const [y,z] of[[.062,.028],[.082,.022]]){const r=new T.Mesh(new T.CapsuleGeometry(.0105,.012,6,10),M(T,P,.75));r.rotation.z=Math.PI/2;r.position.set(x,y,z);inner.add(r)}}
 const th=new T.Mesh(new T.CapsuleGeometry(.0125,.04,6,10),M(T,W,.8));th.position.set(side==='l'?.05:-.05,.05,-.015);th.rotation.z=side==='l'?-.7:.7;inner.add(th);
 const kn=new T.Mesh(new T.CapsuleGeometry(.009,.06,4,10),M(T,S,.6));kn.rotation.z=Math.PI/2;kn.position.set(0,.04,.03);inner.add(kn);   /* team-colour knuckle bar */
 g.userData.fl=1;return g}
export function dress(T,gl,root,g,o){const kit=o.kit||'field',uniform=o.uniform;
 const paletteFor=uniform=>palette(T,uniform?{...o,shirt:uniform.shirt,pants:uniform.pants||o.pants}:o);
 const clothM=new Map(),printed=[],painted=[];
 let gearKey='';
 const jerseyColors=uniform=>{
  const shirt=new T.Color(uniform?.shirt||o.shirt||'#2563eb'),pants=uniform?.pants?new T.Color(uniform.pants):shirt.clone().lerp(new T.Color('#141a26'),.86);
  return {shirt,pants,trim:uniform?.accent?new T.Color(uniform.accent):pants};
 };
 function setUniform(next){
  if(!next)return;
  const colors=jerseyColors(next);for(const [m,part] of clothM)m.color.copy(colors[part]);
  for(const setCrest of printed)setCrest(next.crest);
  if(next.gear)syncGear(next);
  if(painted.length){const pal=paletteFor(next);for(const [m,source,bones] of painted)m.geometry=paint(T,source,bones,pal)}
 }

 const shirtMat=matCache.get('s')||(matCache.set('s',new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.62,metalness:.04})),matCache.get('s'));
 let names=null;root.traverse(m=>{if(m.isSkinnedMesh&&!names)names=m.skeleton.bones.map(b=>b.name)});
 const src=gl.scene;const srcMesh={};src.traverse(m=>{if(m.isSkinnedMesh)srcMesh[m.name]=m});
 let real=false;root.traverse(m=>{if(m.isMesh&&m.material&&m.material.name==='Skin')real=true});
 if(real){   /* realistic CC0 body (Ara 3D Gen / MakeHuman): keep its skin, face, eyes and hair; colour its shirt and trousers as the team kit */
  const {shirt:sc,pants,trim}=jerseyColors(uniform),ump=kit==='ump',helm=kit==='bat'&&!o.nohelm;const mc=new Map();
  root.updateMatrixWorld(true);
  /* Keep the existing skinned fabric silhouette. Give it only a few millimetres of ease,
     tapered near its openings, in bind space so the cloth follows the actual moving limb. */
  const weave=matCache.get('weave')||(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,64,64);
    for(let y=0;y<64;y+=4)for(let i=(y%8?2:0);i<64;i+=4){x.fillStyle='rgba(0,0,0,.10)';x.fillRect(i,y,2,2);x.fillStyle='rgba(0,0,0,.04)';x.fillRect(i+1,y+2,2,1)}
    const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(24,24);t.colorSpace=T.SRGBColorSpace;matCache.set('weave',t);return t})();
  const tint=(m,c,mesh,piece)=>{
   const scale=new T.Vector3().setFromMatrixScale(mesh.matrixWorld).x||1;
   const {edge,body}=clothFit(piece),g=mesh.geometry;
   const {bottom,top}=fitBounds(g),span=top-bottom||1;
   const k=[m.uuid,piece,c.getHex(),bottom,span,scale.toFixed(6)].join('|');
   if(!mc.has(k)){const n=m.clone();n.map=weave;n.color=c.clone();n.roughness=.90;n.metalness=0;
    const fit='\nfloat shFitY = (position.y - ('+bottom.toFixed(6)+')) / '+span.toFixed(6)+';'
      +'\nfloat shFitEnvelope = smoothstep(0.0,0.17,shFitY) * (1.0-smoothstep(0.79,1.0,shFitY));'
      +'\ntransformed += normalize(normal) * mix('+(edge/scale).toFixed(6)+','+(body/scale).toFixed(6)+',shFitEnvelope);';
    n.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>'+fit)};
    n.customProgramCacheKey=()=>'sh-close-fit|'+fit;
    mc.set(k,n)}return mc.get(k)};
  root.traverse(m=>{if(!m.isMesh||!m.material)return;m.frustumCulled=false;m.castShadow=true;const n=m.material.name||'';
   if(n==='Football shirt'){
    m.material=tint(m.material,ump?new T.Color('#f4f4f2'):sc,m,'shirt');
    if(!ump){clothM.set(m.material,'shirt');if(uniform?.logo&&!m.material.userData.shJerseyLogo){const setCrest=printJerseyLogo(T,m.material,m.geometry,uniform);if(setCrest){printed.push(setCrest);m.material.userData.shJerseyLogo=true}}}
   }
   else if(n==='Football shirt collar and cuffs'||n==='Trousers'){
    m.material=tint(m.material,ump?new T.Color(n==='Trousers'?'#2a2f3a':'#1f2937'):(n==='Trousers'?pants:trim),m,n==='Trousers'?'trousers':'collar');
    if(!ump)clothM.set(m.material,n==='Trousers'?'pants':'trim');
   }
   else if(/^Jersey number/.test(n))m.visible=false;   /* our own name and number go on the back */
   else if(n==='Hair'&&(helm||kit==='ump'))m.visible=false;   /* under the helmet / umpire hat */
  })}
 else {const pal=paletteFor(uniform);root.traverse(m=>{if(m.isSkinnedMesh){m.frustumCulled=false;const s=srcMesh[m.name]||m,bones=m.skeleton.bones.map(b=>b.name);painted.push([m,s,bones]);m.geometry=paint(T,s,bones,pal);m.material=shirtMat}})};
 const B=n=>root.getObjectByName('mixamorig'+n)||root.getObjectByName(n),bn={hd:B('Head'),lk:B('LeftLeg'),lu:B('LeftUpLeg'),ru:B('RightUpLeg'),rk:B('RightLeg'),la:B('LeftFoot'),ra:B('RightFoot'),lh:B('LeftHand'),rh:B('RightHand'),sp:B('Spine2'),la2:B('LeftArm'),ra2:B('RightArm'),lf:B('LeftForeArm'),rf:B('RightForeArm')};
 const K=new T.Group();g.add(K);const parts={};
 const add=(k,obj)=>{K.add(obj);parts[k]=obj;return obj};
 const hcol=new T.Color(o.shirt||'#2563eb').multiplyScalar(.75);
 function syncGear(next){
  const kitGear=new T.Color(next.gear),dark='#'+kitGear.clone().multiplyScalar(.75).getHexString();
  const secondary=next.accent||dark,k=[next.shirt,dark,secondary].join('|');
  if(gearKey===k)return;
  gearKey=k;
  const cfg={jerseyPrimary:next.shirt,jerseyDark:dark,jerseySecondary:secondary,jerseyAccent:secondary};
  HG.helm?.userData.setKit?.(cfg);
  (HG.cap||parts.head)?.userData.setKitColor?.(dark);
  for(const [s,side] of [['l','LEFT'],['r','RIGHT']]){
   if(parts['pad'+s])window.ScoringHeroesPads?.syncToJersey(parts['pad'+s],{...cfg,keeping:kit==='wk',side});
  }
 }
 const HG={};   /* batter head gear: helmet against pace; cap or bare head against spin (switched live by setHead) */
 if(kit==='bat'){if(!o.nohelm){const hg=new T.Group();HG.helm=helmet(T,hcol,o.shirt);HG.cap=cap(T,hcol);HG.cap.scale.setScalar(.98);HG.cap.position.y=-.031;HG.cap.visible=false;hg.add(HG.helm,HG.cap);add('head',hg)}}
 else if((kit==='bowl'||kit==='field'||kit==='wk')&&o.head!=='none'){const c=cap(T,hcol);c.position.y=-.016;add('head',c)}   /* bowlers and fielders never wear a helmet; some play bare-headed */
 else if(kit==='ump')add('head',hat(T));
 if(!real){const pal=paletteFor(uniform),sk=pal.skin.getStyle?'#'+pal.skin.getHexString():'#c68a5a';const bd=(o.name||'').length%3!==1;add('face',o.photo?photoCap(T,o.photo):faceGroup(T,sk,bd,(kit==='bat'||kit==='ump')?null:'#1a1410'))}
 if(kit==='bat'&&o.nohelm&&!real)add('head',hairShell(T,'#1d1612'));
 if(kit==='bat'||kit==='wk'){for(const s of['l','r'])add('pad'+s,padMesh(T,kit==='wk','#'+hcol.getHexString(),s,o.shirt))}
 if(kit==='bat'||kit==='wk')for(const s of['l','r'])add('gl'+s,gloveMesh(T,kit==='wk',s,'#'+hcol.getHexString()))
 if(uniform?.gear)syncGear(uniform);
 if(kit==='bat'||kit==='wk')for(const hb of[bn.lh,bn.rh])if(hb)for(const c of hb.children)if(c.isBone)c.scale.setScalar(.22);   /* bare fingers tucked inside the batting gloves */
 const GOLD=M(T,'#d4af37',.35),showKit=kit==='bat'||kit==='bowl'||kit==='field'||kit==='wk'||kit==='soccer';
 if(showKit&&!real){const col=new T.Mesh(new T.TorusGeometry(.082,.012,8,24),GOLD);col.rotation.x=Math.PI/2;col.scale.z=.35;add('collar',col);for(const s of['l','r']){const b=new T.Mesh(new T.TorusGeometry(.046,.007,6,16),GOLD);add('band'+s,b)}if(kit==='bat'||kit==='wk')for(const s of['l','r']){const w=new T.Mesh(new T.CylinderGeometry(.036,.034,.05,14,1,true),new T.MeshStandardMaterial({color:o.accent||'#d7263d',roughness:.9,side:T.DoubleSide}));w.rotation.x=Math.PI/2;const wg=new T.Group();wg.add(w);add('wr'+s,wg)}   /* red wristbands like the reference */
  const lg=new T.Mesh(new T.PlaneGeometry(uniform?.logo ? .15 : .10,uniform?.logo ? .15*183/512 : .05),new T.MeshBasicMaterial({map:uniform?.logo?jerseyLogoTexture(T,uniform.logo):logoTex(T,'#e8cf7a'),transparent:true,depthWrite:false}));add('logo',lg)}
 let plane=null;if(o.name&&kit!=='ump'){const t=nameTex(T,o.name,'#ffffff');plane=new T.Mesh(new T.PlaneGeometry(.4,.15),new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));plane.rotation.y=Math.PI;K.add(plane)}
 const v=new T.Vector3(),w=new T.Vector3(),q=new T.Quaternion(),gq=new T.Quaternion(),up=new T.Vector3(0,1,0),fw=new T.Vector3(0,0,1);
 const loc=(b,out)=>{b.getWorldPosition(out);return g.worldToLocal(out)};
 const HO=real?new T.Vector3(0,.075,.005):new T.Vector3(0,.115,.015);   /* helmet/cap seat on the head bone */
 if(real)root.traverse(m=>{if(!m.isMesh||!m.material)return;const n=m.material.name;   /* skin: soft sheen like real skin under lights (not plastic, not clay); eyes: wet, glossy */
   if(n==='Skin'||n==='Skin details'){const o=m.material,p=new T.MeshPhysicalMaterial({name:n,map:o.map,color:o.color.clone(),transparent:o.transparent,alphaTest:o.alphaTest,side:o.side,roughness:.6,metalness:0,sheen:.45,sheenRoughness:.55,sheenColor:new T.Color('#c87a5e'),envMapIntensity:.35});m.material=p}
   else if(n==='Eyes'){m.material=m.material.clone();m.material.roughness=.06;m.material.metalness=0}});
 // Keep the existing skinned hair and adapt its visible length; no new face or paid rig.
 const hairM=[];root.traverse(m=>{if(m.isMesh&&m.material?.name==='Hair')hairM.push(m)});
 const hairFits=hairM.map(mesh=>{
  const pos=mesh.geometry.attributes.position,idx=mesh.geometry.index;
  let min=Infinity,max=-Infinity;
  for(let i=0;i<(idx?.count||pos.count);i++){const y=pos.getY(idx?idx.getX(i):i);min=Math.min(min,y);max=Math.max(max,y)}
  const bounds={min,max},threshold={value:-1e3},m=mesh.material.clone();mesh.material=m;mesh.userData.ownMat=1;
  m.onBeforeCompile=shader=>{
   shader.uniforms.shGroomCut=threshold;
   shader.vertexShader='varying float shGroomY;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nshGroomY=position.y+0.012*smoothstep(0.0,0.08,abs(position.x));');
   shader.fragmentShader='uniform float shGroomCut; varying float shGroomY;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(shGroomY<shGroomCut)discard;');
  };
  m.customProgramCacheKey=()=> 'sh-native-groom';
  return {bounds,threshold};
 });
 let headCovered=!!parts.head, activeGroom='',activeBand='';
 const bandMat=new T.MeshStandardMaterial({color:'#182b49',roughness:.93});
 const bindMat=new T.MeshStandardMaterial({color:'#28211c',roughness:.91});
 let hairAdd=null;
 if(real&&bn.hd&&hairM.length){
  const gBand=new T.Mesh(new T.SphereGeometry(.100,36,5,0,Math.PI*2,1.35,.19),bandMat);gBand.scale.set(.88,.97,1.0);gBand.position.set(0,.059,.010);
  const bun=new T.Mesh(new T.SphereGeometry(.044,24,16),bindMat);bun.scale.set(.86,1,.85);bun.position.set(0,.084,-.081);
  const tie=new T.Mesh(new T.TorusGeometry(.024,.0048,7,24),bandMat);tie.rotateX(Math.PI/2);tie.position.set(0,.057,-.107);
  hairAdd={group:new T.Group(),band:gBand,bun,tie};hairAdd.group.add(gBand,bun,tie);K.add(hairAdd.group);
 }
 function setGroom(style,color){
  style=/^(short|band|bun|tied|braid)$/.test(style||'')?style:'neutral';color=/^#[0-9a-f]{6}$/i.test(color||'')?color:'#182b49';
  if(style!==activeGroom||color!==activeBand){
   activeGroom=style;activeBand=color;g.userData.shGroom=style;
   for(const f of hairFits)f.threshold.value=groomGeometry(style,f.bounds).cut??-1e3;
   if(hairAdd){bandMat.color.set(color);for(const name of ['band','bun','tie'])hairAdd[name].visible=name===groomGeometry(style,{min:0,max:1}).accessory}
  }
  if(hairAdd)hairAdd.group.visible=!headCovered;
 }
 setGroom(o.groom?.hairStyle,o.groom?.bandColor);
 /* each player gets his own face: head proportions and resting face shapes from a per-player seed (same player, same face every time) */
 const HS=[1,1,1],BASE={},HB=kit==='bat'?.92:.86;
 const faceFrom=seed=>{if(!real)return;let sd=0;for(const c of String(seed))sd=(sd*31+c.charCodeAt(0))>>>0;const rr=i=>((Math.sin(sd*0.0001+i*12.9898)*43758.5453)%1+1)%1;
   HS[0]=1+(rr(1)-.5)*.14;HS[1]=1+(rr(2)-.5)*.1;HS[2]=1+(rr(3)-.5)*.1;if(bn.hd)bn.hd.scale.set(HS[0],HS[1],HS[2]);
   for(const k in BASE)delete BASE[k];Object.assign(BASE,{jawForward:rr(4)*.5,cheekPuff:rr(5)*.35,mouthDimpleLeft:rr(6)*.5,mouthDimpleRight:rr(6)*.5,noseSneerLeft:rr(7)*.3,noseSneerRight:rr(7)*.3,eyeSquintLeft:rr(8)*.3,eyeSquintRight:rr(8)*.3,browInnerUp:rr(9)*.3,browDownLeft:rr(12)*.25,browDownRight:rr(12)*.25,mouthRollLower:rr(10)*.3,mouthFrownLeft:rr(13)*.2,mouthFrownRight:rr(13)*.2,jawLeft:(rr(11)-.5)*.14});
   if(parts.head)parts.head.scale.setScalar(parts.head.userData.fit||HB*Math.max(HS[0],HS[2]))};
 faceFrom(o.seed||o.name||Math.random());   /* each player gets his own face (head proportions + resting face shapes) from his name; re-seeded when the player at that place changes */
 /* head gear fitted to this head: width and depth of the skin that moves with the head bone, measured on the model, so a bigger head gets a bigger helmet/cap */
 /* pads fitted to this player's legs: average distance of the shin skin from the shin line (knee to ankle), measured on the model */
 /* pad size from his own leg: every body mesh on the shin (skin AND trousers), outermost points between knee and ankle; the pad must sit over the trousers, never inside them */
 const legFit=(kb,ab)=>{try{if(!kb||!ab)return 1;const K=kb.getWorldPosition(new T.Vector3()),A=ab.getWorldPosition(new T.Vector3()),ax=A.clone().sub(K),L2=ax.lengthSq(),v=new T.Vector3(),d=[];
   root.traverse(sk=>{if(!sk.isSkinnedMesh||!sk.skeleton)return;const bi=sk.skeleton.bones.indexOf(kb);if(bi<0)return;sk.updateMatrixWorld(true);const P=sk.geometry.attributes.position,SI=sk.geometry.attributes.skinIndex,SW=sk.geometry.attributes.skinWeight;if(!P||!SI||!SW)return;
     for(let i=0;i<P.count;i++){let w=0;for(let c=0;c<4;c++)if(SI.getComponent(i,c)===bi)w+=SW.getComponent(i,c);if(w<.5)continue;sk.getVertexPosition(i,v);v.applyMatrix4(sk.matrixWorld);const t=v.clone().sub(K).dot(ax)/L2;if(t<.2||t>.8)continue;d.push(v.sub(K.clone().addScaledVector(ax,t)).length())}});
   if(d.length<30)return 1;d.sort((a,b)=>a-b);const s=kb.getWorldScale(new T.Vector3()).x||1,r=d[Math.floor(d.length*.5)]/s;   /* typical leg-surface distance (skin and trousers) */
   const wf=Math.max(1,Math.min(1.3,r*1.15/.088));legFit.back=d[Math.floor(d.length*.9)]/s/wf;return wf}catch(e){return 1}};   /* legFit.back: outer leg radius in the pad's own units, for the straps */
 const headFit=()=>{try{let sk=null;root.traverse(m=>{if(!sk&&m.isSkinnedMesh&&m.material&&m.material.name==='Skin')sk=m});if(!sk||!bn.hd)return null;const hi=sk.skeleton.bones.indexOf(bn.hd);if(hi<0)return null;
   sk.updateMatrixWorld(true);const P=sk.geometry.attributes.position,SI=sk.geometry.attributes.skinIndex,SW=sk.geometry.attributes.skinWeight,v=new T.Vector3();let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,n=0;
   for(let i=0;i<P.count;i++){let w=0;for(let j=0;j<4;j++)if(SI.getComponent(i,j)===hi)w+=SW.getComponent(i,j);if(w<.6)continue;v.fromBufferAttribute(P,i).applyMatrix4(sk.matrixWorld);x0=Math.min(x0,v.x);x1=Math.max(x1,v.x);z0=Math.min(z0,v.z);z1=Math.max(z1,v.z);n++}
   if(n<50)return null;const s=bn.hd.getWorldScale(new T.Vector3()).x||1,hw=(x1-x0)/2*HS[0],hd=(z1-z0)/2*HS[2];
   return Math.max(1.1*hw/(.1346*s),1.08*hd/(.1626*s))}catch(e){return null}};
 if(real&&parts.head){const k=headFit();parts.head.scale.setScalar(k&&k>.5&&k<1.6?k:HB*Math.max(HS[0],HS[2]));parts.head.userData.fit=k;hairM.forEach(m=>m.visible=false)}   /* the real head is smaller than the Xbot head; hair sits under the helmet, cap or hat */
 const morphs=[];if(real)root.traverse(m=>{if(m.isMesh&&m.morphTargetDictionary&&m.material&&/^(Skin|Eyebrows|Eyelashes|Skin details)$/.test(m.material.name))morphs.push(m)});
 const EX={focus:{browDownLeft:.35,browDownRight:.35,eyeSquintLeft:.25,eyeSquintRight:.25,mouthPress:.4},smile:{mouthSmile:.85,eyeSquintLeft:.3,eyeSquintRight:.3,browInnerUp:.2},agg:{browDownLeft:.9,browDownRight:.9,jawOpen:.12,mouthStretch:.6,noseSneerLeft:.5,noseSneerRight:.5},shock:{eyeWideLeft:.9,eyeWideRight:.9,browInnerUp:.9,browOuterUpLeft:.7,browOuterUpRight:.7,jawOpen:.18,mouthFrown:.6},cheer:{jawOpen:.16,mouthSmile:.75,mouthStretch:.3,browInnerUp:.5,browOuterUpLeft:.4,browOuterUpRight:.4,eyeWideLeft:.35,eyeWideRight:.35}};   /* cheer: open-mouthed shout for a wicket */
 const face=(st)=>{if(!morphs.length)return;const ex=EX[st.expr||'focus']||EX.focus,t=st.t||0,bl=(Math.sin(t*1.7)>0.985)?1:0;   /* real face: expression blend shapes plus a blink */
  for(const m of morphs){const d=m.morphTargetDictionary,w=m.morphTargetInfluences;for(const k in d){let v=ex[k]||BASE[k]||0;if(k==='eyeBlinkLeft'||k==='eyeBlinkRight')v=Math.max(v,bl);w[d[k]]+=(v-w[d[k]])*.25}}};
 const toneTo=(names,hex,ref)=>{if(!hex){root.traverse(m=>{if(m.isMesh&&m.userData.ownMat&&m.material&&names.includes(m.material.name))m.material.color.setRGB(1,1,1)});return}   /* no photo for this player: back to the stock tone */
  const want=new T.Color(hex),base=new T.Color(ref),cl=v=>Math.min(1.8,Math.max(.2,v));   /* tint skin/hair toward the colour read from the player's photo; ref = how the stock texture reads in a photo */
  root.traverse(m=>{if(!m.isMesh||!m.material||!names.includes(m.material.name))return;if(!m.userData.ownMat){m.material=m.material.clone();m.userData.ownMat=1}
   m.material.color.setRGB(cl(want.r/base.r),cl(want.g/base.g),cl(want.b/base.b))})};
 return{setUniform,setGroom,setFace:faceFrom,setLook(skin,hair){toneTo(['Skin','Skin details'],skin,'#b07a5c');toneTo(['Hair','Eyebrows'],hair,'#2a211b')},
  setHead(mode){if(!HG.helm)return;const on=mode!=='none';parts.head.visible=on;headCovered=on;HG.helm.visible=mode==='helmet';HG.cap.visible=mode==='cap';hairM.forEach(m=>m.visible=!on);setGroom(activeGroom,activeBand)},
  update(st={}){g.updateMatrixWorld(true);g.getWorldQuaternion(gq);gq.invert();face(st);
  if(parts.face&&parts.face.userData.mo){const{brows,irises,mo}=parts.face.userData,ex=st.expr||'focus',t=st.t||0;   /* face reacts to the ball: focus, smile (four), aggressive (six), shock (out) */
   if(brows[0]&&brows[1]){const tilt=ex==='agg'?.26:ex==='shock'?.16:.07;brows[0].rotation.z=tilt;brows[1].rotation.z=-tilt;const by=ex==='shock'?.039:ex==='agg'?.029:.033;brows[0].position.y=brows[1].position.y=by}
   mo.scale.set(ex==='smile'?1.35:ex==='shock'?.75:1,ex==='shock'?2.2:ex==='agg'?1.4:1,1);
   const gx=T.MathUtils.clamp((st.lookX||0)*.005,-.004,.004)+Math.sin(t*2.1)*.0008;irises.forEach(ir=>{ir.position.x=gx})}
  if(hairAdd&&bn.hd&&hairAdd.group.visible){loc(bn.hd,v);bn.hd.getWorldQuaternion(q);hairAdd.group.position.copy(v);hairAdd.group.quaternion.copy(q).premultiply(gq)}
  if(parts.head&&bn.hd){loc(bn.hd,v);bn.hd.getWorldQuaternion(q);q.premultiply(gq);parts.head.position.copy(v).add(HO.clone().applyQuaternion(q));parts.head.quaternion.copy(q)}
  if(parts.face&&bn.hd){loc(bn.hd,v);bn.hd.getWorldQuaternion(q);q.premultiply(gq);parts.face.position.copy(v).add(new T.Vector3(0,.115,.015).applyQuaternion(q));parts.face.quaternion.copy(q)}
  for(const s of['l','r']){const p=parts['pad'+s];if(p){const a=loc(s==='l'?bn.lk:bn.rk,v).clone(),b=loc(s==='l'?bn.la:bn.ra,w).clone(),d=b.clone().sub(a),len=d.length();const wf=p.userData.wfit||(p.userData.wfit=legFit(s==='l'?bn.lk:bn.rk,s==='l'?bn.la:bn.ra),legFit.back&&p.userData.fitStraps&&p.userData.fitStraps(legFit.back),legFit.back=0,p.userData.wfit);p.scale.set((kit==='wk'?.82:1)*wf,len*(kit==='wk'?.92:1.02)/.5,(kit==='wk'?.9:1)*wf);   /* width and depth fitted to his shin */   /* keeping pads are shorter and narrower than batting pads */p.position.copy(a).add(b).multiplyScalar(.5);const kb=s==='l'?bn.lk:bn.rk;kb.getWorldQuaternion(q);q.premultiply(gq);let fz=new T.Vector3(0,0,1).applyQuaternion(q);const hu=s==='l'?bn.lu:bn.ru;if(hu){const h=loc(hu,new T.Vector3()),kd=a.clone().sub(h.add(b).multiplyScalar(.5));if(kd.length()>.04)fz=kd.normalize()}   /* knee points forward: the pad sits on that side */
   p.position.add(fz.clone().multiplyScalar(.045));   /* pad face follows the front of the shin, so it never twists sideways (keeper squat) */
   const Y=d.normalize().negate(),Z=fz.sub(Y.clone().multiplyScalar(fz.dot(Y))).normalize(),X=new T.Vector3().crossVectors(Y,Z);p.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X,Y,Z))}
   const gv=parts['gl'+s];if(gv){const hb=s==='l'?bn.lh:bn.rh;loc(hb,v);gv.position.copy(v);hb.getWorldQuaternion(q);q.premultiply(gq);gv.quaternion.copy(q).multiply(gv.userData.al||(gv.userData.al=gAlign(T,hb)))}}
  if(parts.collar&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);parts.collar.position.copy(v).add(new T.Vector3(0,.17,.01).applyQuaternion(q));parts.collar.quaternion.copy(q).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2))}
  if(parts.logo&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);parts.logo.position.copy(v).add(new T.Vector3(.07,.045,.14).applyQuaternion(q));parts.logo.quaternion.copy(q)}
  for(const s of['l','r']){const wr=parts['wr'+s];if(wr){const a=loc(s==='l'?bn.lf:bn.rf,v).clone(),b=loc(s==='l'?bn.lh:bn.rh,w).clone(),d=b.clone().sub(a);wr.position.copy(a).addScaledVector(d,.82);q.setFromUnitVectors(new T.Vector3(0,0,1),d.normalize());wr.quaternion.copy(q)}}
  for(const s of['l','r']){const bd=parts['band'+s];if(bd){const a=loc(s==='l'?bn.la2:bn.ra2,v).clone(),b=loc(s==='l'?bn.lf:bn.rf,w).clone(),d=b.clone().sub(a);bd.position.copy(a).addScaledVector(d,.8);q.setFromUnitVectors(new T.Vector3(0,0,1),d.normalize());bd.quaternion.copy(q)}}
  if(plane&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);const off=new T.Vector3(0,-.01,-.135).applyQuaternion(q);plane.position.copy(v).add(off);plane.quaternion.copy(q).multiply(new T.Quaternion().setFromAxisAngle(up,Math.PI))}}}}
