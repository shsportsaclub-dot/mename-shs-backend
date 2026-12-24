// Append-only V5 primary avatar mapping. Caller must supply an authenticated
// existing mapping and records from the canonical resolver. No data discovery
// by filename, no implicit empty baseline, and no production writes.
import { PLAYER_RE } from '../ids.mjs';
export function appendManifestPlayers(baseline,players){
  if(baseline?.version!==5||!Number.isSafeInteger(baseline.sheets)||baseline.sheets<100||!Array.isArray(baseline.entries))
    throw new Error('Verified V5 baseline manifest required');
  if(!Array.isArray(players)) throw new Error('Verified players array required');
  const ids=new Set(),slots=new Set(); let high=-1;
  const entries=baseline.entries.map(e=>{
    if(!PLAYER_RE.test(e?.shPlayerId||'')||!Number.isSafeInteger(e.sheet)||e.sheet<1||e.sheet>baseline.sheets||e.sheet>Math.floor(Number.MAX_SAFE_INTEGER/16)||!Number.isInteger(e.cellIndex)||e.cellIndex<0||e.cellIndex>15)
      throw new Error('Invalid baseline entry');
    const slot=(e.sheet-1)*16+e.cellIndex;
    if(ids.has(e.shPlayerId)||slots.has(slot)) throw new Error('Duplicate baseline player or slot');
    ids.add(e.shPlayerId);slots.add(slot);high=Math.max(high,slot);
    return {...e};
  });
  for(const p of players){
    if(p?.status!=='VERIFIED_ID_ONLY'||!PLAYER_RE.test(p.shPlayerId||'')) throw new Error('Verified canonical player required');
    if(ids.has(p.shPlayerId)) continue;
    if(high>=Number.MAX_SAFE_INTEGER-1) throw new Error('Sheet capacity exceeded');
    const i=++high;
    entries.push({shPlayerId:p.shPlayerId,sheet:Math.floor(i/16)+1,cellIndex:i%16});
    ids.add(p.shPlayerId);
  }
  return {...baseline,sheets:Math.max(baseline.sheets,Math.floor(high/16)+1),entries};
}

// Creation is a separate owner-authorized operation, never an implicit empty
// legacy baseline. A trusted read-only DB projection returns only public IDs;
// store that live projection and the resulting mapping outside this public repo.
export function createNewBaseline(projection, approval) {
  if(approval?.mode!=='new-verified-baseline'||approval.legacyAssetsUnchanged!==true)
    throw new Error('Explicit new-baseline approval required');
  const p=projection;
  if(p?.source!=='sh-idreg-verified-projection-v1'||p.registryPresent!==true||p.integrityErrors!==0||
     !Array.isArray(p.shPlayerIds)||!p.shPlayerIds.length||p.verifiedExternalLinkedPlayers!==p.shPlayerIds.length||
     p.shPlayerIds.some(id=>typeof id!=='string'||!PLAYER_RE.test(id))||new Set(p.shPlayerIds).size!==p.shPlayerIds.length)
    throw new Error('Nonempty verified canonical projection required');
  return appendManifestPlayers({version:5,sheets:100,entries:[],baselineKind:'new-verified-baseline',
    legacyAssetsUnchanged:true,approvedAvatarCount:null}, [...p.shPlayerIds].sort().map(shPlayerId=>({shPlayerId,status:'VERIFIED_ID_ONLY'})));
}
