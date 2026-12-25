// Private worker bridge and import-only Three.js capture helper. Never route this
// module, model bytes or captures out of the isolated worker process.
const hold=reason=>({status:'hold',reason});
const cameraAngles=Object.freeze([['front',0],['three-quarter',Math.PI/4],['back',Math.PI]]);
const maxModelBytes=24*1024*1024;

export async function loadPrivatePortraitActor(worker,job,playerId,capture) {
  const row=job?.status==='ready_to_render' && Array.isArray(job.handoff) &&
    job.handoff.find(item=>item?.playerId===playerId);
  if (!row || typeof capture!=='function') return hold('private_model_unavailable');
  let bytes;
  try { bytes=await worker.readModel(job,playerId); } catch {
    return hold('private_model_unavailable');
  }
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>maxModelBytes)
    return hold('private_model_unavailable');
  const binding=Object.freeze({
    matchId:job.matchId,packetRevision:job.packetRevision,renderRunId:job.renderRunId,
    playerId:row.playerId,teamId:row.teamId,heightCm:row.heightCm,
    kitAssetId:row.kitAssetId,kitRevision:row.kitRevision,faceAssetId:row.faceAssetId,faceRevision:row.faceRevision,
    modelAssetId:row.model.assetId,modelRevision:row.model.assetRevision,modelFormat:row.model.format,
  });
  try {
    // Avoid forwarding unused bytes from a pooled Node Buffer or any storage handle.
    const observation=await capture(Uint8Array.from(bytes).buffer,binding);
    if (observation?.status!=='captured') return hold('private_rig_render_failed');
    const count=value=>Number.isSafeInteger(value)&&value>=0?value:undefined;
    const views=cameraAngles.map(([view])=>{
      const val=Array.isArray(observation.views)&&observation.views.find(row=>row?.view===view);
      return {view,drawnSkinnedMeshes:count(val?.drawnSkinnedMeshes)};
    });
    const output={status:'captured',binding,views};
    for (const k of ['bones','skinnedMeshes','materials','textureMaps','rigHeightCm']) output[k]=count(observation[k]);
    if (output.bones<16 || !output.skinnedMeshes || !output.materials || !output.rigHeightCm ||
        views.some(row=>!row.drawnSkinnedMeshes) || output.bones===undefined)
      return hold('private_rig_render_failed');
    return output;
  } catch {
    // Never forward renderer errors, which can contain local paths.
    return hold('private_rig_render_failed');
  }
}

function inspectSkin(scn,rig) {
  const b=rig.b;
  const targets=[b.hips,b.spine,b.chest,b.head,...b.armL,...b.armR,...b.legL,...b.legR];
  if (targets.length!==16 || new Set(targets).size!==16 || targets.some(bone=>bone?.isBone!==true))
    throw new Error('Incomplete full-body skeleton');
  const mapped=new Set();
  const targetSet=new Set(targets);
  const meshes=new Set();
  const materials=new Set();
  const textures=new Set();
  scn.traverse(o=>{
    if (!o.isMesh) return;
    for (const mat of [o.material].flat()) {
      if (!mat?.isMaterial) throw new Error('Missing visible material');
      materials.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    }
    if (!o.isSkinnedMesh) return; // e.g. a rigid cap or other gear parented to a bone
    const weight=o.geometry.getAttribute('skinWeight');
    const indices=o.geometry.getAttribute('skinIndex');
    if (!o.skeleton?.bones.length || !weight || !indices || weight.itemSize!==4 || indices.itemSize!==4 ||
        weight.count!==indices.count || weight.count!==o.geometry.getAttribute('position')?.count || weight.count===0)
      throw new Error('Missing skinned mesh bind data');
    meshes.add(o);
    for (let i=0;i<weight.count;i++) {
      let sum=0;
      for (let j=0;j<4;j++) {
        const w=weight.getComponent(i,j);
        const ix=indices.getComponent(i,j);
        if (!Number.isFinite(w)||w<0 || !Number.isInteger(ix) || ix<0 || ix>=o.skeleton.bones.length)
          throw new Error('Invalid skin influence');
        sum+=w;
        const bone=o.skeleton.bones[ix];
        if (w>0 && targetSet.has(bone)) mapped.add(bone);
      }
      if (sum<0.99 || sum>1.01) throw new Error('Unnormalized skin influence');
    }
  });
  if (mapped.size!==targets.length || !meshes.size) throw new Error('Incomplete skin coverage');
  return {meshes,materials,textures,bones:mapped.size};
}

function disposeAssets(roots) {
  const resources=new Set();
  const images=new Set();
  for (const root of roots) root?.traverse(o=>{
    if (o.geometry) resources.add(o.geometry);
    if (o.skeleton) resources.add(o.skeleton);
    for (const mat of [o.material].flat().filter(Boolean)) {
      resources.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) {
        resources.add(value);
        if (typeof value.image?.close==='function') images.add(value.image);
      }
    }
  });
  for (const resource of resources) resource.dispose?.();
  for (const image of images) image.close();
}

// Mount only in an isolated, network-disabled Three.js worker page. The existing
// app's rigFromGLTF callback supplies the animation-compatible skeleton mapping.
// GLTFLoader parses private bytes directly; no transport or URL routes are added.
export async function capturePrivateThreeRig({THREE,GLTFLoader,rigFromGLTF,renderer},bytes,heightCm,onView) {
  if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength>maxModelBytes ||
      typeof rigFromGLTF!=='function' || renderer?.isWebGLRenderer!==true ||
      !Number.isFinite(heightCm) || heightCm<120 || heightCm>240) throw new Error('Private renderer inputs required');

  const manager=new THREE.LoadingManager();
  let resourceFailure=false;
  manager.onError=()=>{resourceFailure=true;};
  manager.setURLModifier(url=>{
    // GLTFLoader creates local object URLs for embedded image bufferViews.
    if (typeof url==='string' && url.startsWith('blob:')) return url;
    resourceFailure=true;
    throw new Error('External model resource rejected');
  });
  const loader=new GLTFLoader(manager);
  let sceneAsset,target,rig;
  let importedScenes=[];
  const prevTarget=renderer.getRenderTarget();
  try {
    const imported=await loader.parseAsync(bytes,'');
    sceneAsset=imported.scene;
    importedScenes=imported.scenes??[sceneAsset];
    if (!sceneAsset?.isObject3D || resourceFailure) throw new Error('Incomplete GLB resources');
    rig=rigFromGLTF(sceneAsset,heightCm/100);
    const {meshes,materials,textures,bones}=inspectSkin(sceneAsset,rig);

    const shotScene=new THREE.Scene();
    shotScene.background=new THREE.Color(0x25262a);
    shotScene.add(rig.root,new THREE.HemisphereLight(0xffffff,0x737887,2.2));
    const sun=new THREE.DirectionalLight(0xffffff,2.4);
    sun.position.set(2,4,3);
    shotScene.add(sun);
    rig.root.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(rig.root,true);
    const center=bounds.getCenter(new THREE.Vector3());
    const height=bounds.max.y-bounds.min.y;
    if (!Number.isFinite(height) || Math.abs(height-heightCm/100)>0.035)
      throw new Error('Rig bounds disagree with calibrated height');
    const reach=Math.max(height*0.62,bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
    const camera=new THREE.OrthographicCamera(-reach,reach,reach, -reach,0.01,20);
    camera.up.set(0,1,0);
    const shoulder=rig.b.armL[0].getWorldPosition(new THREE.Vector3());
    const hips=rig.b.hips.getWorldPosition(new THREE.Vector3());
    const front=shoulder.sub(hips).cross(new THREE.Vector3(0,1,0));
    const facing=Math.atan2(front.x,front.z);
    target=new THREE.WebGLRenderTarget(384,384);
    renderer.setRenderTarget(target);
    const views=[];
    const seen=new Set();
    const hooks=new Map();
    for (const mesh of meshes) {
      const previous=mesh.onAfterRender;
      hooks.set(mesh,previous);
      mesh.onAfterRender=function(...args){ seen.add(this);previous?.apply(this,args); };
    }
    try {
      for (const [view,angle] of cameraAngles) {
        seen.clear();
        camera.position.copy(center).add(new THREE.Vector3(4*Math.sin(facing+angle),0,4*Math.cos(facing+angle)));
        camera.lookAt(center);
        renderer.clear();
        renderer.render(shotScene,camera);
        if (!seen.size) throw new Error('No skinned body drawn');
        views.push({view,drawnSkinnedMeshes:seen.size});
        await onView?.({view,renderer,target});
      }
    } finally {
      for (const [mesh,hook] of hooks) mesh.onAfterRender=hook;
    }
    return {status:'captured',rigHeightCm:Math.round(height*100),bones,skinnedMeshes:meshes.size,
      materials:materials.size,textureMaps:textures.size,views};
  } finally {
    renderer.setRenderTarget(prevTarget);
    target?.dispose();
    rig?.root.removeFromParent();
    disposeAssets(importedScenes);
  }
}
