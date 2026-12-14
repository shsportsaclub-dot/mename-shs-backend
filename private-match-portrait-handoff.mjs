import { randomUUID } from 'node:crypto';
import {
  approved, checkRenderedProof, inspectConfirmedPortraitRoster, matchIdValid, revision, SCOPE, token,
} from './private-match-portrait-gate.mjs';

const expected=22;
const trustedHandoffs=new WeakMap();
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

  // Reject a selection if the owner or packet changes during storage lookups.
  const expired=await invalidSelection(ports,context,packetRevision);
  if (expired) return hold([expired]);
  const repeatedHandles=repeatedKeysByPlayer(resolved,row=>row.model.privateHandle);
  for (const row of rows) {
    if (!repeatedHandles.has(row.playerId)) continue;
    row.status='hold';
    row.reasons=['player_model_handle_reused'];
    resolved.delete(row.playerId);
  }
  if (resolved.size!==expected) return hold(['complete_roster_handoff_required'],rows);
  const job=Object.freeze({status:'ready_to_render',matchId,packetRevision,renderRunId:randomUUID(),
    coverage:Object.freeze({expected,ready:expected}),rows,handoff:Object.freeze([...resolved.values()])});
  trustedHandoffs.set(job,{ports,context});
  return job;
}


async function invalidSelection(ports, context, packetRevision) {
  try {
    if (await ports.authorizeOwner(context)!==true) return 'private_owner_required';
    const current=await ports.readCurrentApprovedFixture(context);
    if (current?.matchId!==context.matchId || current.revision!==packetRevision ||
        current.dataQc?.revision!==packetRevision || current.dataQc.decision!=='pass') return 'fixture_revision_changed';
    return null;
  } catch {
    return 'private_manifest_unavailable';
  }
}

// Server only. The reader is a capability backed by authenticated render and
// independent review records. Never forward a user-supplied evidence object or
// install this as a public route. Keep the original job in the owning process.
export async function approvePrivateMatchRender(job, readTrustedProof) {
  const held=(...reasons)=>({status:'hold',reasons});
  const trusted=trustedHandoffs.get(job);
  if (!trusted || job.status!=='ready_to_render' || job.handoff.length!==expected)
    return held('trusted_complete_roster_handoff_required');
  const {ports,context}=trusted;
  const {matchId,packetRevision,renderRunId}=job;
  const expired=await invalidSelection(ports,context,packetRevision);
  if (expired) return held(expired);

  let proof;
  try {
    proof=await readTrustedProof(Object.freeze({matchId,packetRevision,renderRunId}));
  } catch {
    return held('private_render_proof_unavailable');
  }
  if (proof?.renderRunId!==renderRunId) return held('render_run_proof_required');
  let qc;
  try {
    qc=checkRenderedProof({scope:SCOPE,matchId,packetRevision,actors:job.handoff},proof);
  } catch {
    return held('invalid_private_render_proof');
  }
  if (qc.status!=='private_frame_approved') return qc;

  // The existing gate already validates complete, unique rows and their face,
  // kit, anatomy, head-to-toe and likeness checks. Pin the GLB that was rendered
  // and scored in those same rows, not a separate declared model manifest.
  const renders=new Map(proof.actors.map(row=>[row.playerId,row]));
  const reviews=new Map(proof.visualQc.likeness.map(row=>[row.playerId,row]));
  const failures=[];
  for (const {playerId,model} of job.handoff) {
    const rendered=renders.get(playerId);
    const review=reviews.get(playerId);
    if (rendered.modelRendered!==true || rendered.modelFormat!=='glb' ||
        rendered.modelAssetId!==model.assetId || rendered.modelRevision!==model.assetRevision ||
        review.modelAssetId!==model.assetId || review.modelRevision!==model.assetRevision)
      failures.push('player_model_not_proven:'+playerId);
  }
  if (failures.length) return held(...failures);
  const stale=await invalidSelection(ports,context,packetRevision);
  if (stale) return held(stale);
  return {...qc,status:'private_match_approved'};
}
