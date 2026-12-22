import test from 'node:test';
import assert from 'node:assert/strict';
import {createIds} from '../ids.mjs';
import {resolvePlayerIdentity} from '../scripts/resolve-player-identities.mjs';
function fixture(){
 const db={}; const ids=createIds({db:()=>db,save:()=>{},now:()=>Date.UTC(2026,11,22)});
 const a=ids.allocPlayer({name:'Same Name',ref:'test-a',verified:true});
 const b=ids.allocPlayer({name:'Same Name',ref:'test-b',verified:true});
 const c=ids.allocPlayer({name:'Pending',ref:'test-c'});
 for(const [p,source,id] of [[a,'provider-a','1'],[b,'provider-a','2'],[a,'provider-b','9'],[c,'provider-a','3']]){
  ids.mapExternal({entity_type:'player',id:p.public_player_id,source_provider:source,external_source_id:id});
 }
 return {r:db.idReg,a,b,c};
}
test('same-name people are not merged; linked external providers reuse canonical IDs',()=>{
 const {r,a,b}=fixture();
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'1'}).shPlayerId,a.public_player_id);
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'2'}).shPlayerId,b.public_player_id);
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-b',externalId:'9'}).shPlayerId,a.public_player_id);
});
test('unknown, pending, or duplicate mapping fail closed without changing registry',()=>{
 const {r,a,b}=fixture(); const original=structuredClone(r);
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'999'}).status,'HOLD');
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'3'}).status,'HOLD');
 assert.equal(resolvePlayerIdentity(r,{name:'Same Name'}).status,'HOLD');
 assert.deepEqual(r,original);
 r.ext.push({...r.ext[0],internal_entity_id:b.internal_player_id});
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'1'}).reason,'ambiguous external mapping');
});
test('invalid public index linkage is not treated as verified',()=>{
 const {r,a,b}=fixture();r.pub[a.public_player_id]=b.internal_player_id;
 assert.equal(resolvePlayerIdentity(r,{provider:'provider-a',externalId:'1'}).status,'HOLD');
});
