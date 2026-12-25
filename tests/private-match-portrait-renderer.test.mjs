import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPrivatePortraitActor} from '../private-match-portrait-renderer.mjs';

const row={playerId:'ykptestplayer',teamId:'synthetic-home',heightCm:176,kitAssetId:'kit-test',
  kitRevision:'k1',faceAssetId:'face-test',faceRevision:'f1',model:{
    format:'glb',assetId:'model-test',assetRevision:'m1',privateHandle:'never-cross-render-bridge',
  }};
const job={status:'ready_to_render',matchId:'fixture-test',packetRevision:'r1',renderRunId:'synthetic-run',handoff:[row]};

test('passes only worker-reopened exact actor bytes and pinned metadata to a trusted renderer',async()=>{
  const source=Buffer.from('byte payload from trusted store');
  const calls=[];
  const facts=await loadPrivatePortraitActor({readModel:async (...args)=>{calls.push(args);return source;}},job,row.playerId,
    async (bytes,binding)=>{
      assert.deepEqual(Buffer.from(bytes),source);
      assert.notEqual(bytes,source.buffer);
      assert.deepEqual(binding,{matchId:'fixture-test',packetRevision:'r1',renderRunId:'synthetic-run',
        playerId:row.playerId,teamId:row.teamId,heightCm:176,kitAssetId:'kit-test',kitRevision:'k1',
        faceAssetId:'face-test',faceRevision:'f1',modelAssetId:'model-test',modelRevision:'m1',modelFormat:'glb'});
      assert.doesNotMatch(JSON.stringify(binding),/never-cross-render-bridge/);
      return {status:'captured',bones:16,skinnedMeshes:1,materials:2,textureMaps:2,rigHeightCm:176,
        views:['front','three-quarter','back'].map(view=>({view,drawnSkinnedMeshes:1})),privatePath:'/private/example'};
    });
  assert.deepEqual(calls,[[job,row.playerId]]);
  assert.equal(facts.status,'captured');
  assert.equal(facts.rigHeightCm,176);
  assert.equal(facts.views.length,3);
  assert.doesNotMatch(JSON.stringify(facts),/privatePath|never-cross-render-bridge/);
});
test('fails closed with no generic substitution, invalid custody, unset decoder or resolved model failure',async()=>{
  let called=0;
  const renderer=async()=>{called++;throw Error('sensitive-path');};
  const nullRead={readModel:async()=>null};
  for(const [worker,req,id,fn] of [
    [nullRead,job,row.playerId,renderer],
    [nullRead,{...job,status:'hold'},row.playerId,renderer],
    [nullRead,job,'ykpunknown',renderer],
    [nullRead,{...job,handoff:null},row.playerId,renderer],
    [{readModel:async()=>{throw Error('sensitive-path');}},job,row.playerId,renderer],
    [{readModel:async()=>Buffer.from([1])},job,row.playerId,undefined],
  ]) assert.deepEqual(await loadPrivatePortraitActor(worker,req,id,fn),{status:'hold',reason:'private_model_unavailable'});
  assert.equal(called,0);
  assert.deepEqual(await loadPrivatePortraitActor({readModel:async()=>Buffer.from([1])},job,row.playerId,renderer),
    {status:'hold',reason:'private_rig_render_failed'});
  assert.equal(called,1);
  assert.deepEqual(await loadPrivatePortraitActor({readModel:async()=>Buffer.from([1])},job,row.playerId,
    async()=>({status:'private_match_approved'})),{status:'hold',reason:'private_rig_render_failed'});
});
