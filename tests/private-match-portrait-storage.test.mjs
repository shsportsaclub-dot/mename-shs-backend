import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {chmod,mkdir,mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const getWorker=async()=> (await import('../private-match-portrait-storage.mjs')).createPrivatePortraitWorker;
const scope='private-owner-proof';
const matchId='fixture-1';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const asset=assetId=>({assetId,approved:true,revision:'asset-r1'});
function chunk(type, bytes, pad) {
  const size=Math.ceil(bytes.length/4)*4;
  const result=Buffer.alloc(size+8,pad);
  result.writeUInt32LE(size,0);
  result.writeUInt32LE(type,4);
  bytes.copy(result,8);
  return result;
}
function glb(name, {external=false,empty=false}={}) {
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
async function fresh(t) {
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
        const bytes=glb(playerId);
        const sha256=digest(bytes);
        models.set(sha256,bytes);
        return {playerId,name:teamId+' '+i,number:i,numberVerified:true,
          portrait:{...asset(playerId+'-face'),playerId},physical:{playerId,heightVerified:true,heightCm:180,sourceRef:'bio'},
          model:{...asset(playerId+'-model'),scope,matchId,packetRevision:revision,teamId,playerId,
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

test('private fixture store hands all 22 pinned models to the existing handoff; reopens exact GLB in trusted process',async t=>{
  const create=await getWorker();
  const f=await fresh(t);
  const worker=create(f.config);
  const job=await worker.prepare(f.request);
  assert.equal(job.status,'ready_to_render');
  assert.deepEqual(job.coverage,{expected:22,ready:22});
  const row=job.handoff[0];
  const bytes=await worker.readModel(job,row.playerId);
  const expected=f.fixture.teams[0].xi[0].model;
  assert.deepEqual(bytes,f.models.get(expected.sha256));
  assert.notEqual(row.model.privateHandle,expected.sha256);
  assert.doesNotMatch(JSON.stringify(job),/\.glb|private-portrait-storage-/);
  assert.equal(await worker.readModel(structuredClone(job),row.playerId),null);
  assert.equal(await worker.readModel(job,'ykpnotinteam'),null);
});

test('fails closed without private configuration, exact fixture allowlist, signed owner, and current unexpired revision',async t=>{
  const create=await getWorker();
  const f=await fresh(t);
  for(const patch of [
    {manifestKeyHex:undefined},{ownerId:undefined},{allowedFixtureIds:[]},{privateDirectory:undefined},
    {allowedFixtureIds:['*']},
  ]) assert.throws(()=>create({...f.config,...patch}),/private portrait worker configuration/i);
  for(const patch of [{ownerId:'different-owner'},{allowedFixtureIds:['fixture-2']},{manifestKeyHex:'11'.repeat(32)}]) {
    const result=await create({...f.config,...patch}).prepare(f.request);
    assert.equal(result.status,'hold');
    assert.doesNotMatch(JSON.stringify(result),/private-portrait-storage-|signature|owner-id/i);
  }
  const worker=create(f.config);
  for(const r of [{...f.request,packetRevision:'old'},{...f.request,matchId:'../fixture-1'},{...f.request,scope:'public'}])
    assert.equal((await worker.prepare(r)).status,'hold');
  const org=f.envelope();
  await writeFile(f.manifestPath,org.replace(/"signature":"[^"]+"/,'"signature":"'+'00'.repeat(32)+'"'));
  assert.equal((await worker.prepare(f.request)).status,'hold');
  await f.writePacket({...f.packet,expiresAt:Date.now()-1});
  assert.equal((await worker.prepare(f.request)).status,'hold');
  await f.writePacket({...f.packet,scope:'public'});
  assert.equal((await worker.prepare(f.request)).status,'hold');
});

test('21/22 holds a changed, unsigned, unavailable, non-private, or externally referenced model',async t=>{
  const create=await getWorker();
  const f=await fresh(t);
  const worker=create(f.config);
  const row=f.fixture.teams[0].xi[0].model;
  const path=f.modelPath(row.sha256);
  const valid=f.models.get(row.sha256);
  async function held() {
    const job=await worker.prepare(f.request);
    assert.equal(job.status,'hold');
    assert.deepEqual(job.coverage,{expected:22,ready:21});
    assert.equal(Object.hasOwn(job,'handoff'),false);
  }
  const tampered=Buffer.from(valid);
  tampered[tampered.length-1]^=1;
  await writeFile(path,tampered);
  await held();
  await rm(path);
  await held();
  const otherGood=f.fixture.teams[0].xi[1].model.sha256;
  await symlink(f.modelPath(otherGood),path);
  await held();
  await rm(path);
  await writeFile(path,valid,{mode:0o644});
  await held();
  await chmod(path,0o600);
  for(const patch of [{approvedFor3d:false},{teamId:'away'},{packetRevision:'old'},{format:'jpg'},
    {matchId:'fixture-2'},{sha256:'../foo'}]) {
    const original={...row};
    Object.assign(row,patch);
    await f.writePacket();
    await held();
    Object.assign(row,original);
  }
  for(const invalid of [glb(row.playerId,{external:true}),glb(row.playerId,{empty:true}),Buffer.from('not an actual GLB')]) {
    row.sha256=digest(invalid);
    row.byteLength=invalid.length;
    await writeFile(f.modelPath(row.sha256),invalid,{mode:0o600});
    await f.writePacket();
    await held();
  }
});

test('an issued render job shares neither custody across workers nor bytes after a manifest revision or model replacement',async t=>{
  const create=await getWorker();
  const f=await fresh(t);
  const worker=create(f.config);
  const job=await worker.prepare(f.request);
  const row=f.fixture.teams[0].xi[0].model;
  assert.equal(await create(f.config).readModel(job,row.playerId),null);
  await writeFile(f.modelPath(row.sha256),glb('different model'));
  assert.equal(await worker.readModel(job,row.playerId),null);
  await writeFile(f.modelPath(row.sha256),f.models.get(row.sha256));
  await f.writePacket({...f.packet,expiresAt:f.packet.expiresAt+1000});
  assert.equal(await worker.readModel(job,row.playerId),null); // changed signed content, same revision
  await f.writePacket();
  f.fixture.revision='packet-r2';
  f.fixture.dataQc.revision='packet-r2';
  await f.writePacket();
  assert.equal(await worker.readModel(job,row.playerId),null);
});


test('private worker entry requires explicit deployment configuration, then reads a real configured test store',async t=>{
  const {privatePortraitWorkerFromEnvironment}=await import('../private-match-portrait-storage.mjs');
  const f=await fresh(t);
  assert.throws(()=>privatePortraitWorkerFromEnvironment({}),/private portrait worker configuration/i);
  const worker=privatePortraitWorkerFromEnvironment({
    SH_PRIVATE_PORTRAIT_DIR:f.config.privateDirectory,
    SH_PRIVATE_PORTRAIT_OWNER_ID:f.config.ownerId,
    SH_PRIVATE_PORTRAIT_MANIFEST_KEY:f.config.manifestKeyHex,
    SH_PRIVATE_PORTRAIT_FIXTURES:' fixture-1 , fixture-2 ',
  });
  assert.equal((await worker.prepare(f.request)).status,'ready_to_render');
  const req2={...f.request,matchId:'fixture-2'};
  assert.equal((await worker.prepare(req2)).status,'hold');
});
