import * as THREE from '../vendor/three.module.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {clone as cloneSkeleton} from '../vendor/SkeletonUtils.js';
import {presentationDetail} from './framing.js';
import {tailoredGeometry} from './tailoring.js';
import {brandLegPad} from './branded-pads.js';
import {groomFor,addHeadband} from './groom.js';

export const CRICKET_CLIPS = Object.freeze({
  Bowling_Pace_Delivery:'bowling-pace-delivery.glb',
  Bowling_Off_Spin:'over-spin.glb', Bowling_Leg_Spin:'over-spin.glb',
  Batting_Stance_Loop:'batting-stance.glb', Batting_Leave:'batting-leave.glb',
  Batting_Cover_Drive:'batting-cover-drive.glb', Batting_Straight_Drive:'batting-straight-drive.glb',
  Batting_On_Drive:'batting-on-drive.glb', Batting_Pull:'batting-pull.glb',
  Batting_Cut:'batting-cut.glb', Batting_Sweep:'batting-sweep.glb',
  Batting_Reverse_Sweep:'batting-reverse-sweep.glb',
  Batting_Back_Foot_Defence:'batting-back-foot-defence.glb', Batting_Front_Foot_Defence:'batting-front-foot-defence.glb',
  Batting_Glance:'over-bat-footwork.glb', Batting_Duck:'over-bat-footwork.glb',
  Keeper_Ready_Loop:'keeper-ready.glb', Keeper_Regulation_Take:'keeper-regulation-take.glb',
  Keeper_Take_Low:'over-field-actions.glb', Keeper_Take_Wide:'over-field-actions.glb',
  Keeper_Dive:'over-field-actions.glb', Keeper_Stumping:'over-field-actions.glb',
  Field_Catch_High:'over-field-actions.glb', Field_Catch_Low:'over-field-actions.glb',
  Field_Pickup_Static:'over-field-actions.glb', Field_Pickup_Moving:'over-field-actions.glb',
  Field_Throw_Underarm:'over-field-actions.glb', Field_Dive_Left:'over-field-actions.glb', Field_Dive_Right:'over-field-actions.glb',
  Batter_Run:'over-movement.glb', Batter_Ground_Bat:'over-movement.glb', Batter_Dismissal_Walk:'over-movement.glb',
  Fielder_Walk_In:'over-movement.glb', Fielder_Sidestep:'over-movement.glb', Fielder_Turn:'over-movement.glb',
  Fielder_Stop:'over-movement.glb', Fielder_Backpedal:'over-movement.glb',
  Bowling_Appeal:'over-officials.glb', Player_Celebration:'over-officials.glb',
  Umpire_Attention:'match-attention.glb', Match_Attention:'match-attention.glb',
  Umpire_Out:'over-officials.glb', Umpire_Four:'over-officials.glb', Umpire_Six:'over-officials.glb',
  Umpire_Wide:'over-officials.glb', Umpire_No_Ball:'over-officials.glb', Umpire_Bye:'over-officials.glb',
  Umpire_Leg_Bye:'over-officials.glb', Umpire_Dead_Ball:'over-officials.glb'
});

const idle = Object.freeze({
  batter:'Batting_Stance_Loop', keeper:'Keeper_Ready_Loop', umpire:'Umpire_Attention',
  runner:'Match_Attention', nonStriker:'Match_Attention', bowler:'Match_Attention', fielder:'Match_Attention',
});
const aliases = {
  bowl:'Bowling_Pace_Delivery', bowling:'Bowling_Pace_Delivery', delivery:'Bowling_Pace_Delivery',
  stance:'Batting_Stance_Loop', drive:'Batting_Cover_Drive', 'cover-drive':'Batting_Cover_Drive',
  'straight-drive':'Batting_Straight_Drive', swing:'Batting_Pull', pull:'Batting_Pull',
  block:'Batting_Front_Foot_Defence', defence:'Batting_Front_Foot_Defence', leave:'Batting_Leave',
  run:'Batter_Run', ground:'Batter_Ground_Bat', walk:'Batter_Dismissal_Walk',
  ready:'Keeper_Ready_Loop', receive:'Keeper_Regulation_Take', take:'Keeper_Regulation_Take',
  catch:'Field_Catch_High', pickup:'Field_Pickup_Static', throw:'Field_Throw_Underarm',
  four:'Umpire_Four', six:'Umpire_Six', out:'Umpire_Out', wide:'Umpire_Wide',
  'no-ball':'Umpire_No_Ball', celebrate:'Player_Celebration', celebration:'Player_Celebration',
};
const clipByKey = new Map(Object.keys(CRICKET_CLIPS).map(name => [name.toLowerCase().replaceAll('_','-'),name]));
const blank = new THREE.DataTexture(new Uint8Array(4),1,1);
blank.needsUpdate = true;

export function resolveClip(role, clip='idle') {
  const key = (String(clip).trim().toLowerCase() || 'idle').replace(/[\s_]+/g,'-');
  if (['idle','neutral','attention','standby'].includes(key)) return idle[role] || null;
  return clipByKey.get(key) || aliases[key] || null;
}

export function kitPalette(format,team={},role) {
  const white='#f6f4ed';
  if (role==='umpire') return {shirt:white,pants:'#263139',trim:white};
  if (/\btest\b/i.test(format)) return {shirt:white,pants:white,trim:white};
  const valid = (c, fallback) => typeof c==='number'||(typeof c==='string'&&/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(c)) ? c : fallback;
  const shirt=valid(team.color,'#29456a');
  return {shirt,pants:valid(team.pants,shirt),trim:valid(team.accent,'#d9c9a2')};
}

function fittedFabric(body, kit, longSleeve) {
  const material = body.material.clone();
  material.opacity=1;
  material.transparent=false;
  material.alphaTest=0;
  material.side=THREE.FrontSide;
  material.customProgramCacheKey=()=>'sh-theatre-broadcast-fabric-v2';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms, {
      theatreShirt:kit.shirt, theatrePants:kit.pants, theatreTrim:kit.trim,
      theatreCrest:kit.crest, theatreMark:kit.mark, theatreSleeve:{value:longSleeve ? .596 : .403},
    });
    shader.vertexShader='varying vec3 theatreRest;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntheatreRest = position;');
    shader.fragmentShader=`varying vec3 theatreRest;
uniform vec3 theatreShirt, theatrePants, theatreTrim;
uniform sampler2D theatreCrest, theatreMark;
uniform float theatreSleeve;
${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 rest = theatreRest;
      if (rest.y < .092) discard;
      float span=abs(rest.x);
      float hemBase=1.020+(.010*smoothstep(.097,.18,span));
      float hem=smoothstep(hemBase-.008,hemBase+.010,rest.y);
      float neck=1.541+.010*smoothstep(.035,.115,span);
      float seamLimit=theatreSleeve-.010*smoothstep(.042,.100,abs(rest.y-1.44));
      float shirt=(1.0-smoothstep(neck,neck+.010,rest.y))*(1.0-smoothstep(seamLimit,seamLimit+.006,span));
      float fabric=mix(1.0,shirt,smoothstep(.984,1.034,rest.y));
      vec3 cloth=mix(theatrePants,theatreShirt,hem);
      float cuff=1.0-smoothstep(.005,.010,abs(span-(seamLimit-.010)));
      float collar=(1.0-smoothstep(.003,.012,abs(rest.y-(neck-.012))))*(1.0-smoothstep(.10,.14,span));
      cloth=mix(cloth,theatreTrim,max(cuff,collar)*hem);
      // Fine seams only in the skinned test/body cloth, never on the face.
      vec2 fibre=rest.xy*660.0;
      cloth*=.993+.023*sin(fibre.x)*sin(fibre.y)*(1.0-smoothstep(.55,2.2,length(fwidth(fibre))));
      float front=step(.052,rest.z);
      float dx=abs(rest.x), dy=neck-rest.y;
      float placket=(1.0-smoothstep(.007,.012,dx))*smoothstep(.006,.015,dy)*(1.0-smoothstep(.063,.074,dy));
      float lapel=(1.0-smoothstep(.004,.011,abs(dy-(.058-.42*dx))))*smoothstep(.014,.024,dx)*(1.0-smoothstep(.082,.098,dx));
      float buttons=1.0-smoothstep(.0021,.0038,min(length(vec2(rest.x,dy-.028)),length(vec2(rest.x,dy-.052))));
      float cuffSeam=1.0-smoothstep(.0009,.0028,abs(span-seamLimit+.011));
      float overHem=(1.0-smoothstep(.0009,.0036,abs(rest.y-hemBase-.006)))*(1.0-smoothstep(.173,.220,span));
      float trouserSeam=(1.0-smoothstep(.002,.0042,abs(span-.158)))*smoothstep(.16,.24,rest.y)*(1.0-smoothstep(.91,.99,rest.y));
      cloth*=1.0-(.11*placket+.10*lapel+.19*buttons)*front-.10*cuffSeam*hem-.12*overHem-.049*trouserSeam;
      vec2 crestUV=(rest.xy-vec2(.108,1.393))/vec2(.057,.056)+.5;
      vec4 crest=texture2D(theatreCrest,clamp(crestUV,0.0,1.0));
      float onCrest=front*step(0.0,crestUV.x)*step(crestUV.x,1.0)*step(0.0,crestUV.y)*step(crestUV.y,1.0);
      vec2 shUV=(rest.xy-vec2(-.104,1.393))/vec2(.057,.052)+.5;
      vec4 mark=texture2D(theatreMark,vec2(clamp(shUV.x,0.0,1.0)*.454,clamp(shUV.y,0.0,1.0)));
      float crop=mix(.373,.410,smoothstep(.13,.68,shUV.y))+.035*smoothstep(.74,.87,shUV.y);
      float onMark=front*step(0.0,shUV.x)*step(shUV.x,1.0)*step(0.0,shUV.y)*step(shUV.y,1.0);
      vec2 backUV=(vec2(-rest.x,rest.y)-vec2(0.0,1.304))/vec2(.179,.065)+.5;
      vec4 back=texture2D(theatreMark,clamp(backUV,0.0,1.0));
      float onBack=step(rest.z,-.040)*step(0.0,backUV.x)*step(backUV.x,1.0)*step(0.0,backUV.y)*step(backUV.y,1.0);
      cloth=mix(cloth,crest.rgb,crest.a*onCrest);
      cloth=mix(cloth,mark.rgb,mark.a*onMark*(1.0-smoothstep(crop-.004,crop,shUV.x*.454)));
      cloth=mix(cloth,back.rgb,back.a*onBack);
      diffuseColor.rgb=mix(diffuseColor.rgb,cloth,fabric);
      diffuseColor.a=1.0;`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(clamp(roughnessFactor,.47,.78),.84,fabric);')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=0.0;')
      .replace('#include <normal_fragment_maps>','vec3 restNormal=normal;\n#include <normal_fragment_maps>\nnormal=normalize(mix(normal,restNormal,fabric*.67));');
  };
  return material;
}

const batRoles = new Set(['batter','runner','nonStriker']);
const sides=['l','r'];
const propNames=['kit-bat','kit-helmet','kit-pads','kit-cricket-boots','kit-keeping-gloves','kit-umpire-hat','kit-2027-player-cap'];
function attachGear(model,role,props,batMark,owned) {
  const mount=(socket,key,node)=> {
    const src=node?props[key]?.getObjectByName(node):props[key];
    const anchor=model.getObjectByName(socket);
    if(!src||!anchor) return null;
    const object=src.clone(true);
    anchor.add(object);
    return object;
  };
  const batting=batRoles.has(role);
  let head;
  if(batting) {
    head=mount('socket_helmet','kit-helmet');
    const bat=mount('socket_bat','kit-bat');
    if(bat && batMark) {
      const plane=new THREE.PlaneGeometry(.088,.027);
      const material=new THREE.MeshStandardMaterial({map:batMark,transparent:true,alphaTest:.12,roughness:.82,polygonOffset:true,polygonOffsetFactor:-2});
      owned.add(plane); owned.add(material);
      for(const sign of [1,-1]) {
        const mark=new THREE.Mesh(plane,material);
        mark.name='SH bat mark';
        mark.position.set(0,-.251,sign===1?.014:-.045);
        if(sign<0) mark.rotation.y=Math.PI;
        bat.add(mark);
      }
    }
    for(const side of sides) brandLegPad(mount('socket_pad_'+side,'kit-pads','pad_'+side),owned);
  } else if(role==='keeper') {
    for(const side of sides) {
      brandLegPad(mount('socket_pad_'+side,'kit-pads','keeper_pad_'+side),owned);
      mount('socket_glove_'+side,'kit-keeping-gloves','glove_'+side);
    }
  } else if(role==='umpire') head=mount('socket_helmet','kit-umpire-hat');
  else if(role==='fielder') head=mount('socket_helmet','kit-2027-player-cap');
  const modelQuaternion=model.getWorldQuaternion(new THREE.Quaternion());
  const boot=props['kit-cricket-boots'];
  if(boot) for(const side of sides) {
    const foot=model.getObjectByName('foot_'+side);
    if(!foot) continue;
    const rotation=foot.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(modelQuaternion);
    const object=boot.clone(true);
    const pivot=new THREE.Group();
    pivot.name='SH cricket boot '+side;
    pivot.quaternion.copy(rotation);
    pivot.add(object);
    foot.add(pivot);
  }
  return {head:!!head,boots:!!boot};
}

const defaultBatMark='/virtual-next/art/sh-jersey-logo.webp';
export async function createActors(scene,{
  women=true,format='test',teams=[],batting=0,motionBase='/virtual-next/motion/',batMark=defaultBatMark,
  loadGlb,detail=0,
}={}) {
  if(!scene?.isObject3D) throw new TypeError('A Three.js scene is required');
  const base=motionBase.replace(/\/?$/, '/');
  const loader=new GLTFLoader();
  const load=loadGlb || (url=>loader.loadAsync(url));
  const resource=new Set();
  const textures=new Map();
  const textureLoader=typeof document==='undefined' ? null : new THREE.TextureLoader();
  function texture(url) {
    if(!textureLoader || typeof url!=='string' || !/^\/(?!\/)[^?#]+(?:\?[^#]*)?$/.test(url)) return Promise.resolve(null);
    if(!textures.has(url)) textures.set(url,textureLoader.loadAsync(url).then(map=>{
      map.colorSpace=THREE.SRGBColorSpace;
      resource.add(map);
      return map;
    }).catch(()=>null));
    return textures.get(url);
  }
  function collect(gltf) {
    gltf.scene?.traverse(obj=>{
      if(obj.geometry) resource.add(obj.geometry);
      if(obj.isSkinnedMesh) resource.add(obj.skeleton);
      for(const material of [].concat(obj.material || [])) {
        resource.add(material);
        for(const value of Object.values(material)) if(value?.isTexture) resource.add(value);
      }
    });
    return gltf;
  }
  const motionFiles=[...new Set(Object.values(CRICKET_CLIPS))];
  const modelFile=women?'2027-female-fit.glb':'2027-male-fit.glb';
  const results = await Promise.allSettled([
    load(base+modelFile).then(collect),
    ...motionFiles.map(file=>load(base+file).then(collect)),
    ...propNames.map(file=>load(base+file+'.glb').then(collect)),
    texture(batMark),
  ]);
  function release() { for(const object of resource) object?.dispose?.(); resource.clear(); }
  const template=results[0].value?.scene;
  if(!template?.getObjectByName('body_lod0')?.isSkinnedMesh) {
    release();
    throw new Error('Licensed fitted cricket player could not load: '+modelFile,{cause:results[0].reason});
  }
  const clips=new Map();
  motionFiles.forEach((file,i)=>{
    for(const clip of results[i+1].value?.animations || []) {
      if(CRICKET_CLIPS[clip.name]===file) clips.set(clip.name,clip);
    }
  });
  if(!clips.has('Match_Attention') || !clips.has('Batting_Stance_Loop') || !clips.has('Keeper_Ready_Loop') || !clips.has('Umpire_Attention')) {
    release();
    throw new Error('Required cricket motion clips could not load');
  }
  const props=Object.fromEntries(propNames.map((file,i)=>[file,results[1+motionFiles.length+i].value?.scene]));
  const roles={};
  const cast=[];
  let disposed=false;
  let colourRevision=0;
  const batLogo=results.at(-1).value;
  for(const role of ['bowler','batter','runner','keeper','umpire','fielder']) {
    const root=new THREE.Group();
    root.name='Cricket '+role;
    const model=cloneSkeleton(template);
    model.traverse(obj=>{
      if(obj.isMesh) {
        obj.castShadow=true;
        obj.receiveShadow=true;
      }
      if(obj.isSkinnedMesh) {
        // The rest-pose bounds do not contain all athletic motions.
        obj.frustumCulled=false;
        resource.add(obj.skeleton);
      }
    });
    const high=model.getObjectByName('body_lod0'), mobile=model.getObjectByName('body_lod1')||high;
    const bodies=[...new Set([high,mobile])];
    for(const name of ['body_lod0','body_lod1','body_lod2']) {
      const piece=model.getObjectByName(name);
      if(piece)piece.visible=piece===(detail===1?mobile:high);
    }
    const gloves=model.getObjectByName('batting_hands');
    if(gloves) gloves.visible=batRoles.has(role);
    root.add(model);
    model.updateMatrixWorld(true);
    const {head,boots}=attachGear(model,role,props,batLogo,resource);
    const groom=groomFor(role,women,head);
    if(groom.band)addHeadband(model.getObjectByName('socket_helmet'),resource);
    const kit={shirt:{value:new THREE.Color()},pants:{value:new THREE.Color()},trim:{value:new THREE.Color()},crest:{value:blank},mark:{value:role==='umpire'?blank:batLogo||blank}};
    const fabric=fittedFabric(high,kit,role==='umpire');
    if(!boots) {
      // Keep the feet on the credited source body if the optional boot isn't available.
      const compile=fabric.onBeforeCompile;
      fabric.onBeforeCompile=shader=>{
        compile(shader);
        shader.fragmentShader=shader.fragmentShader.replace('if (rest.y < .092) discard;', '');
      };
      fabric.customProgramCacheKey=()=>'sh-theatre-broadcast-fabric-v2-no-boot';
    }
    resource.add(fabric);
    for(const mesh of bodies){
      const shape=tailoredGeometry(mesh.geometry,mesh.morphTargetDictionary?.JerseyFit);
      if(shape!==mesh.geometry){mesh.geometry=shape;resource.add(shape);}
      mesh.material=fabric;
      for(const [name,val] of [['JerseyFit',.52],['GloveClearance',batRoles.has(role)||role==='keeper'],['HeadwearFit',head],['Ponytail',groom.pony]]) {
        const i=mesh.morphTargetDictionary?.[name];
        if(i!==undefined)mesh.morphTargetInfluences[i]=Number(val);
      }
    }
    // Small posture / stature variety on generic avatars, not a claim about player identity.
    const fit=({bowler:[.982,1.024,1],keeper:[1.014,.985,1.015],batter:[.985,1.006,.984],runner:[1.014,.975,1.01],fielder:[.99,1.015,.99]})[role];
    if(fit)model.scale.set(...fit);
    const actor={root,model,kit,groom:groom.style,mixer:new THREE.AnimationMixer(model),action:null,high,mobile,close:detail!==1};
    roles[role]=actor;
    cast.push([role,actor]);
    scene.add(root);
  }
  roles.nonStriker=roles.runner;

  async function setTeams(next={}) {
    if(disposed) return;
    ({format=format,teams=teams,batting=batting}=next);
    const revision=++colourRevision;
    const battingIndex=batting===1 ? 1 : 0;
    await Promise.all(cast.map(async ([role,{kit}])=>{
      const team=teams?.[batRoles.has(role) ? battingIndex : 1-battingIndex] || {};
      const p=kitPalette(format,team,role);
      kit.shirt.value.set(p.shirt);
      kit.pants.value.set(p.pants);
      kit.trim.value.set(p.trim);
      kit.crest.value=blank;
      if(role==='umpire') return;
      const crest=await texture(team.crest);
      if(!disposed && revision===colourRevision) kit.crest.value=crest || blank;
    }));
  }
  function play(role,clip,options={}) {
    if(disposed) return null;
    const actor=roles[role], name=resolveClip(role,clip);
    const animation=clips.get(name);
    if(!actor || !animation) return null;
    const action=actor.mixer.clipAction(animation);
    // Keep every animation relative to the field placement, not vice versa.
    const loop=options.loop ?? /(?:_Loop|_Attention)$/.test(name);
    const speed=Number.isFinite(options.speed) && options.speed>0 ? options.speed : 1;
    const previous=actor.action;
    if(previous===action)previous.stop();
    else if(previous){if(actor.previous&&actor.previous!==action)actor.previous.stop();previous.fadeOut(.09);actor.previous=previous;}
    action.reset().setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
    action.clampWhenFinished=!loop;
    action.setEffectiveWeight(1).setEffectiveTimeScale(speed).play();
    if(previous&&previous!==action)action.fadeIn(.09);
    actor.action=action;
    actor.mixer.update(0);
    return {name,duration:animation.duration/speed};
  }
  const applying=setTeams();
  for(const [role] of cast) play(role,'idle');
  await applying;

  return {
    roles,play,setTeams,
    updateView(position){
      if(disposed||detail!==1||!position?.isVector3)return;
      for(const [,actor] of cast){
        if(actor.high===actor.mobile)continue;
        const {x,y,z}=actor.root.position;
        const high=presentationDetail(true,Math.hypot(position.x-x,position.y-y-1.24,position.z-z),actor.close)===1;
        if(high!==actor.close){actor.close=high;actor.high.visible=high;actor.mobile.visible=!high;}
      }
    },
    update(dt) {
      if(disposed || !Number.isFinite(dt) || dt<0) return;
      for(const [,actor] of cast) actor.mixer.update(dt);
    },
    dispose() {
      if(disposed) return;
      disposed=true;
      for(const [,actor] of cast) {
        actor.mixer.stopAllAction();
        actor.mixer.uncacheRoot(actor.model);
        actor.root.removeFromParent();
      }
      release();
    },
  };
}
