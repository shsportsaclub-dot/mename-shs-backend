// Read-only canonical identity bridge. Reuse db.idReg, never allocate IDs or
// merge people by name. Output excludes private registry keys and contacts.
import { PLAYER_RE } from '../ids.mjs';
export function resolvePlayerIdentity(registry, input) {
  const hold=reason=>({status:'HOLD',reason,shPlayerId:null});
  const provider=input?.provider,externalId=input?.externalId;
  if(typeof provider!=='string'||typeof externalId!=='string'||!provider||!externalId||provider.trim()!==provider||externalId.trim()!==externalId)
    return hold('exact provider and external ID required');
  if(!registry||!Array.isArray(registry.ext)||!registry.players||!registry.pub) return hold('canonical registry unavailable');
  const rows=registry.ext.filter(x=>x.entity_type==='player'&&x.source_provider===provider&&x.external_source_id===externalId);
  if(rows.length!==1) return hold(rows.length?'ambiguous external mapping':'external mapping not found');
  const internal=rows[0].internal_entity_id, p=Object.hasOwn(registry.players, internal)?registry.players[internal]:null;
  if(!p||p.internal_player_id!==internal||!PLAYER_RE.test(p.public_player_id||'')||registry.pub[p.public_player_id]!==internal)
    return hold('invalid canonical registry linkage');
  if(p.verification_status!=='verified') return hold('identity not verified');
  return {status:'VERIFIED_ID_ONLY',shPlayerId:p.public_player_id,provider,externalId};
}
