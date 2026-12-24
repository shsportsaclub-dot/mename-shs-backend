import test from 'node:test';
import assert from 'node:assert/strict';
import * as manifest from '../scripts/build-asset-manifest.mjs';
const createNewBaseline=(...args)=>{assert.equal(typeof manifest.createNewBaseline,'function');return manifest.createNewBaseline(...args);};
const id=i=>'SH-P-202612-'+String(i).padStart(6,'0');
const project=ids=>({source:'sh-idreg-verified-projection-v1',registryPresent:true,integrityErrors:0,verifiedExternalLinkedPlayers:ids.length,shPlayerIds:ids});
const approval={mode:'new-verified-baseline',legacyAssetsUnchanged:true};
test('new baseline is explicitly separate, sorted, and never implies avatar approval',()=>{
 const a=project([id(17),...Array.from({length:16},(_,i)=>id(i+1))]);
 const m=createNewBaseline(a,approval);
 assert.equal(m.baselineKind,'new-verified-baseline');
 assert.equal(m.sheets,100);
 assert.equal(m.entries.length,17);
 assert.deepEqual(m.entries.at(-1),{shPlayerId:id(17),sheet:2,cellIndex:0});
 assert.equal(m.approvedAvatarCount,null);
 assert.equal(m.legacyAssetsUnchanged,true);
 assert.deepEqual(a.shPlayerIds[0],id(17));
});
test('new baseline rejects absent/pending, unapproved, inconsistent or duplicate projection',()=>{
 for(const [p,a] of [[project([id(1)]),null],[project([]),approval],[{...project([id(1)]),registryPresent:false},approval],[{...project([id(1)]),integrityErrors:1},approval],[{...project([id(1)]),verifiedExternalLinkedPlayers:2},approval],[project([id(1),id(1)]),approval],[project(['ykpabc']),approval]])
  assert.throws(()=>createNewBaseline(p,a));
});
