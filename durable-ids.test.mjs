import test from 'node:test';
import assert from 'node:assert/strict';
import { createIds } from './ids.mjs';

const initial = () => {
  const obj = {};
  createIds({db:()=>obj,save:()=>true,now:()=>Date.UTC(2026,11,23)}).allocPlayer({ref:'legacy',name:'Legacy'});
  return obj;
};
test('legacy whole-snapshot save erases independently committed IDs (reproduced)',()=>{
  let remote = initial();
  const stale = structuredClone(remote);
  createIds({db:()=>remote,save:()=>true,now:()=>Date.UTC(2026,11,23)}).allocPlayer({ref:'new',name:'New'});
  assert.equal(Object.keys(remote.idReg.players).length,2);
  stale.unrelated = 'updated';
  remote = structuredClone(stale);
  assert.equal(Object.keys(remote.idReg.players).length,1);
});

const time=()=>Date.UTC(2026,11,23);
async function fixture(){
  const {createDurableIds}=await import('./durable-ids.mjs');
  // Mimics a PostgreSQL text compare-and-swap row; a conflicting writer gets no RETURNING row.
  const rows=new Map([['db',JSON.stringify(initial())]]);
  let fail=false;
  const query=async (sql,args)=>{
    if(fail)throw new Error('unavailable');
    if(sql.startsWith('SELECT')) {const v=rows.get(args[0]);return {rows:v!==undefined?[{v}]:[]};}
    if(sql.startsWith('UPDATE')){const [key,old,next]=args;if(rows.get(key)!==old)return {rows:[]};rows.set(key,next);return {rows:[{v:next}]};}
    throw Error('unexpected SQL');
  };
  const init = JSON.parse(rows.get('db')).idReg;
  rows.set('sh-id-registry-v1',JSON.stringify(init));
  return {rows,fail:()=>{fail=true},a:createDurableIds({query,now:time}),b:createDurableIds({query,now:time})};
}
test('independent stale account snapshot cannot erase durable ID',async()=>{
 const {rows,a,b}=await fixture(), old=rows.get('db');
 const p=await a.allocPlayer({ref:'new',name:'New'});
 rows.set('db',old);
 assert.equal((await b.lookup(p.public_player_id)).player_name,'New');
});
test('concurrent allocation uses unique sequences and retains both rows',async()=>{
 const {a,b}=await fixture();
 const [p,q]=await Promise.all([a.allocPlayer({ref:'a'}),b.allocPlayer({ref:'b'})]);
 assert.notEqual(p.public_player_id,q.public_player_id);
 assert.equal((await a.lookup(q.public_player_id)).public_player_id,q.public_player_id);
});
test('concurrent same identity returns same permanent id and external mapping survives',async()=>{
 const {a,b}=await fixture();
 const [p,q]=await Promise.all([a.allocPlayer({ref:'same'}),b.allocPlayer({ref:'same'})]);
 assert.equal(p.public_player_id,q.public_player_id);
 await a.mapExternal({entity_type:'player',id:p.public_player_id,source_provider:'example',external_source_id:'1'});
 assert.equal((await b.lookup(p.public_player_id)).external.length,1);
});
test('database unavailable cannot report successful issuance',async()=>{
 const {a,fail}=await fixture();fail();
 await assert.rejects(a.allocPlayer({ref:'new'}),/unavailable/);
});

test('missing authoritative database row fails closed',async()=>{
 const {a,rows}=await fixture();rows.delete('sh-id-registry-v1');
 await assert.rejects(a.allocPlayer({ref:'new'}),/not initialized/);
 await assert.rejects(a.lookup('SH-P-202612-000001'),/not initialized/);
});
test('conflicting external link never remaps owner',async()=>{
 const {a,b}=await fixture();
 const p=await a.allocPlayer({ref:'p'}),q=await b.allocPlayer({ref:'q'});
 const link={entity_type:'player',id:p.public_player_id,source_provider:'official',external_source_id:'42'};
 await a.mapExternal(link);
 await assert.rejects(b.mapExternal({...link,id:q.public_player_id}),/already belongs/);
 assert.equal((await b.lookup(p.public_player_id)).external.length,1);
});
test('match allocation stays permanent and unique across writers',async()=>{
 const {a,b}=await fixture();
 const [p,q]=await Promise.all([a.allocMatch({ref:'m'}),b.allocMatch({ref:'n'})]);
 assert.notEqual(p.public_match_id,q.public_match_id);
 assert.equal((await b.allocMatch({ref:'m'})).public_match_id,p.public_match_id);
});
test('cutover hold serves old lookup but blocks allocation until row exists', async()=>{
 const {rows}=await fixture();
 const {createDurableIds}=await import('./durable-ids.mjs');
 const raw=rows.get('sh-id-registry-v1'), legacy=JSON.parse(raw);
 rows.delete('sh-id-registry-v1');
 const query=async (sql,args)=>{
  if(sql.startsWith('SELECT')) return {rows:rows.has(args[0])?[{v:rows.get(args[0])}]:[]};
  const [k,old,next]=args;if(rows.get(k)!==old)return{rows:[]};rows.set(k,next);return {rows:[{v:next}]};
 };
 const legacyIds=createIds({db:()=>({idReg:legacy}),save(){throw Error('legacy must not write')}});
 const a=createDurableIds({query,now:time,lookupWhileUninitialized:legacyIds.lookup});
 const existing=Object.values(legacy.players)[0];
 assert.equal((await a.lookup(existing.public_player_id)).public_player_id,existing.public_player_id);
 await assert.rejects(a.allocPlayer({ref:'new'}),/not initialized/);
 rows.set('sh-id-registry-v1',raw);
 const newId=await a.allocPlayer({ref:'new'});
 assert.ok(await a.lookup(newId.public_player_id));
});
