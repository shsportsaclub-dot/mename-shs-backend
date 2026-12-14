import { playerKey } from './public/vendor/sh-live-face-id.js';

// Computational gate only. The worker must authenticate the owner and read these
// approvals and attestations from trusted private storage, not from a browser POST.
export const SCOPE = 'private-owner-proof';
export const token = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(value);
export const revision = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/.test(value);
const validNumber = n => (typeof n === 'string' || typeof n === 'number') && /^\d{1,3}$/.test(String(n));
const hold = reasons => ({status:'hold',reasons});
export const approved = asset => asset?.approved===true && token(asset.assetId) && revision(asset.revision);
export const matchIdValid = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,40}$/.test(value);
const validHeight = value => Number.isFinite(value) && value>=120 && value<=240;
const isSameAsset = (a,b) => approved(a) && approved(b) &&
  a.assetId===b.assetId && a.revision===b.revision;
const heightToleranceCm = 3; // Internal tolerance for normalized head-to-ground scale.


function inspectFixture(request, trustedFixture) {
  const preflight=[];
  if (request?.scope!==SCOPE) preflight.push('private_scope_required');
  if (!matchIdValid(request?.matchId) || request.matchId!==trustedFixture?.matchId) preflight.push('fixture_mismatch');
  if (!revision(request?.packetRevision) || request.packetRevision!==trustedFixture?.revision ||
      trustedFixture?.dataQc?.decision!=='pass' || trustedFixture?.dataQc?.revision!==trustedFixture?.revision) preflight.push('approved_packet_revision_required');
  const teams=trustedFixture?.teams;
  if (!Array.isArray(teams) || teams.length!==2 || !teams.every(t=>token(t?.teamId)) || teams[0].teamId===teams[1].teamId) preflight.push('two_distinct_teams_required');
  if (preflight.length) return hold(preflight);

  const ownerMark=trustedFixture.ownerHelmetLogo;
  const sharedReasons=approved(ownerMark)?[]:['approved_owner_helmet_crest_required'];
  const roster=new Map();
  const teamReasons=new Map();
  for (const t of teams) {
    if (t.xiConfirmed!==true || !Array.isArray(t.xi) || t.xi.length!==11) {preflight.push('confirmed_xi_required:'+t.teamId);continue;}
    const errors=[];
    if (!approved(t.kit) || t.kit.exactFixture!==true) errors.push('approved_fixture_kit_required:'+t.teamId);
    const chest=t.kit?.chest;
    if (!isSameAsset(chest?.right,ownerMark) || !approved(chest?.left) ||
        chest.left.assetId===ownerMark.assetId) errors.push('approved_anatomical_chest_crests_required:'+t.teamId);
    teamReasons.set(t.teamId,errors);
    for (const p of t.xi) {
      const id=p?.playerId;
      if (!id || playerKey(id)!==id || roster.has(id)) {preflight.push('invalid_or_duplicate_xi_player:'+t.teamId);continue;}
      roster.set(id,{p,t});
    }
  }
  if (preflight.length) return hold(preflight);
  return {roster,teamReasons,sharedReasons};
}

function inspectActor(id, row, blockedReasons=[]) {
  const {p,t}=row;
  const reasons=[...blockedReasons];
  if (typeof p.name!=='string'||!p.name.trim()) reasons.push('verified_name_required:'+id);
  if (!approved(p.portrait) || p.portrait.playerId!==id) reasons.push('exact_approved_face_required:'+id);
  if (p.numberVerified!==true || !validNumber(p.number)) reasons.push('verified_number_required:'+id);
  const physical=p.physical;
  if (physical?.playerId!==id || physical.heightVerified!==true || !validHeight(physical.heightCm) ||
      !token(physical.sourceRef)) reasons.push('verified_player_height_required:'+id);
  if (reasons.length) return hold(reasons);
  return {actor:Object.freeze({playerId:id, teamId:t.teamId, name:p.name.trim().slice(0,80),number:p.number,
    faceAssetId:p.portrait.assetId, faceRevision:p.portrait.revision,
    kitAssetId:t.kit.assetId, kitRevision:t.kit.revision,
    heightCm:physical.heightCm, heightSourceRef:physical.sourceRef,
    rightChestLogoId:t.kit.chest.right.assetId, rightChestLogoRevision:t.kit.chest.right.revision,
    leftChestLogoId:t.kit.chest.left.assetId, leftChestLogoRevision:t.kit.chest.left.revision})};
}

// Enumerate the trusted XI for a private handoff; no player IDs from the request.
export function inspectConfirmedPortraitRoster(request, trustedFixture) {
  const fixture=inspectFixture(request,trustedFixture);
  if (!fixture.roster) return fixture;
  return {rows:[...fixture.roster].map(([playerId,row])=>{
    const teamId=row.t.teamId;
    const inspected=inspectActor(playerId,row,[...fixture.sharedReasons,...fixture.teamReasons.get(teamId)]);
    return inspected.actor
      ? {playerId,teamId,actor:inspected.actor,model:row.p.model}
      : {playerId,teamId,reasons:inspected.reasons};
  })};
}

export function preparePortraitProof(request, trustedFixture) {
  const ids=request?.playerIds;
  if (!Array.isArray(ids) || ids.length<2 || ids.length>22 || !ids.every(id=>playerKey(id)===id && id) ||
      new Set(ids).size!==ids.length) return hold(['unique_confirmed_player_ids_required']);
  const fixture=inspectFixture(request,trustedFixture);
  if (!fixture.roster) return fixture;
  const errors=[...fixture.sharedReasons,...[...fixture.teamReasons.values()].flat()];
  if (errors.length) return hold(errors);

  const actors=[];
  for (const id of ids) {
    const row=fixture.roster.get(id);
    if (!row) {errors.push('not_in_confirmed_xi:'+id);continue;}
    const result=inspectActor(id,row);
    if (result.actor) actors.push(result.actor);
    else errors.push(...result.reasons);
  }
  if (!errors.length && new Set(actors.map(a=>a.teamId)).size!==2) errors.push('both_teams_required');
  if (errors.length) return hold(errors);
  return {status:'ready_to_render',plan:{scope:SCOPE,matchId:request.matchId,packetRevision:request.packetRevision,actors}};
}

const visualWeights = Object.freeze({face:30,kit:25,motion:35,camera:10});
const likenessWeights = Object.freeze({features:45,complexion:20,hair:15,build:20});
const minimumLikeness = 70; // Internal visual-review rubric, not a biometric score.
const headToToeChecks = Object.freeze(['build','hairstyle','kitFit','kitColors','logoSides',
  'frontFace','threeQuarterFace','fullBodyFront','fullBodyBack','shirtNumber']);

function boundedScore(scores, weights) {
  let total=0;
  for (const [field,max] of Object.entries(weights)) {
    const n=scores?.[field];
    if (!Number.isFinite(n) || n<0 || n>max) return null;
    total+=n;
  }
  return total;
}

function checkActorLikeness(expected, likeness) {
  if (!Array.isArray(expected) || !Array.isArray(likeness) || likeness.length!==expected.length ||
      new Set(likeness.map(row=>row?.playerId)).size!==likeness.length) {
    return ['independent_player_likeness_required'];
  }
  const rows=new Map(likeness.map(row=>[row?.playerId,row]));
  const failures=[];
  for (const actor of expected) {
    const row=rows.get(actor?.playerId);
    const score=boundedScore(row?.scores,likenessWeights);
    if (!actor || !row || row.faceAssetId!==actor.faceAssetId || row.faceRevision!==actor.faceRevision ||
        row.identifiersHidden!==true || row.recognizable!==true || score===null || score<minimumLikeness) {
      failures.push('player_likeness_not_proven:'+actor?.playerId);
    }
    for (const check of headToToeChecks) {
      if (row?.headToToe?.[check]!==true) failures.push('player_appearance_not_proven:'+actor?.playerId+':'+check);
    }
  }
  return failures;
}

export function checkRenderedProof(trustedPlan, workerProof) {
  const errors=[];
  if (trustedPlan?.scope!==SCOPE || workerProof?.scope!==SCOPE ||
      !matchIdValid(trustedPlan.matchId) || !revision(trustedPlan.packetRevision) ||
      trustedPlan.matchId!==workerProof.matchId || trustedPlan.packetRevision!==workerProof.packetRevision) return hold(['proof_scope_or_fixture_mismatch']);
  if (workerProof.webGL!==true || workerProof.frameCount!==1 || workerProof.framing!=='both-sides-visible' ||
      !Array.isArray(workerProof.errors) || workerProof.errors.length) errors.push('one_successful_two_team_frame_required');
  const expected=trustedPlan.actors;
  const observed=workerProof.actors;
  if (!Array.isArray(expected) || expected.length<2 || expected.length>22 ||
      new Set(expected.map(x=>x?.teamId)).size!==2 || new Set(expected.map(x=>x?.playerId)).size!==expected.length ||
      !Array.isArray(observed) || observed.length!==expected.length ||
      new Set(observed.map(x=>x?.playerId)).size!==observed.length) {
    errors.push('two_team_actor_evidence_required');
  } else {
    const byId=new Map(observed.map(a=>[a?.playerId,a]));
    const pinned=['teamId','name','number','faceAssetId','faceRevision','kitAssetId','kitRevision',
      'rightChestLogoId','rightChestLogoRevision','leftChestLogoId','leftChestLogoRevision'];
    for (const a of expected) {
      const r=byId.get(a?.playerId);
      if (!r || r.genericFallback!==false || r.facePainted!==true || r.kitApplied!==true ||
          pinned.some(k=>r[k]!==a[k])) errors.push('render_actor_not_proven:'+a?.playerId);
      if (!validHeight(a?.heightCm) || !validHeight(r?.rigHeightCm) || !token(a?.heightSourceRef) ||
          r.bodyScale!=='neutral-head-to-ground-cm' ||
          Math.abs(r.rigHeightCm-a.heightCm)>heightToleranceCm) errors.push('render_height_not_proven:'+a?.playerId);
    }
  }
  const q=workerProof.visualQc;
  const score=boundedScore(q?.scores,visualWeights);
  errors.push(...checkActorLikeness(expected,q?.likeness));
  if (q?.independent!==true || q?.decision!=='pass' || !Array.isArray(q.hardErrors) || q.hardErrors.length || score===null || score<75) {
    errors.push('visual_qc_required');
  }
  return errors.length?hold(errors):{status:'private_frame_approved',matchId:trustedPlan.matchId,packetRevision:trustedPlan.packetRevision,score,playerCount:expected.length};
}
