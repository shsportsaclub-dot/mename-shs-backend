import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open,realpath} from 'node:fs/promises';
import {dirname,isAbsolute,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {approved,matchIdValid,revision,SCOPE,token} from './private-match-portrait-gate.mjs';
import {preparePrivateMatchHandoff} from './private-match-portrait-handoff.mjs';

const manifestLimit=512*1024;
const modelLimit=24*1024*1024;
const modelJsonLimit=1024*1024;
const maxManifestLifetime=24*60*60*1000;
const repo=dirname(fileURLToPath(import.meta.url));
const utf8=new TextDecoder('utf-8',{fatal:true});
const hex256=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const unsafe=()=>new Error('Private portrait input unavailable');

function requirePrivateMetadata(stat) {
  if ((stat.mode&0o077)!==0 || stat.uid!==process.getuid()) throw unsafe();
}
async function requirePrivateDirectory(path) {
  if (await realpath(path)!==path) throw unsafe();
  const stat=await lstat(path);
  requirePrivateMetadata(stat);
  if (!stat.isDirectory()) throw unsafe();
}
async function readPrivateFile(path, limit) {
  const fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try {
    const stat=await fd.stat();
    requirePrivateMetadata(stat);
    if (!stat.isFile() || stat.nlink!==1 || stat.size<1 || stat.size>limit) throw unsafe();
    const bytes=Buffer.alloc(stat.size);
    for (let offset=0;offset<bytes.length;) {
      const {bytesRead}=await fd.read(bytes,offset,bytes.length-offset,null);
      if (!bytesRead) throw unsafe();
      offset+=bytesRead;
    }
    if ((await fd.read(Buffer.alloc(1),0,1,null)).bytesRead) throw unsafe();
    return bytes;
  } finally {
    await fd.close();
  }
}

function verifyGlb(bytes) {
  if (bytes.length<28 || bytes.readUInt32LE(0)!==0x46546c67 ||
      bytes.readUInt32LE(4)!==2 || bytes.readUInt32LE(8)!==bytes.length) throw unsafe();
  const jsonLength=bytes.readUInt32LE(12);
  const binHeader=20+jsonLength;
  if (jsonLength===0 || jsonLength%4!==0 || jsonLength>modelJsonLimit ||
      binHeader+8>bytes.length || bytes.readUInt32LE(16)!==0x4e4f534a) throw unsafe();
  const binLength=bytes.readUInt32LE(binHeader);
  if (binLength===0 || binLength%4!==0 || binHeader+8+binLength!==bytes.length ||
      bytes.readUInt32LE(binHeader+4)!==0x004e4942) throw unsafe();
  const gltf=JSON.parse(utf8.decode(bytes.subarray(20,binHeader)));
  const declared=gltf?.buffers?.[0]?.byteLength;
  if (gltf?.asset?.version!=='2.0' || !Array.isArray(gltf.meshes) || gltf.meshes.length===0 ||
      !Array.isArray(gltf.nodes) || gltf.nodes.length===0 ||
      !Array.isArray(gltf.scenes) || gltf.scenes.length===0 ||
      !Array.isArray(gltf.buffers) || gltf.buffers.length!==1 ||
      !Number.isSafeInteger(declared) || declared<=0 || declared>binLength || binLength-declared>3) throw unsafe();

  const sceneNodes=gltf.scenes[gltf.scene??0]?.nodes;
  if (!Array.isArray(sceneNodes) || !Array.isArray(gltf.accessors)) throw unsafe();
  const nodes=[...sceneNodes];
  const seen=new Set();
  let hasMesh=false;
  while (nodes.length) {
    const i=nodes.pop();
    if (!Number.isSafeInteger(i) || i<0 || i>=gltf.nodes.length || seen.has(i)) throw unsafe();
    seen.add(i);
    const node=gltf.nodes[i];
    if (!node || typeof node!=='object') throw unsafe();
    if (node.children!==undefined) {
      if (!Array.isArray(node.children)) throw unsafe();
      for (const child of node.children) nodes.push(child);
    }
    if (node.mesh!==undefined) {
      const primitives=gltf.meshes[node.mesh]?.primitives;
      if (!Number.isSafeInteger(node.mesh) || !Array.isArray(primitives) || primitives.length===0) throw unsafe();
      for (const primitive of primitives) {
        const position=primitive?.attributes?.POSITION;
        const points=gltf.accessors[position];
        if (Number.isSafeInteger(position) && points?.type==='VEC3' &&
            Number.isSafeInteger(points.count) && points.count>0) hasMesh=true;
      }
    }
  }
  if (!hasMesh) throw unsafe();

  // The worker never allows a GLB to trigger external (or data-URI) loads.
  const stack=[gltf];
  while (stack.length) {
    const item=stack.pop();
    if (item===null || typeof item!=='object') continue;
    for (const [key,value] of Object.entries(item)) {
      if (key.toLowerCase()==='uri') throw unsafe();
      if (value!==null && typeof value==='object') stack.push(value);
    }
  }
}

/**
 * Server/worker process only. Call at private worker boot with deployment-owned
 * config and use the returned capability only in trusted jobs, never an HTTP
 * handler. No principal, file path, or signing key comes from the job request.
 */
export function createPrivatePortraitWorker({privateDirectory,ownerId,manifestKeyHex,allowedFixtureIds}={}) {
  if (typeof privateDirectory!=='string' || !isAbsolute(privateDirectory) ||
      !token(ownerId) || !hex256(manifestKeyHex) || !Array.isArray(allowedFixtureIds) ||
      allowedFixtureIds.length===0 || !allowedFixtureIds.every(matchIdValid) ||
      typeof process.getuid!=='function' || typeof constants.O_NOFOLLOW!=='number')
    throw new Error('Invalid private portrait worker configuration');
  const root=resolve(privateDirectory);
  if (root===repo || root.startsWith(repo+sep)) throw new Error('Invalid private portrait worker configuration');

  const allowed=new Set(allowedFixtureIds);
  const key=Buffer.from(manifestKeyHex,'hex');
  const principal=Object.freeze({ownerId});
  const jobs=new WeakMap();
  const hmac=(domain,value)=>createHmac('sha256',key).update(domain+'\0').update(value).digest();

  async function currentPacket(matchId) {
    if (!allowed.has(matchId)) throw unsafe();
    const fixtures=join(root,'fixtures');
    const directory=join(fixtures,matchId);
    // Private writable parents are controlled by the worker operator only.
    for (const path of [root,fixtures,directory]) await requirePrivateDirectory(path);
    const envelope=JSON.parse(utf8.decode(await readPrivateFile(join(directory,'current.json'),manifestLimit)));
    const {payload,signature}=envelope??{};
    if (typeof payload!=='string' || !/^[A-Za-z0-9_-]+$/.test(payload) || !hex256(signature) ||
        !timingSafeEqual(hmac('SH-private-roster-v1',payload),Buffer.from(signature,'hex'))) throw unsafe();
    const packet=JSON.parse(utf8.decode(Buffer.from(payload,'base64url')));
    const now=Date.now();
    if (packet?.version!==1 || packet.scope!==SCOPE || packet.ownerId!==ownerId ||
        !Number.isSafeInteger(packet.expiresAt) || packet.expiresAt<=now || packet.expiresAt>now+maxManifestLifetime ||
        packet.fixture?.matchId!==matchId) throw unsafe();
    return {fixture:packet.fixture,seal:signature};
  }

  async function openPinnedModel(fixture,pin) {
    if (fixture?.matchId!==pin.matchId || fixture.revision!==pin.packetRevision ||
        fixture.dataQc?.decision!=='pass' || fixture.dataQc.revision!==pin.packetRevision) throw unsafe();
    const team=fixture.teams.find(t=>t.teamId===pin.teamId);
    const player=team?.xiConfirmed===true&&team.xi.find(p=>p.playerId===pin.playerId);
    const model=player?.model;
    if (!approved(model) || model.scope!==SCOPE || model.approvedFor3d!==true ||
        model.format!=='glb' || model.visibility!=='private' ||
        model.matchId!==pin.matchId || model.packetRevision!==pin.packetRevision ||
        model.teamId!==pin.teamId || model.playerId!==pin.playerId ||
        model.kitAssetId!==team.kit?.assetId || model.kitRevision!==team.kit?.revision ||
        model.assetId!==pin.assetId || model.revision!==pin.assetRevision ||
        !hex256(model.sha256) || !Number.isSafeInteger(model.byteLength) ||
        model.byteLength<=0 || model.byteLength>modelLimit) throw unsafe();

    const directory=join(root,'models');
    await requirePrivateDirectory(directory);
    const bytes=await readPrivateFile(join(directory,model.sha256+'.glb'),model.byteLength);
    if (bytes.length!==model.byteLength ||
        createHash('sha256').update(bytes).digest('hex')!==model.sha256) throw unsafe();
    verifyGlb(bytes);
    return {bytes,handle:hmac('SH-private-model-handle-v1',model.sha256).toString('hex')};
  }

  async function prepare(request) {
    let seal;
    // One signed snapshot throughout this selection. A new signature, even
    // at the same revision number, invalidates in-flight handles.
    const readApproved=async matchId=>{
      const current=await currentPacket(matchId);
      if (seal!==undefined && current.seal!==seal) throw unsafe();
      seal=current.seal;
      return current.fixture;
    };
    const authorizeOwner=ctx=>ctx?.principal===principal && allowed.has(ctx.matchId);
    const ports={
      authorizeOwner,
      readCurrentApprovedFixture:async ctx=>{
        if (!authorizeOwner(ctx)) throw unsafe();
        return readApproved(ctx.matchId);
      },
      loadApprovedModel:async (pin,ctx)=>{
        if (!authorizeOwner(ctx) || ctx.matchId!==pin.matchId) throw unsafe();
        const {handle}=await openPinnedModel(await readApproved(ctx.matchId),pin);
        return {...pin,approvedFor3d:true,available:true,visibility:'private',format:'glb',privateHandle:handle};
      },
    };
    const job=await preparePrivateMatchHandoff(request,principal,ports);
    if (job.status==='ready_to_render') jobs.set(job,readApproved);
    return job;
  }

  async function readModel(job,playerId) {
    // Only accept a job issued by this process and an exact confirmed XI player.
    const readApproved=jobs.get(job);
    const row=readApproved && job.handoff.find(item=>item.playerId===playerId);
    if (!row) return null;
    try {
      const {bytes,handle}=await openPinnedModel(await readApproved(job.matchId),row.model);
      if (handle!==row.model.privateHandle) return null;
      await readApproved(job.matchId);
      return bytes;
    } catch {
      return null;
    }
  }
  return Object.freeze({prepare,readModel});
}

// Explicit entry for a private worker; this module is not loaded by server.js.
export function privatePortraitWorkerFromEnvironment(env=process.env) {
  return createPrivatePortraitWorker({
    privateDirectory:env.SH_PRIVATE_PORTRAIT_DIR,
    ownerId:env.SH_PRIVATE_PORTRAIT_OWNER_ID,
    manifestKeyHex:env.SH_PRIVATE_PORTRAIT_MANIFEST_KEY,
    allowedFixtureIds:typeof env.SH_PRIVATE_PORTRAIT_FIXTURES==='string'
      ? env.SH_PRIVATE_PORTRAIT_FIXTURES.split(',').map(id=>id.trim()) : undefined,
  });
}
