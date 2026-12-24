import test from 'node:test';
import assert from 'node:assert/strict';
import {appendManifestPlayers} from '../scripts/build-asset-manifest.mjs';
const id=i=>'SH-P-202612-'+String(i).padStart(6,'0');
const p=i=>({shPlayerId:id(i),status:'VERIFIED_ID_ONLY'});
const baseline=()=>({version:5,sheets:100,entries:Array.from({length:376},(_,i)=>({shPlayerId:id(i+1),sheet:Math.floor(i/16)+1,cellIndex:i%16}))});
test('376 preserved positions and new verified records append without sorting or renumbering',()=>{
 const before=baseline(), result=appendManifestPlayers(before,[p(377),p(378),p(3)]);
 assert.deepEqual(result.entries.slice(0,376),before.entries);
 assert.deepEqual(result.entries.slice(376),[{shPlayerId:id(377),sheet:24,cellIndex:8},{shPlayerId:id(378),sheet:24,cellIndex:9}]);
 assert.equal(before.entries.length,376);
});
test('no manifest reconstruction from unknowable baseline, and unknown or duplicate existing records fail closed',()=>{
 assert.throws(()=>appendManifestPlayers(null,[p(1)]),/baseline/i);
 assert.throws(()=>appendManifestPlayers(baseline(),[{...p(377),status:'HOLD'}]),/verified/i);
 const before=baseline();before.entries.push({...before.entries[0]});
 assert.throws(()=>appendManifestPlayers(before,[]),/duplicate/i);
});
test('new IDs start beyond last allocated slot, and capacity extends beyond 100',()=>{
 const b={version:5,sheets:100,entries:[{...p(1),sheet:100,cellIndex:15}]};
 const o=appendManifestPlayers(b,[p(2)]);
 assert.deepEqual(o.entries.at(-1),{shPlayerId:id(2),sheet:101,cellIndex:0});
 assert.equal(o.sheets,101);
});
