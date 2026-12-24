// Read-only, aggregate-only audit of an authorized sanitized canonical registry.
// Never exports names, phone/email keys, IDs, raw records, or photo information.
import { PLAYER_RE } from '../ids.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=v=>typeof v==='string'&&v.length>0&&v.trim()===v;
export function auditRegistryCounts(registry){
 const fields={registeredRows:null,canonicalVerified:null,canonicalPending:null,verifiedExternalLinkedPlayers:null,externalPlayerRows:null,verifiedExternalLinks:null,duplicatePublicIds:null,invalidPlayerRows:null,invalidPublicIndexEntries:null,ambiguousExternalKeys:null,invalidExternalRows:null,approvedAvatarCount:null};
 if(!record(registry)||!record(registry.players)||!record(registry.pub)||!Array.isArray(registry.ext))
  return {status:'UNKNOWN',...fields};
 const rows=Object.entries(registry.players),idCounts=new Map(),valid=new Map();
 for(const [,p] of rows){if(record(p)&&typeof p.public_player_id==='string'&&PLAYER_RE.test(p.public_player_id))idCounts.set(p.public_player_id,(idCounts.get(p.public_player_id)||0)+1);}
 const duplicatePublicIds=[...idCounts.values()].filter(n=>n>1).length;
 let invalidPlayerRows=0,canonicalVerified=0,canonicalPending=0,invalidPublicIndexEntries=0;
 for(const [internal,p] of rows){
  if(!record(p)||!exact(internal)||p.internal_player_id!==internal||typeof p.public_player_id!=='string'||!PLAYER_RE.test(p.public_player_id)||idCounts.get(p.public_player_id)!==1||!Object.hasOwn(registry.pub,p.public_player_id)||registry.pub[p.public_player_id]!==internal||!['verified','pending'].includes(p.verification_status)){
   invalidPlayerRows++;continue;
  }
  valid.set(internal,p.verification_status);
  if(p.verification_status==='verified')canonicalVerified++;else canonicalPending++;
 }
 for(const [pub,internal] of Object.entries(registry.pub)){
  if(!PLAYER_RE.test(pub))continue; // separate match IDs share this index
  const p=Object.hasOwn(registry.players,internal)?registry.players[internal]:null;
  if(!record(p)||p.public_player_id!==pub||p.internal_player_id!==internal||idCounts.get(pub)!==1)invalidPublicIndexEntries++;
 }
 const groups=new Map(),verifiedLinked=new Set();let externalPlayerRows=0,invalidExternalRows=0,verifiedExternalLinks=0,ambiguousExternalKeys=0;
 for(const e of registry.ext){
  if(!record(e)){invalidExternalRows++;continue;}
  if(e.entity_type!=='player')continue;
  externalPlayerRows++;
  if(!exact(e.source_provider)||!exact(e.external_source_id)||!exact(e.internal_entity_id)){invalidExternalRows++;continue;}
  const k=JSON.stringify([e.source_provider,e.external_source_id]),group=groups.get(k)||[];
  group.push(e.internal_entity_id);groups.set(k,group);
 }
 for(const group of groups.values()){
  if(group.length!==1){ambiguousExternalKeys++;continue;}
  const [internal]=group;
  if(!valid.has(internal)){invalidExternalRows++;continue;}
  if(valid.get(internal)==='verified'){verifiedExternalLinks++;verifiedLinked.add(internal);}
 }
 const status=invalidPlayerRows||duplicatePublicIds||invalidPublicIndexEntries||ambiguousExternalKeys||invalidExternalRows?'HOLD':'AUDITED_COUNTS_ONLY';
 return {status,registeredRows:rows.length,canonicalVerified,canonicalPending,verifiedExternalLinkedPlayers:verifiedLinked.size,externalPlayerRows,verifiedExternalLinks,duplicatePublicIds,invalidPlayerRows,invalidPublicIndexEntries,ambiguousExternalKeys,invalidExternalRows,approvedAvatarCount:null};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [input]=process.argv.slice(2);
 try{
  if(!input)throw new Error('A sanitized canonical idReg input is required');
  const result=auditRegistryCounts(JSON.parse(await fs.readFile(input,'utf8')));
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='AUDITED_COUNTS_ONLY')process.exitCode=1;
 }catch{console.error('Registry counts unavailable: provide an authorized sanitized idReg JSON object');process.exitCode=1;}
}
