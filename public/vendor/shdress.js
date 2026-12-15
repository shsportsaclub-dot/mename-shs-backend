/* Scoring Heroes: original kit for the animated human model. Everything here is generated in code (colours painted per body part from the skin weights, helmet, pads, gloves, caps, hats, name on the back). No bought or copied assets. */
import * as THREE_NS from 'three';
import { fixtureKitById, addFixtureShirtPattern,studioKitById,addStudioShirtDetail,addStudioCollarDetail,currentStudioDetail,addStudioTrouserDetail } from './shfixturekits.js?v=5';
import { setClothResponse, fitRocketboxSleeves, closeRocketboxSleeveGap } from './shnative-look.js';
import {equipmentFit,shinMount} from './sh-pro3d.js?v=2';
import {applyMatchClothFit,matchClothRelief,matchTrouserHex,keeperClothAllowance} from './shmatch-fit.js?v=5';
import { BAT_GRIP_CHANNEL } from './sh-bat-grip.js?v=1';
/* the owner's own pro helmet module (sh-helmet.js, used exactly as he made it): it reads THREE from window and registers window.ScoringHeroesHelmet */
try{if(!window.THREE)window.THREE=THREE_NS;if(!window.ScoringHeroesHelmet)await import(new URL('./sh-helmet.js?fit=4',import.meta.url).href)}catch(e){console.warn('SH helmet module',e)}
try{window.SH_VENDOR_BASE=window.SH_VENDOR_BASE||new URL('./',import.meta.url).href;if(!window.ScoringHeroesPads)await import(new URL('./sh-pads.js',import.meta.url).href)}catch(e){console.warn('SH pads module',e)}   /* the owner's pads module (same API as his helmet) */
const geoCache=new Map(),matCache=new Map(),texCache=new Map();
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
function nameTex(T,name,col){const k=name+'|'+col;let t=texCache.get(k);if(t)return t;const c=document.createElement('canvas');c.width=256;c.height=96;const x=c.getContext('2d');x.clearRect(0,0,256,96);x.fillStyle=col;x.font='900 44px Arial Black,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';let s=String(name).toUpperCase();while(x.measureText(s).width>240&&s.length>3)s=s.slice(0,-1);x.fillText(s,128,48);t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;texCache.set(k,t);return t}
/* real cloth on the Rocketbox kit: its cloth map is almost white, so after the team colour the folds vanish and the shirt reads as painted plastic.
   From that same map (no new files) we make, once per body: a grey shading map with the folds and seams brought out, and a normal map from the
   fold relief, so creases, the collar seam and the sleeve folds catch the floodlights like real polyester. Phones get it too (their maps are 256 px). */
const clothGen=new WeakMap();
function clothMaps(T,tex){const img=tex&&tex.image;if(!img||!img.width||typeof document==='undefined')return null;let r=clothGen.get(img);if(r!==undefined)return r;r=null;
 try{const w=img.width,h=img.height,n=w*h,c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
  const d=x.getImageData(0,0,w,h),p=d.data,Lm=new Float32Array(n),A=new Uint8Array(n);for(let i=0;i<n;i++){Lm[i]=(p[i*4]*.3+p[i*4+1]*.59+p[i*4+2]*.11)/255;A[i]=p[i*4+3]>110?1:0}
  const box=(src,rad)=>{const t=new Float32Array(n),o=new Float32Array(n);   /* blur inside the cloth only (the cut-out edges stay out of the average) */
   for(const [a,b,horiz] of [[src,t,1],[t,o,0]]){for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){let s=0,k=0;for(let e=-rad;e<=rad;e++){const X=horiz?xx+e:xx,Y=horiz?y:y+e;if(X<0||Y<0||X>=w||Y>=h)continue;const j=Y*w+X;if(!A[j])continue;s+=a[j];k++}const i=y*w+xx;b[i]=k?s/k:a[i]}}
   return o};
  const sm=box(Lm,Math.max(1,Math.round(w/512))),sm2=box(Lm,Math.max(1,Math.round(3*w/512))),q=[];for(let i=0;i<n;i+=7)if(A[i])q.push(sm[i]);q.sort((a,b)=>a-b);
  const hi=q.length?q[Math.floor(q.length*.985)]:1;   /* the brightest cloth = full team colour; folds and seams darken from there */
  const col=x.createImageData(w,h),cp=col.data,nm=x.createImageData(w,h),np=nm.data,str=w/45,at=(xx,y)=>{xx=Math.min(w-1,Math.max(0,xx));y=Math.min(h-1,Math.max(0,y));const j=y*w+xx;return A[j]?sm2[j]:null};
  for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){const i=y*w+xx,g=Math.round(255*.92*Math.min(1,Math.max(.55,1-5*(hi-sm[i]))));
   cp[i*4]=cp[i*4+1]=cp[i*4+2]=g;cp[i*4+3]=p[i*4+3];
   const l=at(xx-1,y),rr=at(xx+1,y),up=at(xx,y-1),dn=at(xx,y+1),dx=(l==null||rr==null)?0:(rr-l)*str,dy=(up==null||dn==null)?0:(dn-up)*str,inv=1/Math.hypot(dx,dy,1);
   np[i*4]=Math.round((-dx*inv*.5+.5)*255);np[i*4+1]=Math.round((dy*inv*.5+.5)*255);np[i*4+2]=Math.round((inv*.5+.5)*255);np[i*4+3]=255}
  const mk=(data,srgb)=>{const cc=document.createElement('canvas');cc.width=w;cc.height=h;cc.getContext('2d').putImageData(data,0,0);const t=new T.CanvasTexture(cc);
   t.flipY=tex.flipY;t.wrapS=tex.wrapS;t.wrapT=tex.wrapT;t.channel=tex.channel||0;t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;t.anisotropy=4;return t};
  r={color:mk(col,true),normal:mk(nm,false)}}catch(e){console.warn('cloth maps',e);r=null}
 clothGen.set(img,r);return r}
const SH_PHONE=(()=>{try{return /; wv\)|ScoringHeroesApp/.test(navigator.userAgent)||(matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600)}catch(e){return false}})();
const M=(T,c,r)=>new T.MeshStandardMaterial({color:c,roughness:r==null?.6:r,metalness:.05});
function cap(T,col){const g=new T.Group(),m=M(T,col,.72),btn=M(T,new T.Color(col).multiplyScalar(.75),.75);const d=new T.Mesh(new T.SphereGeometry(.126,20,12,0,Math.PI*2,0,Math.PI*.55),m);g.add(d);const topBtn=new T.Mesh(new T.SphereGeometry(.014,10,8),btn);topBtn.position.set(0,.128,0);g.add(topBtn);const pk=new T.Mesh(new T.CylinderGeometry(.105,.105,.009,24,1,false,-Math.PI*.42,Math.PI*.84),m);pk.scale.z=1.05;pk.position.set(0,.03,.07);pk.rotation.x=.2;g.add(pk);g.userData.shSetShell=hex=>{m.color.set(hex);btn.color.set(hex).multiplyScalar(.75)};return g}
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
 const inner=H.create({jerseyPrimary:hx(shirt||col),jerseySecondary:'#c8102e',jerseyDark:hx(col)}),g=new T.Group();inner.position.y=-.118;g.add(inner);g.scale.setScalar(1.27);g.userData.shSetShell=hex=>inner.userData.setColors?.({upper:hex});return g}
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
 g.userData.shPadProfile=[-.278,.287];return g}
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
 const mark=new T.Object3D();mark.name='sh-pro-keeper-'+side;mark.position.set(0,.08,-.038);g.add(mark);
 g.userData.fl=1;return g}
// Original separate panels, finger pads and the curved channel they form around the bat.
function battingGripGlove(T,side,accent){
 const g=new T.Group(),W=M(T,'#f4f4ef',.83),P=M(T,'#e7e8df',.87),S=M(T,accent||'#25355b',.68);
 const ellipsoid=(r,x,y,z,sx,sy,sz,mat)=>{
  const m=new T.Mesh(new T.SphereGeometry(r,12,8),mat);
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);g.add(m);return m;
 };
 const fingers=(x,points,r,mat)=>{
  const curve=new T.CatmullRomCurve3(points.map(([y,z])=>new T.Vector3(x,y,z)));
  const m=new T.Mesh(new T.TubeGeometry(curve,9,r,7,false),mat);g.add(m);
 };
 ellipsoid(.048,0,.037,.008,1.04,.85,.46,W);
 const cuff=new T.Mesh(new T.CylinderGeometry(.038,.035,.069,14),P);
 cuff.position.y=-.033;cuff.scale.z=.76;g.add(cuff);
 const strap=new T.Mesh(new T.TorusGeometry(.036,.005,6,16),S);
 strap.rotation.x=Math.PI/2;strap.position.y=-.051;strap.scale.y=.76;g.add(strap);
 for(let i=0;i<4;i++){
  const x=(i-1.5)*.020,dy=i===0||i===3?-.003:0;
  fingers(x,[[.055,.023],[.072+dy,.006],[.079+dy,-.023],[.068+dy,-.051],[.045,-.058],[.031,-.05]],.0097,W);
  ellipsoid(.011,x,.058+dy,.020,.88,1.03,.55,P);
 }
 fingers((side==='l'?1:-1)*.040,[[.015,.008],[.031,-.008],[.040,-.040],[.05,-.046]],.012,W);
 const pocket=new T.Object3D();pocket.name='sh-bat-grip-'+side;
 pocket.position.set(...BAT_GRIP_CHANNEL);g.add(pocket);
 return g;
}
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
/* Rocketbox kit as real cloth. Its shirt and trousers ARE the body surface (there is no skin under them), so they read as paint on the body.
   rbxCloth builds a separate garment layer from those same panels: subdivided once, smoothed so the muscle relief goes, lifted off the body
   (looser at the sleeves and the shins), with soft folds, held close to the body only where it meets the skin, the shoes or the other garment.
   The original panels stay underneath as the inside of the cloth. Everything is generated here from the model itself: no outside assets. */
const clothGeo=new Map(),collarGeo=new Map(),hairTex=new Map();
const rkey=(x,y,z)=>Math.round(x*100)+','+Math.round(y*100)+','+Math.round(z*100);
function mixSkin(a,b){const m=new Map();for(const [s,f] of [[a,.5],[b,.5]])for(let c=0;c<4;c++){const w=s[1][c]*f;if(w>0)m.set(s[0][c],(m.get(s[0][c])||0)+w)}
 const e=[...m.entries()].sort((x,y)=>y[1]-x[1]).slice(0,4);let t=0;for(const x of e)t+=x[1];const ii=[0,0,0,0],ww=[0,0,0,0];e.forEach((x,i)=>{ii[i]=x[0];ww[i]=x[1]/(t||1)});return [ii,ww]}
/* others: {skin:Set, shoe:Set, garment:Set} of rounded rest positions of the neighbouring panels */
function rbxCloth(T,mesh,kind,others,keeper=false,tailored=false){
 const g=mesh.geometry,ck=g.uuid+'|'+kind+'|'+(keeper?'keeper':'standard')+'|'+tailored;if(clothGeo.has(ck))return clothGeo.get(ck);let G=null;
 try{
  const P=g.attributes.position,UV=g.attributes.uv,SI=g.attributes.skinIndex,SW=g.attributes.skinWeight,I=g.index,bones=mesh.skeleton.bones.map(b=>b.name);
  if(!P||!SI||!SW||!I)throw 0;
  if(!g.boundingBox)g.computeBoundingBox();const bb=g.boundingBox,H=bb.max.z-bb.min.z;if(!(H>bb.max.x-bb.min.x&&H>bb.max.y-bb.min.y))throw 0;   /* z-up rest pose */
  const U=H/1.8;   /* model units per metre */
  const s0=g.drawRange.start,s1=Math.min(I.count,s0+(isFinite(g.drawRange.count)?g.drawRange.count:I.count));
  const map=new Map(),src=[],tri=[];for(let i=s0;i<s1;i++){const v=I.getX(i);let n=map.get(v);if(n===undefined){n=src.length;map.set(v,n);src.push(v)}tri.push(n)}
  const pos=[],uv=[],sk=[],seam=[];   /* seam: 0 free, 1 skin/shoe, 2 other garment, 3 open neck edge */
  const zTop=bb.min.z+H*.78;
  for(const v of src){const x=P.getX(v),y=P.getY(v),z=P.getZ(v),k=rkey(x,y,z);pos.push(x,y,z);uv.push(UV?UV.getX(v):0,UV?UV.getY(v):0);
   const ii=[],ww=[];for(let c=0;c<4;c++){ii.push(SI.getComponent(v,c));ww.push(SW.getComponent(v,c))}sk.push([ii,ww]);
   seam.push(others.skin.has(k)||others.shoe.has(k)?(z>zTop?3:1):others.garment.has(k)?2:0)}
  /* one level of midpoint subdivision: room for real folds and a rounder outline */
  const mid=new Map(),T2=[];
  const midOf=(a,b)=>{const k=a<b?a*1048576+b:b*1048576+a;let m=mid.get(k);if(m!==undefined)return m;m=pos.length/3;
   for(let c=0;c<3;c++)pos.push((pos[a*3+c]+pos[b*3+c])/2);uv.push((uv[a*2]+uv[b*2])/2,(uv[a*2+1]+uv[b*2+1])/2);sk.push(mixSkin(sk[a],sk[b]));
   seam.push(seam[a]&&seam[a]===seam[b]?seam[a]:0);mid.set(k,m);return m};
  for(let t=0;t<tri.length;t+=3){const a=tri[t],b=tri[t+1],c=tri[t+2],ab=midOf(a,b),bc=midOf(b,c),ca=midOf(c,a);T2.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca)}
  const nV=pos.length/3;
  /* weld by position (UV seams split vertices; the cloth must not split there) */
  const wid=new Int32Array(nV),wk=new Map();let W=0;for(let v=0;v<nV;v++){const k=rkey(pos[v*3],pos[v*3+1],pos[v*3+2]);let w=wk.get(k);if(w===undefined){w=W++;wk.set(k,w)}wid[v]=w}
  const wp=new Float64Array(W*3),wsk=new Array(W),wseam=new Int8Array(W);
  for(let v=0;v<nV;v++){const w=wid[v];for(let c=0;c<3;c++)wp[w*3+c]=pos[v*3+c];if(!wsk[w])wsk[w]=sk[v];if(seam[v])wseam[w]=seam[v]}
  const nb=Array.from({length:W},()=>new Set());for(let t=0;t<T2.length;t+=3)for(let e=0;e<3;e++){const a=wid[T2[t+e]],b=wid[T2[t+(e+1)%3]];if(a!==b){nb[a].add(b);nb[b].add(a)}}
  const nbA=nb.map(s=>[...s]);
  /* distance (in edges) from the panel's edge that meets skin, shoes or the other garment */
  const hop=new Int32Array(W).fill(99),q=[];for(let w=0;w<W;w++)if(wseam[w]){hop[w]=0;q.push(w)}
  for(let h=0;h<q.length;h++){const w=q[h];for(const n of nbA[w])if(hop[n]>hop[w]+1){hop[n]=hop[w]+1;wseam[n]=wseam[n]||0;q.push(n)}}
  const near=new Int8Array(W);{const qq=[];for(let w=0;w<W;w++)if(wseam[w]&&hop[w]===0){near[w]=wseam[w];qq.push(w)}for(let h=0;h<qq.length;h++){const w=qq[h];for(const n of nbA[w])if(!near[n]){near[n]=near[w];qq.push(n)}}}
  /* Taubin smoothing: removes the muscles modelled into the panels without shrinking them; the seams stay put */
  const tmp=new Float64Array(W*3);for(let it=0;it<12;it++){const f=it%2?-.53:.5;
   for(let w=0;w<W;w++){const n=nbA[w];if(!n.length||hop[w]===0){for(let c=0;c<3;c++)tmp[w*3+c]=wp[w*3+c];continue}
    let x=0,y=0,z=0;for(const j of n){x+=wp[j*3];y+=wp[j*3+1];z+=wp[j*3+2]}const k=n.length;
    tmp[w*3]=wp[w*3]+f*(x/k-wp[w*3]);tmp[w*3+1]=wp[w*3+1]+f*(y/k-wp[w*3+1]);tmp[w*3+2]=wp[w*3+2]+f*(z/k-wp[w*3+2])}wp.set(tmp)}
  const normals=()=>{const nn=new Float64Array(W*3);for(let t=0;t<T2.length;t+=3){const a=wid[T2[t]],b=wid[T2[t+1]],c=wid[T2[t+2]];
    const ux=wp[b*3]-wp[a*3],uy=wp[b*3+1]-wp[a*3+1],uz=wp[b*3+2]-wp[a*3+2],vx=wp[c*3]-wp[a*3],vy=wp[c*3+1]-wp[a*3+1],vz=wp[c*3+2]-wp[a*3+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;for(const w of [a,b,c]){nn[w*3]+=nx;nn[w*3+1]+=ny;nn[w*3+2]+=nz}}
   for(let w=0;w<W;w++){const l=Math.hypot(nn[w*3],nn[w*3+1],nn[w*3+2])||1;nn[w*3]/=l;nn[w*3+1]/=l;nn[w*3+2]/=l}return nn};
  const N0=normals();
  const bw=(w,re)=>{let s=0;for(let c=0;c<4;c++)if(re.test(bones[wsk[w][0][c]]||''))s+=wsk[w][1][c];return s};
  const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const S=kind==='shirt',allow=keeperClothAllowance(keeper,S);
  for(let w=0;w<W;w++){const x=wp[w*3]/U,y=wp[w*3+1]/U,z=wp[w*3+2]/U;   /* metres, model rest space */
   const arm=bw(w,/(Arm|Shoulder|Hand)$/),shin=bw(w,/(Left|Right)(Leg|Foot|ToeBase)$/),thigh=bw(w,/UpLeg$/);
   let amt,fold;
   if(S){amt=.009+.005*arm;
    fold=arm>.4?.0055*Math.sin(z*52+x*9)*Math.sin(z*23+y*31+1.3)   /* sleeves: soft rings that gather toward the cuff */
     :.0042*(Math.sin(z*34+x*7+y*5)*.6+Math.sin(x*21-z*17+.7)*.4)}   /* torso: loose horizontal drape */
   else{amt=.011+.011*thigh+.02*shin;const a=Math.atan2(y,x>0?x-.1:x+.1);
    fold=.0035*Math.sin(a*7+z*4)*ease(shin*1.5)+.006*Math.sin(z*70)*ease((.32-z)/.18)+.004*Math.sin(z*45+a*3)*ease(1-Math.abs(z-.5)/.08)}   /* straight drape lines down the shin, gathering above the shoe and at the knee */
   // Less cloth around the keeper's elbows and shins; retain pinned seam and waist overlap.
   amt*=S?1-(1-allow.ease)*arm:1-(1-allow.ease)*shin;
   fold*=allow.fold;
   // Reduce the added drape over the lower leg, never move the pinned seam or the shoe.
   if(tailored&&!S){const lower=shin*ease((.54-z)/.26);amt*=1-.66*lower;fold*=1-.68*lower;}
   if(S&&near[w]===2&&hop[w]<=2)amt+=allow.hem;   /* shirt hem hangs over the waistband */
   const floor=near[w]===1?(S?.35:.4):near[w]===2?(S?1:.2):near[w]===3?.1:1;
   const f=near[w]?floor+(1-floor)*ease(hop[w]/5):1,d=(amt+fold)*f*U;
   // At the shared keeper waistband both layers use the same outward rest
   // offset. The shirt overlaps a few millimetres rather than flaring away.
   const join=keeper&&near[w]===2?1-ease(hop[w]/4):0;
   const rad=Math.hypot(x,y)||1;
   tmp[w*3]=wp[w*3]+N0[w*3]*d*(1-join)+(x/rad)*.007*U*join;
   tmp[w*3+1]=wp[w*3+1]+N0[w*3+1]*d*(1-join)+(y/rad)*.007*U*join;
   tmp[w*3+2]=wp[w*3+2]+N0[w*3+2]*d*(1-join)-(S?.006:0)*U*join}

  wp.set(tmp);const N1=normals();
  const PA=new Float32Array(nV*3),NA=new Float32Array(nV*3),UA=new Float32Array(nV*2),IA=new Uint16Array(nV*4),WA=new Float32Array(nV*4);
  for(let v=0;v<nV;v++){const w=wid[v];for(let c=0;c<3;c++){PA[v*3+c]=wp[w*3+c];NA[v*3+c]=N1[w*3+c]}UA[v*2]=uv[v*2];UA[v*2+1]=uv[v*2+1];for(let c=0;c<4;c++){IA[v*4+c]=sk[v][0][c];WA[v*4+c]=sk[v][1][c]}}
  G=new T.BufferGeometry();G.setAttribute('position',new T.BufferAttribute(PA,3));G.setAttribute('normal',new T.BufferAttribute(NA,3));G.setAttribute('uv',new T.BufferAttribute(UA,2));
  G.setAttribute('skinIndex',new T.Uint16BufferAttribute(IA,4));G.setAttribute('skinWeight',new T.BufferAttribute(WA,4));G.setIndex(nV>65535?new T.Uint32BufferAttribute(T2,1):new T.Uint16BufferAttribute(T2,1));
  G.computeBoundingSphere();G.name='sh-cloth-'+kind;G.userData.shCloth=kind;G.userData.shKeeperCut=keeper;G.userData.shTailoredShin=tailored&&!S;
 }catch(e){G=null}
 clothGeo.set(ck,G);return G}
/* a real collar: a stand that rises from the neckline (lower at the front) and a fall that folds down over the shirt, built on the shirt's own neck edge */
function rbxCollar(T,mesh,others){
 const g=mesh.geometry,ck=g.uuid;if(collarGeo.has(ck))return collarGeo.get(ck);let G=null;
 try{const P=g.attributes.position,SI=g.attributes.skinIndex,SW=g.attributes.skinWeight,I=g.index;if(!g.boundingBox)g.computeBoundingBox();const bb=g.boundingBox,H=bb.max.z-bb.min.z,U=H/1.8,zTop=bb.min.z+H*.78;
  const seen=new Set(),ring=[];for(let i=0;i<I.count;i++){const v=I.getX(i),x=P.getX(v),y=P.getY(v),z=P.getZ(v),k=rkey(x,y,z);if(z<zTop||seen.has(k)||!others.skin.has(k))continue;seen.add(k);ring.push(v)}
  if(ring.length<8)throw 0;let cx=0,cy=0;for(const v of ring){cx+=P.getX(v);cy+=P.getY(v)}cx/=ring.length;cy/=ring.length;
  ring.sort((a,b)=>Math.atan2(P.getY(a)-cy,P.getX(a)-cx)-Math.atan2(P.getY(b)-cy,P.getX(b)-cx));
  const R=4,n=ring.length,pa=[],ia=[],wa=[],fall=[];
  for(const v of ring){const x=P.getX(v),y=P.getY(v),z=P.getZ(v);let rx=x-cx,ry=y-cy;const l=Math.hypot(rx,ry)||1;rx/=l;ry/=l;const fr=Math.max(0,-ry)**2,h=(.026-.013*fr)*U;   /* the model faces -y */
   const rows=[[.002*U,-.006*U],[.0005*U,h],[.0065*U,h-.0015*U],[(.015+.004*fr)*U,h*.3-.003*U]];   /* thin stand, crisp fold, a fall that lies close over the shirt */
   for(const [o,dz] of rows){fall.push([0,.18,.38,1][fall.length%R]);pa.push(x+rx*o,y+ry*o,z+dz);for(let c=0;c<4;c++){ia.push(SI.getComponent(v,c));wa.push(SW.getComponent(v,c))}}}
  const idx=[];for(let i=0;i<n;i++){const j=(i+1)%n;for(let r=0;r<R-1;r++){const a=i*R+r,b=j*R+r,c=j*R+r+1,d=i*R+r+1;idx.push(a,b,c,a,c,d)}}
  G=new T.BufferGeometry();G.setAttribute('position',new T.Float32BufferAttribute(pa,3));G.setAttribute('skinIndex',new T.Uint16BufferAttribute(ia,4));G.setAttribute('skinWeight',new T.Float32BufferAttribute(wa,4));G.setAttribute('shCollarFall',new T.Float32BufferAttribute(fall,1));G.setIndex(idx);G.computeVertexNormals();G.computeBoundingSphere();G.name='sh-collar';
 }catch(e){G=null}
 collarGeo.set(ck,G);return G}
/* hair edges: the cut-out alpha is blurred a little (colour pushed out under the new edge first, so no halo), and on screens with
   multisampling the edge is dithered by coverage instead of a hard cut */
function softHair(T,mat){
 const map=mat.map,img=map&&map.image;if(!img||!img.width||typeof document==='undefined')return mat;
 let t=hairTex.get(img);
 if(t===undefined){t=null;try{const w=img.width,h=img.height,c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const d=x.getImageData(0,0,w,h),p=d.data,A=new Float32Array(w*h);for(let i=0;i<w*h;i++)A[i]=p[i*4+3];
   const ok=new Uint8Array(w*h);for(let i=0;i<w*h;i++)ok[i]=p[i*4+3]>=128?1:0;
   for(let pass=0;pass<3;pass++){const was=ok.slice(),src=p.slice();for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){const i=yy*w+xx;if(was[i])continue;let r=0,gg=0,b=0,k=0;
     for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=xx+dx,Y=yy+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const j=Y*w+X;if(was[j]){r+=src[j*4];gg+=src[j*4+1];b+=src[j*4+2];k++}}
     if(k){p[i*4]=r/k;p[i*4+1]=gg/k;p[i*4+2]=b/k;ok[i]=1}}}
   for(let pass=0;pass<2;pass++){const B=A.slice();for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){let s=0,k=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=xx+dx,Y=yy+dy;if(X<0||Y<0||X>=w||Y>=h)continue;s+=B[Y*w+X];k++}A[yy*w+xx]=s/k}}
   for(let i=0;i<w*h;i++)p[i*4+3]=A[i];x.putImageData(d,0,0);
   t=new T.CanvasTexture(c);t.flipY=map.flipY;t.colorSpace=map.colorSpace;t.wrapS=map.wrapS;t.wrapT=map.wrapT;t.anisotropy=map.anisotropy;t.offset.copy(map.offset);t.repeat.copy(map.repeat);
  }catch(e){t=null}hairTex.set(img,t)}
 const n=mat.clone();if(t)n.map=t;n.alphaToCoverage=true;n.alphaTest=Math.min(mat.alphaTest||.45,.42);n.userData.shSoftHair=1;return n}
export function dress(T,gl,root,g,o){const pal=palette(T,o),kit=o.kit||'field';
 const kitById=id=>(o.kitStudio?studioKitById(id):null)||fixtureKitById(id);
 const fit=equipmentFit(o.equipmentFit??root.userData?.shEquipmentFit??g.userData?.shEquipmentFit);
 const shirtMat=matCache.get('s')||(matCache.set('s',new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.62,metalness:.04})),matCache.get('s'));
 let names=null;root.traverse(m=>{if(m.isSkinnedMesh&&!names)names=m.skeleton.bones.map(b=>b.name)});
 const src=gl.scene;const srcMesh={};src.traverse(m=>{if(m.isSkinnedMesh)srcMesh[m.name]=m});
 let real=false,setFixtureKit=()=>{},backZ=-.135;root.traverse(m=>{if(m.isMesh&&m.material&&m.material.name==='Skin')real=true});
 if(real){   /* realistic CC0 body (Ara 3D Gen / MakeHuman): keep its skin, face, eyes and hair; colour its shirt and trousers as the team kit */
  const sc=new T.Color(o.shirt||'#2563eb'),dark=sc.clone().lerp(new T.Color('#141a26'),o.naturalLook?.55:.86),ump=kit==='ump',helm=kit==='bat'&&!o.nohelm;const mc=new Map(), clothes=[], sleeveColor=sc.clone();
  if(o.naturalLook&&!ump){
    let rocketbox=false;const shirts=[];
    root.traverse(m=>{if(m.material?.userData?.rbx)rocketbox=true;if(m.isSkinnedMesh&&['Football shirt','Football shirt collar and cuffs'].includes(m.material?.name))shirts.push(m)});
    if(rocketbox)fitRocketboxSleeves(T,root);
    else applyMatchClothFit(T,root,shirts,kit==='wk'?'keeper-flex':kitById(o.fixtureKit)?.fit,kit==='wk'||!!o.athleticSleeve);
  }
  root.updateMatrixWorld(true);
  /* real cricket kit hangs off the body: push the cloth out along its (skinned) normals so the shirt and trousers stand off the skin instead of looking painted on;
     the shirt stands further out than the trousers so its hem visibly overlaps the waistband. A fine knit weave breaks the flat plastic look. */
  const weave=matCache.get('weave')||(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,64,64);
    for(let y=0;y<64;y+=4)for(let i=(y%8?2:0);i<64;i+=4){x.fillStyle='rgba(0,0,0,.10)';x.fillRect(i,y,2,2);x.fillStyle='rgba(0,0,0,.04)';x.fillRect(i+1,y+2,2,1)}
    const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(24,24);t.colorSpace=T.SRGBColorSpace;matCache.set('weave',t);return t})();
  const tint=(m,c,mesh,loose,variant,detail,part)=>{const rb=!!(m.userData&&m.userData.rbx),native=rb&&m.map&&o.naturalLook&&kit!=='ump'&&!variant;if(rb)loose=0;const sw=mesh?new T.Vector3().setFromMatrixScale(mesh.matrixWorld).x||1:1,inf=(loose||0)/sw,k=m.uuid+c.getHex()+'|'+inf.toFixed(4)+'|'+(variant?.id||'')+'|'+(detail?[detail.id,detail.shirt,part].join('|'):'');
   if(!mc.has(k)){let n=m.clone();const cm=rb&&m.map?clothMaps(T,m.map):null;if(cm&&!SH_PHONE){const ph=new T.MeshPhysicalMaterial();T.MeshStandardMaterial.prototype.copy.call(ph,n);ph.defines={STANDARD:'',PHYSICAL:''};ph.sheen=.35;ph.sheenRoughness=.75;ph.sheenColor=c.clone().lerp(new T.Color('#ffffff'),.25);n=ph}   /* polyester sheen at the folds' edges (desktop; phones keep the lighter shader) */
    n.map=rb?(cm&&!native?cm.color:m.map):(loose||o.naturalLook)?weave:null;if(rb&&typeof window!=='undefined'&&window.SH_PLAYER_ENV){n.envMap=window.SH_PLAYER_ENV;n.envMapIntensity=.35}if(cm){n.normalMap=cm.normal;n.normalScale=new T.Vector2(1,1)}   /* Rocketbox cloth is modelled with its own folds: keep its grey cloth map under the team colour, and no push (its seams would open) */n.color=c.clone();n.roughness=.86;n.metalness=0;if(rb&&m.userData.back){n.polygonOffset=true;n.polygonOffsetFactor=1;n.polygonOffsetUnits=2}   /* Rocketbox trousers sit just behind the shirt where the two share the hem triangles; the shirt's alpha draws the hem */
    if(inf||variant||native||detail){n.onBeforeCompile=sh=>{
      if(inf)sh.vertexShader=sh.vertexShader.replace('#include <skinning_vertex>','#include <skinning_vertex>\n transformed += normalize(objectNormal) * '+inf.toFixed(5)+';');
      if(detail&&part==='shirt')addStudioShirtDetail(T,sh,detail,{rocketbox:rb,knit:!SH_PHONE});
      else if(detail&&part==='trousers')addStudioTrouserDetail(T,sh,detail,rb);
      else if(variant)addFixtureShirtPattern(T,sh,variant,rb);
      else if(native)setClothResponse(sh);
    };n.customProgramCacheKey=()=>'loose'+inf.toFixed(5)+'|'+(detail?detail.id+'|'+part+'|'+rb+'|'+SH_PHONE:variant?.id||(native?'native-cloth':''))}
    if(detail)n.userData.shStudioDetail=detail.id;
    if(native)n.userData.shCloth='natural';
    if(variant)n.userData.shFixtureKit=variant.id;
    mc.set(k,n)}return mc.get(k)};
  const layers=[],innerOf=new WeakMap();let collar=null;
  const relayer=trim=>{for(const L of layers){const cur=L.m.material;if(cur!==L.inner){cur.side=T.DoubleSide;L.shell.material=cur;let inn=innerOf.get(cur);
     if(!inn){inn=cur.clone();inn.color.multiplyScalar(kit==='wk'?.8:.5);inn.side=T.FrontSide;inn.polygonOffset=true;inn.polygonOffsetFactor=2;inn.polygonOffsetUnits=4;inn.userData.shClothInside=1;innerOf.set(cur,inn)}L.inner=inn;L.m.material=inn}}   /* the inside of the cloth: darker, drawn just behind */
   if(collar&&trim)collar.material.color.copy(trim)};
  root.traverse(m=>{if(!m.isMesh||!m.material)return;m.frustumCulled=false;m.castShadow=true;const n=m.material.name||'';
   if(n==='Football shirt'||n==='Football shirt collar and cuffs'){
     const shirt=n==='Football shirt', original=m.material, loose=matchClothRelief(n,o.naturalLook&&!ump);
     m.material=tint(original,ump?new T.Color(shirt?'#f4f4f2':'#1f2937'):shirt?sc:dark,m,loose);
     if(!ump)clothes.push({m,original,shirt,loose});
   }
   else if(n==='Trousers'){const original=m.material,loose=matchClothRelief(n,o.naturalLook&&!ump);m.material=tint(original,ump?new T.Color('#2a2f3a'):dark,m,loose);if(!ump)clothes.push({m,original,pants:true,loose})}
   else if(n==='Skin'||n==='Sneaker leather'){if(typeof window!=='undefined'&&window.SH_PLAYER_ENV&&!m.material.envMap){m.material.envMap=window.SH_PLAYER_ENV;m.material.envMapIntensity=n==='Skin'?.35:.5;m.material.needsUpdate=true}}
   else if(/^Jersey number/.test(n))m.visible=false;   /* our own name and number go on the back */
   else if(n==='Hair'){if(m.material.userData?.rbx||m.material.alphaTest)m.material=softHair(T,m.material);if(helm||kit==='ump')m.visible=false}   /* soft hair edges; hidden under the helmet / umpire hat */
  });
  if(kit==='field')closeRocketboxSleeveGap(T,root,sleeveColor);
  /* Rocketbox: the kit becomes its own loose layer over the body (rbxCloth), with a real collar; the original panels stay as its inside */
  const sib={};root.traverse(m=>{if(m.isSkinnedMesh&&m.material)(sib[m.material.name]=sib[m.material.name]||[]).push(m)});
  if((sib['Football shirt']||[]).concat(sib['Trousers']||[]).some(m=>m.material.userData?.rbx)){
   const keys=list=>{const st=new Set();for(const m of list||[]){const G=m.geometry,P=G.attributes.position,I=G.index;if(!P||!I)continue;for(let i=0;i<I.count;i++){const v=I.getX(i);st.add(rkey(P.getX(v),P.getY(v),P.getZ(v)))}}return st};
   const skinK=keys(sib['Skin']),shoeK=keys(sib['Sneaker leather']),shirtK=keys(sib['Football shirt']),trK=keys(sib['Trousers']);
   const bindTo=(m,G,mat,name)=>{const s=new T.SkinnedMesh(G,mat);s.name=name;s.bind(m.skeleton,m.bindMatrix);s.position.copy(m.position);s.quaternion.copy(m.quaternion);s.scale.copy(m.scale);s.frustumCulled=false;s.castShadow=true;s.receiveShadow=m.receiveShadow;m.parent.add(s);return s};
   for(const m of sib['Football shirt']||[]){const G=rbxCloth(T,m,'shirt',{skin:skinK,shoe:shoeK,garment:trK},kit==='wk');if(G)layers.push({m,shell:bindTo(m,G,m.material,'sh-shirt-cloth'),inner:null});
    if(!collar){const CG=rbxCollar(T,m,{skin:skinK});if(CG)collar=bindTo(m,CG,new T.MeshStandardMaterial({color:dark.clone(),roughness:.85,metalness:0,side:T.DoubleSide,envMap:typeof window!=='undefined'?window.SH_PLAYER_ENV||null:null,envMapIntensity:.3}),'sh-collar')}}
   for(const m of sib['Trousers']||[]){const G=rbxCloth(T,m,'trousers',{skin:skinK,shoe:shoeK,garment:shirtK},kit==='wk',!!o.kitStudio&&!ump);if(G)layers.push({m,shell:bindTo(m,G,m.material,'sh-trousers-cloth'),inner:null})}
   if(layers.length)backZ=-.153;   /* the back name and number sit on the loose shirt, not on the body */
  }
  relayer(ump?new T.Color('#f4f4f2'):null);
  let active=null;
  setFixtureKit=(id,fallback)=>{
    const v=kitById(id);
    const jersey=v?.shirt||fallback||o.shirt||'#2563eb', sig=(v?.id||'regular')+'|'+jersey;
    if(sig===active)return;
    active=sig;
    const base=new T.Color(jersey);sleeveColor.set(v?.id==='wncl-wa-1214'?v.shade:jersey);
    const studio=o.kitStudio?(studioKitById(id)||(!v?currentStudioDetail(T,jersey):null)):null;
    const trim=v||studio?new T.Color((v||studio).collar):base.clone().lerp(new T.Color('#141a26'),.86);
    const pantsHex=matchTrouserHex(v), trousers=pantsHex?new T.Color(pantsHex):base.clone().lerp(new T.Color('#141a26'),o.naturalLook?.55:.86);
    for(const {m,original,shirt,pants,loose} of clothes){
      m.material=tint(original,pants?trousers:shirt?base:trim,m,loose,shirt?v:null,shirt||pants?studio:null,shirt?'shirt':'trousers');
    }
    if(collar&&o.kitStudio){
      collar.material.onBeforeCompile=studio?shader=>addStudioCollarDetail(T,shader,studio):()=>{};
      collar.material.customProgramCacheKey=()=>studio?.id||'studio-original-collar';
      collar.material.userData.shStudioKit=studioKitById(id)?.id||null;
      collar.material.userData.shStudioDetail=studio?.id||null;
      collar.material.needsUpdate=true;
    }
    relayer(ump?null:trim);
  };
  setFixtureKit(o.fixtureKit,o.shirt);
 }
 else root.traverse(m=>{if(m.isSkinnedMesh){m.frustumCulled=false;const s=srcMesh[m.name]||m;m.geometry=paint(T,s,m.skeleton.bones.map(b=>b.name),pal);m.material=shirtMat}});
 const B=n=>root.getObjectByName('mixamorig'+n)||root.getObjectByName(n),bn={hd:B('Head'),lk:B('LeftLeg'),lu:B('LeftUpLeg'),ru:B('RightUpLeg'),rk:B('RightLeg'),la:B('LeftFoot'),ra:B('RightFoot'),lh:B('LeftHand'),rh:B('RightHand'),sp:B('Spine2'),la2:B('LeftArm'),ra2:B('RightArm'),lf:B('LeftForeArm'),rf:B('RightForeArm')};
 const K=new T.Group();g.add(K);const parts={};
 const add=(k,obj)=>{K.add(obj);parts[k]=obj;if(/^pad[lr]$/.test(k))obj.name='sh-pro-pad-'+k.at(-1);return obj};
 const hcol=new T.Color(o.shirt||'#2563eb').multiplyScalar(.75);
 const HG={};   /* the game controller selects role-appropriate head gear */
 const switchable=(kit==='bat'&&!o.nohelm)||(kit==='wk'&&o.protectiveKeeper&&o.head!=='none');
 if(switchable){const hg=new T.Group();HG.helm=helmet(T,hcol,o.shirt);HG.cap=cap(T,hcol);HG.cap.scale.setScalar(.98);HG.cap.position.y=-.012;HG.helm.visible=kit==='bat';HG.cap.visible=kit==='wk';hg.add(HG.helm,HG.cap);add('head',hg)}
 else if((kit==='bowl'||kit==='field'||kit==='wk')&&o.head!=='none')add('head',cap(T,hcol));   /* bowlers and fielders never wear a helmet; some play bare-headed */
 else if(kit==='ump')add('head',hat(T));
 if(!real){const sk=pal.skin.getStyle?'#'+pal.skin.getHexString():'#c68a5a';const bd=(o.name||'').length%3!==1;add('face',o.photo?photoCap(T,o.photo):faceGroup(T,sk,bd,(kit==='bat'||kit==='ump')?null:'#1a1410'))}
 if(kit==='bat'&&o.nohelm&&!real)add('head',hairShell(T,'#1d1612'));
 if(kit==='bat'||kit==='wk'){for(const s of['l','r'])add('pad'+s,padMesh(T,kit==='wk','#'+hcol.getHexString(),s,o.shirt))}
 const fittedGrip=kit==='bat'&&o.athleticSleeve, gripFrames={l:null,r:null}, keeperGloves={l:null,r:null};
 if(kit==='bat'||kit==='wk')for(const s of['l','r']){
  const accent='#'+hcol.getHexString();
  add('gl'+s,fittedGrip?battingGripGlove(T,s,accent):gloveMesh(T,kit==='wk',s,accent))
 }
 if(kit==='bat'||kit==='wk')for(const hb of[bn.lh,bn.rh])if(hb)for(const c of hb.children)if(c.isBone)c.scale.setScalar(.22);   /* bare fingers tucked inside the batting gloves */
 let gearColor;
 const updateMatchGear=(id,fallback)=>{
  const v=kitById(id), next=v?.head;
  if(!next&&!gearColor)return; // existing gear is unchanged outside this match
  const shell=next||'#'+new T.Color(fallback||o.shirt||'#2563eb').multiplyScalar(.75).getHexString();
  if(gearColor===next&&parts.head?.userData.shFixtureShell===shell)return;
  gearColor=next;
  if(parts.head)parts.head.userData.shFixtureShell=shell;
  if(HG.helm){HG.helm.userData.shSetShell?.(shell);HG.cap.userData.shSetShell?.(shell)}
  else if(kit!=='ump')parts.head?.userData.shSetShell?.(shell);
 };
 updateMatchGear(o.fixtureKit,o.shirt);
 const GOLD=M(T,'#d4af37',.35),showKit=kit==='bat'||kit==='bowl'||kit==='field'||kit==='wk'||kit==='soccer';
 if(showKit&&!real){const col=new T.Mesh(new T.TorusGeometry(.082,.012,8,24),GOLD);col.rotation.x=Math.PI/2;col.scale.z=.35;add('collar',col);for(const s of['l','r']){const b=new T.Mesh(new T.TorusGeometry(.046,.007,6,16),GOLD);add('band'+s,b)}if(kit==='bat'||kit==='wk')for(const s of['l','r']){const w=new T.Mesh(new T.CylinderGeometry(.036,.034,.05,14,1,true),new T.MeshStandardMaterial({color:o.accent||'#d7263d',roughness:.9,side:T.DoubleSide}));w.rotation.x=Math.PI/2;const wg=new T.Group();wg.add(w);add('wr'+s,wg)}   /* red wristbands like the reference */
  const lg=new T.Mesh(new T.PlaneGeometry(.1,.05),new T.MeshBasicMaterial({map:logoTex(T,'#e8cf7a'),transparent:true,depthWrite:false}));add('logo',lg)}
 let plane=null;if(o.name&&kit!=='ump'){const t=nameTex(T,o.name,'#ffffff');plane=new T.Mesh(new T.PlaneGeometry(.4,.15),new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}));plane.rotation.y=Math.PI;K.add(plane)}
 const v=new T.Vector3(),w=new T.Vector3(),q=new T.Quaternion(),gq=new T.Quaternion(),up=new T.Vector3(0,1,0),fw=new T.Vector3(0,0,1);
 const loc=(b,out)=>{b.getWorldPosition(out);return g.worldToLocal(out)};
 /* Rocketbox (3ds Max biped) bones point along their own X, not Y like our other bodies: turn head gear and the back number into the body's rest frame, read from the bind pose so it holds whatever pose he is in now */
 let rbx=false;root.traverse(m=>{if(m.isMesh&&m.material&&[].concat(m.material).some(x=>x&&x.userData&&x.userData.rbx))rbx=true});
 const RA={};if(rbx){let sk=null;root.traverse(m=>{if(!sk&&m.isSkinnedMesh)sk=m});if(sk){g.updateMatrixWorld(true);const gi=g.getWorldQuaternion(new T.Quaternion()).invert(),mq=sk.getWorldQuaternion(new T.Quaternion()).premultiply(gi);
   for(const k of['hd','sp','lk','rk']){const i=bn[k]?sk.skeleton.bones.indexOf(bn[k]):-1;if(i<0)continue;const bq=new T.Quaternion();new T.Matrix4().copy(sk.skeleton.boneInverses[i]).invert().decompose(new T.Vector3(),bq,new T.Vector3());RA[k]=mq.clone().multiply(bq).invert()}}}
 const ra=(k,q)=>RA[k]?q.multiply(RA[k]):q;
 const HO=rbx?new T.Vector3(0,kit==='bat'||kit==='ump'?.098:.142,.004):real?new T.Vector3(0,.075,.005):new T.Vector3(0,.115,.015);   /* the biped head bone sits lower on the neck */   /* helmet/cap seat on the head bone */
 if(real)root.traverse(m=>{if(!m.isMesh||!m.material)return;const n=m.material.name;   /* skin: soft sheen like real skin under lights (not plastic, not clay); eyes: wet, glossy */
   if(n==='Skin'||n==='Skin details'){const o=m.material,p=new T.MeshPhysicalMaterial({name:n,map:o.map,color:o.color.clone(),transparent:o.transparent,alphaTest:o.alphaTest,side:o.side,roughness:.6,metalness:0,sheen:.45,sheenRoughness:.55,sheenColor:new T.Color('#c87a5e'),envMapIntensity:.35});
    if(o.userData.shSleeveRepair){
      p.userData={...o.userData};
      p.onBeforeCompile=o.onBeforeCompile;
      p.customProgramCacheKey=o.customProgramCacheKey;
    }
    m.material=p}
   else if(n==='Eyes'){m.material=m.material.clone();m.material.roughness=.06;m.material.metalness=0}});
 const hairM=[];root.traverse(m=>{if(m.isMesh&&m.material&&m.material.name==='Hair')hairM.push(m)});
 /* each player gets his own face: head proportions and resting face shapes from a per-player seed (same player, same face every time) */
 const HS=[1,1,1],BASE={},HB=kit==='bat'?.92:.86;
 const helmetSeat=()=>{if(HG.helm){HG.helm.scale.multiplyScalar(fit.helmetScale);HG.helm.position.y+=fit.helmetLift;HG.helm.position.z+=fit.helmetDepth;}};
 helmetSeat();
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
   const wf=Math.max(1,Math.min(rbx?1.08:1.3,r*(rbx?1.0:1.15)/.088));   /* Rocketbox trousers are cut loose: their radius is mostly air, so the pad hugs closer */legFit.back=d[Math.floor(d.length*.9)]/s/wf;return wf}catch(e){return 1}};   /* legFit.back: outer leg radius in the pad's own units, for the straps */
 const headFit=()=>{try{let sk=null;root.traverse(m=>{if(!sk&&m.isSkinnedMesh&&m.material&&m.material.name==='Skin')sk=m});if(!sk||!bn.hd)return null;const hi=sk.skeleton.bones.indexOf(bn.hd);if(hi<0)return null;
   sk.updateMatrixWorld(true);const P=sk.geometry.attributes.position,SI=sk.geometry.attributes.skinIndex,SW=sk.geometry.attributes.skinWeight,v=new T.Vector3();let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,n=0;
   for(let i=0;i<P.count;i++){let w=0;for(let j=0;j<4;j++)if(SI.getComponent(i,j)===hi)w+=SW.getComponent(i,j);if(w<.6)continue;v.fromBufferAttribute(P,i).applyMatrix4(sk.matrixWorld);x0=Math.min(x0,v.x);x1=Math.max(x1,v.x);z0=Math.min(z0,v.z);z1=Math.max(z1,v.z);n++}
   if(n<50)return null;const s=bn.hd.getWorldScale(new T.Vector3()).x||1,hw=(x1-x0)/2*HS[0],hd=(z1-z0)/2*HS[2];
   return Math.max(1.1*hw/(.1346*s),1.08*hd/(.1626*s))}catch(e){return null}};
 if(real&&parts.head){const k=headFit();parts.head.scale.setScalar(k&&k>.5&&k<1.6?k:HB*Math.max(HS[0],HS[2]));parts.head.userData.fit=k;hairM.forEach(m=>m.visible=false)}
 if(rbx&&parts.head&&kit!=='ump'){const cp=HG.cap||parts.head;if(cp){cp.scale.multiplyScalar(1.1);if(kit==='bat'){cp.position.y+=.044;cp.position.z-=.008}}}   /* Rocketbox heads carry their hair as part of the head: a cap a size up, seated higher, so it covers the hair and clears the eyes */   /* the real head is smaller than the Xbot head; hair sits under the helmet, cap or hat */
 const morphs=[];if(real)root.traverse(m=>{if(m.isMesh&&m.morphTargetDictionary&&m.material&&/^(Skin|Eyebrows|Eyelashes|Skin details)$/.test(m.material.name))morphs.push(m)});
 const EX={focus:{browDownLeft:.35,browDownRight:.35,eyeSquintLeft:.25,eyeSquintRight:.25,mouthPress:.4},smile:{mouthSmile:.85,eyeSquintLeft:.3,eyeSquintRight:.3,browInnerUp:.2},agg:{browDownLeft:.9,browDownRight:.9,jawOpen:.12,mouthStretch:.6,noseSneerLeft:.5,noseSneerRight:.5},shock:{eyeWideLeft:.9,eyeWideRight:.9,browInnerUp:.9,browOuterUpLeft:.7,browOuterUpRight:.7,jawOpen:.18,mouthFrown:.6},cheer:{jawOpen:.16,mouthSmile:.75,mouthStretch:.3,browInnerUp:.5,browOuterUpLeft:.4,browOuterUpRight:.4,eyeWideLeft:.35,eyeWideRight:.35}};   /* cheer: open-mouthed shout for a wicket */
 const face=(st)=>{if(!morphs.length)return;const ex=EX[st.expr||'focus']||EX.focus,t=st.t||0,bl=(Math.sin(t*1.7)>0.985)?1:0;   /* real face: expression blend shapes plus a blink */
  for(const m of morphs){const d=m.morphTargetDictionary,w=m.morphTargetInfluences;for(const k in d){let v=ex[k]||BASE[k]||0;if(k==='eyeBlinkLeft'||k==='eyeBlinkRight')v=Math.max(v,bl);w[d[k]]+=(v-w[d[k]])*.25}}};
 const toneTo=(names,hex,ref)=>{if(!hex){root.traverse(m=>{if(m.isMesh&&m.userData.ownMat&&m.material&&names.includes(m.material.name))m.material.color.setRGB(1,1,1)});return}   /* no photo for this player: back to the stock tone */
  const want=new T.Color(hex),base=new T.Color(ref),cl=v=>Math.min(1.8,Math.max(.2,v));   /* tint skin/hair toward the colour read from the player's photo; ref = how the stock texture reads in a photo */
  root.traverse(m=>{if(!m.isMesh||!m.material||!names.includes(m.material.name))return;if(!m.userData.ownMat){m.material=m.material.clone();m.userData.ownMat=1}
   m.material.color.setRGB(cl(want.r/base.r),cl(want.g/base.g),cl(want.b/base.b))})};
 return{setFixtureKit(id,fallback){setFixtureKit(id,fallback);updateMatchGear(id,fallback)},setFace:faceFrom,setLook(skin,hair){toneTo(['Skin','Skin details'],skin,'#b07a5c');toneTo(['Hair','Eyebrows'],hair,'#2a211b')},
  setBatGripFrames:fittedGrip?(l=null,r=null)=>{
    gripFrames.l=l;gripFrames.r=r;
    for(const side of ['l','r']){const mark=parts['gl'+side]?.getObjectByName('sh-bat-grip-'+side);if(mark)mark.userData.shHolding=!!gripFrames[side]}
  }:null,
  setKeeperFrames:kit==='wk'?(frames)=>{
   for(const s of ['l','r']){
    const frame=keeperGloves[s]=frames?.[s]?.rotation||null,hb=s==='l'?bn.lh:bn.rh;
    if(!frame||!hb?.parent)continue;
    // Rotate the avatar's actual hand with its mitt; the skinned palm must stay inside.
    const parent=hb.parent.getWorldQuaternion(new T.Quaternion()).invert();
    const align=gAlign(T,hb).invert();
    hb.quaternion.copy(parent.multiply(frame).multiply(align));
    hb.updateMatrixWorld(true);
   }
  }:null,
  setHead(mode){if(!HG.helm)return;const on=mode!=='none';parts.head.visible=on;HG.helm.visible=mode==='helmet';HG.cap.visible=mode==='cap';hairM.forEach(m=>m.visible=!on)},
  update(st={}){g.updateMatrixWorld(true);g.getWorldQuaternion(gq);gq.invert();face(st);
  if(parts.face&&parts.face.userData.mo){const{brows,irises,mo}=parts.face.userData,ex=st.expr||'focus',t=st.t||0;   /* face reacts to the ball: focus, smile (four), aggressive (six), shock (out) */
   if(brows[0]&&brows[1]){const tilt=ex==='agg'?.26:ex==='shock'?.16:.07;brows[0].rotation.z=tilt;brows[1].rotation.z=-tilt;const by=ex==='shock'?.039:ex==='agg'?.029:.033;brows[0].position.y=brows[1].position.y=by}
   mo.scale.set(ex==='smile'?1.35:ex==='shock'?.75:1,ex==='shock'?2.2:ex==='agg'?1.4:1,1);
   const gx=T.MathUtils.clamp((st.lookX||0)*.005,-.004,.004)+Math.sin(t*2.1)*.0008;irises.forEach(ir=>{ir.position.x=gx})}
  if(parts.head&&bn.hd){loc(bn.hd,v);bn.hd.getWorldQuaternion(q);q.premultiply(gq);ra('hd',q);parts.head.position.copy(v).add(HO.clone().applyQuaternion(q));parts.head.quaternion.copy(q)}
  if(parts.face&&bn.hd){loc(bn.hd,v);bn.hd.getWorldQuaternion(q);q.premultiply(gq);parts.face.position.copy(v).add(new T.Vector3(0,.115,.015).applyQuaternion(q));parts.face.quaternion.copy(q)}
  for(const s of['l','r']){const p=parts['pad'+s],kb=s==='l'?bn.lk:bn.rk,ab=s==='l'?bn.la:bn.ra;if(p&&kb&&ab){
    const knee=loc(kb,v).clone(),ankle=loc(ab,w).clone();
    const width=p.userData.wfit||(p.userData.wfit=legFit(kb,ab),legFit.back&&p.userData.fitStraps&&p.userData.fitStraps(legFit.back),legFit.back=0,p.userData.wfit);
    kb.getWorldQuaternion(q);q.premultiply(gq);
    // Follow the shin's animated forward axis rather than the knee-bend side, which flips near a straight leg.
    const forward=new T.Vector3(0,0,1).applyQuaternion(ra(s==='l'?'lk':'rk',q));
    const mount=shinMount(T,knee,ankle,forward,fit,width,kit==='wk',p.userData.shPadProfile);
    p.position.copy(mount.position);p.scale.copy(mount.scale);p.quaternion.copy(mount.rotation);
   }
   const gv=parts['gl'+s];if(gv){const hb=s==='l'?bn.lh:bn.rh;loc(hb,v);gv.position.copy(v);const frame=gripFrames[s]||keeperGloves[s];if(frame)gv.quaternion.copy(frame).premultiply(gq);else{hb.getWorldQuaternion(q);q.premultiply(gq);gv.quaternion.copy(q).multiply(gv.userData.al||(gv.userData.al=gAlign(T,hb)))}}}
  if(parts.collar&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);parts.collar.position.copy(v).add(new T.Vector3(0,.17,.01).applyQuaternion(q));parts.collar.quaternion.copy(q).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2))}
  if(parts.logo&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);parts.logo.position.copy(v).add(new T.Vector3(.07,.045,.14).applyQuaternion(q));parts.logo.quaternion.copy(q)}
  for(const s of['l','r']){const wr=parts['wr'+s];if(wr){const a=loc(s==='l'?bn.lf:bn.rf,v).clone(),b=loc(s==='l'?bn.lh:bn.rh,w).clone(),d=b.clone().sub(a);wr.position.copy(a).addScaledVector(d,.82);q.setFromUnitVectors(new T.Vector3(0,0,1),d.normalize());wr.quaternion.copy(q)}}
  for(const s of['l','r']){const bd=parts['band'+s];if(bd){const a=loc(s==='l'?bn.la2:bn.ra2,v).clone(),b=loc(s==='l'?bn.lf:bn.rf,w).clone(),d=b.clone().sub(a);bd.position.copy(a).addScaledVector(d,.8);q.setFromUnitVectors(new T.Vector3(0,0,1),d.normalize());bd.quaternion.copy(q)}}
  if(plane&&bn.sp){loc(bn.sp,v);bn.sp.getWorldQuaternion(q);q.premultiply(gq);ra('sp',q);const off=new T.Vector3(0,-.01,backZ).applyQuaternion(q);plane.position.copy(v).add(off);plane.quaternion.copy(q).multiply(new T.Quaternion().setFromAxisAngle(up,Math.PI))}}}}
