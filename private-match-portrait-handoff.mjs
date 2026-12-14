import {
  approved, inspectConfirmedPortraitRoster, matchIdValid, revision, SCOPE, token,
} from './private-match-portrait-gate.mjs';

const expected=22;
const hold=(reasons,rows=[])=>({status:'hold',coverage:{
  expected,ready:rows.filter(row=>row.status==='ready').length,
},rows,reasons});
const pinnedModelFields=['matchId','packetRevision','teamId','playerId','assetId','assetRevision'];

function bindModel(receipt, pin) {
  if (receipt?.approvedFor3d!==true || receipt.available!==true || receipt.visibility!=='private' ||
      receipt.format!=='glb' || !token(receipt.privateHandle) || receipt.privateHandle.includes('.') ||
      pinnedModelFields.some(field=>receipt[field]!==pin[field])) return null;
  return Object.freeze({...pin,format:'glb',privateHandle:receipt.privateHandle});
}

function repeatedKeysByPlayer(entries, keyFor) {
  const grouped=new Map();
  for (const [playerId,entry] of entries) {
    const key=keyFor(entry);
    const players=grouped.get(key)??[];
    players.push(playerId);
    grouped.set(key,players);
  }
  return new Set([...grouped.values()].filter(group=>group.length>1).flat());
}

// Server/worker only. The principal is obtained from an authenticated private
// session, never from the request. Ports are trusted storage/auth capabilities.
// Storage must return only the current packet. New revisions are mandatory when
// any approved contents change, and the worker must recheck a handle at use.
export async function preparePrivateMatchHandoff(request, principal, ports) {
  if (request?.scope!==SCOPE || !matchIdValid(request?.matchId) || !revision(request?.packetRevision))
    return hold(['private_fixture_revision_required']);
  const {matchId,packetRevision}=request;
  const selection=Object.freeze({scope:SCOPE,matchId,packetRevision});
  const context=Object.freeze({principal,matchId});
  let inspected;
  try {
    if (await ports.authorizeOwner(context)!==true) return hold(['private_owner_required']);
    inspected=inspectConfirmedPortraitRoster(selection,await ports.readCurrentApprovedFixture(context));
  } catch {
    return hold(['private_manifest_unavailable']);
  }
  if (!inspected.rows) return hold(inspected.reasons);

  const rows=[];
  const resolved=new Map();
  const repeatedAssets=repeatedKeysByPlayer(inspected.rows
    .filter(row=>approved(row.model)).map(row=>[row.playerId,row.model]),
    model=>JSON.stringify([model.assetId,model.revision]));
  for (const {playerId,teamId,actor,model,reasons} of inspected.rows) {
    const row={playerId,teamId};
    if (!actor) {rows.push({...row,status:'hold',reasons});continue;}
    if (repeatedAssets.has(playerId)) {
      rows.push({...row,status:'hold',reasons:['player_model_asset_reused']});
      continue;
    }
    if (!approved(model)) {rows.push({...row,status:'hold',reasons:['approved_player_model_required']});continue;}
    const pin=Object.freeze({matchId,packetRevision,teamId,playerId,assetId:model.assetId,assetRevision:model.revision});
    let binding=null;
    try {
      binding=bindModel(await ports.loadApprovedModel(pin,context),pin);
    } catch {
      // Never expose resolver errors, which may carry storage paths or tokens.
    }
    if (!binding) {rows.push({...row,status:'hold',reasons:['exact_private_model_unavailable']});continue;}
    rows.push({...row,status:'ready'});
    resolved.set(playerId,Object.freeze({...actor,model:binding}));
  }

  // Reject the whole selection if authentication, approval, or the current
  // fixture revision changes while storage resolves individual model handles.
  try {
    if (await ports.authorizeOwner(context)!==true) return hold(['private_owner_required']);
    const current=await ports.readCurrentApprovedFixture(context);
    if (current?.matchId!==matchId || current.revision!==packetRevision ||
        current.dataQc?.revision!==packetRevision || current.dataQc.decision!=='pass')
      return hold(['fixture_revision_changed']);
  } catch {
    return hold(['private_manifest_unavailable']);
  }
  const repeatedHandles=repeatedKeysByPlayer(resolved,row=>row.model.privateHandle);
  for (const row of rows) {
    if (!repeatedHandles.has(row.playerId)) continue;
    row.status='hold';
    row.reasons=['player_model_handle_reused'];
    resolved.delete(row.playerId);
  }
  if (resolved.size!==expected) return hold(['complete_roster_handoff_required'],rows);
  return {status:'ready_to_render',matchId,packetRevision,coverage:{expected,ready:expected},
    rows,handoff:Object.freeze([...resolved.values()])};
}
