import {createHash,createHmac,randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const scope='private-owner-proof';
const matchId='fixture-1';
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const asset=assetId=>({assetId,approved:true,revision:'asset-r1'});
function chunk(type, bytes, pad) {
  const size=Math.ceil(bytes.length/4)*4;
  const result=Buffer.alloc(size+8,pad);
  result.writeUInt32LE(size,0);
  result.writeUInt32LE(type,4);
  bytes.copy(result,8);
  return result;
}
export function glb(name, {external=false,empty=false}={}) {
  const bin=Buffer.alloc(36);
  [0,0,0,1,0,0,0,1,0].forEach((x,i)=>bin.writeFloatLE(x,4*i));
  const json={asset:{version:'2.0',generator:name},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    buffers:[{byteLength:bin.length,...(external?{uri:'https://unapproved.invalid/points.bin'}:{})}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength:bin.length,target:34962}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}]};
  if (empty) json.scenes[0].nodes=[];
  const j=chunk(0x4e4f534a,Buffer.from(JSON.stringify(json)),32);
  const b=chunk(0x004e4942,bin,0);
  const out=Buffer.alloc(12+j.length+b.length);
  out.write('glTF',0,'ascii');
  out.writeUInt32LE(2,4);
  out.writeUInt32LE(out.length,8);
  j.copy(out,12);
  b.copy(out,12+j.length);
  return out;
}
export async function fresh(t,makeModel=glb) {
  const dir=await mkdtemp(join(tmpdir(),'sh-private-portrait-storage-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const ownerId='fixture-owner';
  const key=randomBytes(32).toString('hex');
  const modelPath=sha=>join(dir,'models',sha+'.glb');
  const manifestPath=join(dir,'fixtures',matchId,'current.json');
  await mkdir(join(dir,'models'),{mode:0o700});
  await mkdir(join(dir,'fixtures'),{mode:0o700});
  await mkdir(join(dir,'fixtures',matchId),{mode:0o700});
  const models=new Map();
  const mark=asset('owner-logo');
  const revision='packet-r1';
  const fixture={matchId,revision,dataQc:{decision:'pass',revision},ownerHelmetLogo:mark,
    teams:['home','away'].map(teamId=>({teamId,xiConfirmed:true,
      kit:{...asset(teamId+'-kit'),exactFixture:true,chest:{right:mark,left:asset(teamId+'-logo')}},
      xi:Array.from({length:11},(_,i)=>{
        const playerId='ykp'+teamId+i;
        const bytes=makeModel(playerId);
        const sha256=digest(bytes);
        models.set(sha256,bytes);
        return {playerId,name:teamId+' '+i,number:i,numberVerified:true,
          portrait:{...asset(playerId+'-face'),playerId},physical:{playerId,heightVerified:true,heightCm:180,sourceRef:'bio'},
          model:{...asset(playerId+'-model'),scope,matchId,packetRevision:revision,teamId,playerId,
            kitAssetId:teamId+'-kit',kitRevision:'asset-r1',
            format:'glb',visibility:'private',approvedFor3d:true,sha256,byteLength:bytes.length}};
      })}))};
  const packet={version:1,scope,ownerId,expiresAt:Date.now()+120000,fixture};
  const envelope=(payload=packet)=>{
    const b64=Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature=createHmac('sha256',Buffer.from(key,'hex')).update('SH-private-roster-v1\0').update(b64).digest('hex');
    return JSON.stringify({payload:b64,signature});
  };
  const writePacket=(value=packet)=>writeFile(manifestPath,envelope(value),{mode:0o600});
  await Promise.all([...models].map(([sha,bytes])=>writeFile(modelPath(sha),bytes,{mode:0o600})));
  await writePacket();
  const config={privateDirectory:dir,ownerId,manifestKeyHex:key,allowedFixtureIds:[matchId]};
  return {config,packet,fixture,models,modelPath,manifestPath,writePacket,envelope,
    request:{scope,matchId,packetRevision:revision}};
}

// Procedural, non-human identity stand-ins: one small skin-weighted block per
// bone. Unique model binaries and synthetic IDs are only stored in test temp.
export function syntheticRigGlb(marker) {
  const rows=[
    ['Hips',-1,[0,.88,0]],['Spine',0,[0,1.05,0]],['Spine2',1,[0,1.25,0]],['Head',2,[0,1.57,0]],
    ['LeftArm',2,[.2,1.22,0]],['LeftForeArm',4,[.34,1.07,0]],['LeftHand',5,[.47,.99,0]],
    ['RightArm',2,[-.2,1.22,0]],['RightForeArm',7,[-.34,1.07,0]],['RightHand',8,[-.47,.99,0]],
    ['LeftUpLeg',0,[.11,.82,0]],['LeftLeg',10,[.13,.49,0]],['LeftFoot',11,[.15,.12,0]],
    ['RightUpLeg',0,[-.11,.82,0]],['RightLeg',13,[-.13,.49,0]],['RightFoot',14,[-.15,.12,0]],
  ];
  const nodes=rows.map(([name,parent,world])=>({name,translation:world.map((x,i)=>x-(rows[parent]?.[2]?.[i]??0))}));
  rows.forEach(([,parent],i)=>{if(parent>=0) (nodes[parent].children??=[]).push(i);});
  nodes.push({mesh:0,skin:0});
  const box=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const tri=[0,3,2,0,2,1,4,5,6,4,6,7,0,4,7,0,7,3,1,2,6,1,6,5,0,1,5,0,5,4,3,7,6,3,6,2];
  const p=[],w=[],j=[],inv=[];
  for(const [joint,[name,,world]] of rows.entries()) {
    const size=name==='Head'?[.1,.13,.1]:[.085,.12,.065];
    for(const k of tri) {
      p.push(...box[k].map((v,i)=>world[i]+v*size[i]));
      j.push(joint,0,0,0);w.push(1,0,0,0);
    }
    inv.push(1,0,0,0,0,1,0,0,0,0,1,0,-world[0],-world[1],-world[2],1);
  }
  const floats=values=>Buffer.from(Float32Array.from(values).buffer);
  const parts=[floats(p),Buffer.from(j),floats(w),floats(inv)];
  let offset=0;
  const bin=Buffer.concat(parts);
  const json={asset:{version:'2.0',generator:'synthetic-'+marker},scene:0,scenes:[{nodes:[0,rows.length]}],nodes,
    meshes:[{primitives:[{attributes:{POSITION:0,JOINTS_0:1,WEIGHTS_0:2},material:0}]}],
    skins:[{joints:rows.map((_,i)=>i),skeleton:0,inverseBindMatrices:3}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[.72,.19,.08,1],metallicFactor:0},doubleSided:true}],
    buffers:[{byteLength:bin.length}],bufferViews:parts.map(part=>{
      const row={buffer:0,byteOffset:offset,byteLength:part.length};
      offset+=part.length;return row;
    }),
    accessors:[
      {bufferView:0,componentType:5126,count:p.length/3,type:'VEC3',min:[-.6,0,-.1],max:[.6,1.7,.1]},
      {bufferView:1,componentType:5121,count:j.length/4,type:'VEC4'},
      {bufferView:2,componentType:5126,count:w.length/4,type:'VEC4'},
      {bufferView:3,componentType:5126,count:rows.length,type:'MAT4'},
    ]};
  const body=[chunk(0x4e4f534a,Buffer.from(JSON.stringify(json)),32),chunk(0x004e4942,bin,0)];
  const header=Buffer.alloc(12);
  header.write('glTF',0,'ascii');header.writeUInt32LE(2,4);
  header.writeUInt32LE(12+body[0].length+body[1].length,8);
  return Buffer.concat([header,...body]);
}
