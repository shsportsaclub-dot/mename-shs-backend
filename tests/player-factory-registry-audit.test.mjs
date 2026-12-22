import test from 'node:test';
import assert from 'node:assert/strict';
import {createIds} from '../ids.mjs';
import {auditRegistryCounts} from '../scripts/audit-player-identities.mjs';
function fixture(){
 const db={};const ids=createIds({db:()=>db,save:()=>{},now:()=>Date.UTC(2026,11,22)});
 const a=ids.allocPlayer({name:'PRIVATE_TEST_A',phone:'9999999999',verified:true});
 const b=ids.allocPlayer({name:'PRIVATE_TEST_B',ref:'b',verified:true});
 const c=ids.allocPlayer({name:'PRIVATE_TEST_C',ref:'c'});
 ids.allocMatch({sport:'cricket',ref:'match',date:'2026-12-22'});
 for(const [p,provider,ext] of [[a,'alpha','external-private-1'],[a,'beta','external-private-2'],[c,'alpha','external-private-3']]){
   ids.mapExternal({entity_type:'player',id:p.public_player_id,source_provider:provider,external_source_id:ext});
 }
 return {r:db.idReg,a,b,c};
}
test('counts verified canonical players and distinct verified linked players without leaking any identity data',()=>{
 const {r,a}=fixture(),before=structuredClone(r);
 const q=auditRegistryCounts(r);
 assert.equal(q.status,'AUDITED_COUNTS_ONLY');
 assert.equal(q.registeredRows,3);
 assert.equal(q.canonicalVerified,2);
 assert.equal(q.canonicalPending,1);
 assert.equal(q.verifiedExternalLinkedPlayers,1);
 assert.equal(q.externalPlayerRows,3);
 assert.equal(q.verifiedExternalLinks,2);
 const output=JSON.stringify(q);
 for(const secret of ['PRIVATE_TEST','9999999999','external-private',a.public_player_id,a.internal_player_id])assert.ok(!output.includes(secret));
 assert.deepEqual(r,before);
});
test('conflicting external IDs and malformed public indexes are detected without count inflation',()=>{
 const {r,a,b}=fixture();
 r.ext.push({...r.ext[0],internal_entity_id:b.internal_player_id});
 r.pub[b.public_player_id]=a.internal_player_id;
 r.players.bad={...r.players[a.internal_player_id],internal_player_id:'bad'};
 const q=auditRegistryCounts(r);
 assert.equal(q.status,'HOLD');
 assert.equal(q.duplicatePublicIds,1);
 assert.equal(q.ambiguousExternalKeys,1);
 assert.ok(q.invalidPlayerRows>0);
 assert.ok(q.canonicalVerified<2);
 assert.equal(q.verifiedExternalLinkedPlayers,0);
});
test('absent registry is UNKNOWN rather than zero and never claims a recovered avatar baseline',()=>{
 const q=auditRegistryCounts(null);
 assert.equal(q.status,'UNKNOWN');assert.equal(q.registeredRows,null);
 assert.equal(q.canonicalVerified,null);assert.equal(q.approvedAvatarCount,null);
});
