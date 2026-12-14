import test from 'node:test';
import assert from 'node:assert/strict';

const loadAdapter = () => import('../private-match-portrait-handoff.mjs');
const scope = 'private-owner-proof';
const principal = Object.freeze({ authenticatedOwnerSession: true });
const ownerMark = { approved:true, assetId:'sh-crest', revision:'r1' };
const asset = assetId => ({approved:true,assetId,revision:'r1'});
const fixture = (matchId, teams, revision='r1') => ({
  matchId, revision, dataQc:{decision:'pass',revision},
  ownerHelmetLogo:ownerMark,
  teams:teams.map(teamId=>({ teamId, xiConfirmed:true,
    kit:{...asset(teamId+'-kit'),exactFixture:true,chest:{right:ownerMark,left:asset(teamId+'-mark')}},
    xi:Array.from({length:11},(_,i)=>{
      const playerId='ykp'+teamId+i;
      return {playerId,name:teamId+' '+i,number:i,numberVerified:true,
        physical:{playerId,heightCm:180,heightVerified:true,sourceRef:'team-bio'},
        portrait:{...asset(playerId+'-face'),playerId},
        model:asset(playerId+'-model')};
    })
  }))
});
const request = (matchId='fixture-1',packetRevision='r1') => ({scope,matchId,packetRevision});
const receipt = pin => ({...pin,approvedFor3d:true,available:true,visibility:'private',format:'glb',
  privateHandle:'handle-'+pin.playerId});
const bind = (packets, load=async pin=>receipt(pin)) => ({
  authorizeOwner:async ({principal:session})=>session===principal,
  readCurrentApprovedFixture:async ({matchId})=>packets.get(matchId),
  loadApprovedModel:load,
});
test('selects every XI player and resolves only that fixture, not plural caller body inputs or hardcoded IDs',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  const f1=fixture('fixture-1',['abc','def']);
  const f2=fixture('fixture-2',['abc','ghi'],'r8');
  const db=new Map([[f1.matchId,f1],[f2.matchId,f2]]);
  const reads=[];
  for(const f of [f1,f2]) {
    const result=await preparePrivateMatchHandoff({
      ...request(f.matchId,f.revision),playerIds:['ykpholder'],teams:['bogus']
    },principal,bind(db,async p=>{reads.push(p);return {...receipt(p),debugUrl:'https://example.invalid/model'};}));
    assert.equal(result.status,'ready_to_render');
    assert.deepEqual(result.coverage,{expected:22,ready:22});
    assert.deepEqual(result.rows.map(r=>r.playerId),f.teams.flatMap(t=>t.xi.map(p=>p.playerId)));
    assert.deepEqual(result.handoff.map(r=>r.kitAssetId),f.teams.flatMap(t=>t.xi.map(()=>t.kit.assetId)));
    assert.ok(result.handoff.every(row=>row.model.privateHandle.startsWith('handle-')));
    assert.equal(JSON.stringify(result).includes('debugUrl'),false);
  }
  assert.equal(reads.length,44);
  assert.deepEqual(reads.filter(pin=>pin.playerId==='ykpabc0').map(pin=>[pin.matchId,pin.packetRevision,pin.teamId]),
    [['fixture-1','r1','abc'],['fixture-2','r8','abc']]);
});

test('holds 0/22 and 21/22 separately; field and storage failures do not invalidate other players',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  const f=fixture('fixture-1',['abc','def']);
  const db=new Map([[f.matchId,f]]);
  for(const count of [0,21]) {
    const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=>{
      if(!count||p.playerId==='ykpdef10') throw Error('private storage error');
      return receipt(p);
    }));
    assert.equal(result.status,'hold');
    assert.deepEqual(result.coverage,{expected:22,ready:count});
    assert.equal(result.rows.filter(p=>p.status==='ready').length,count);
    assert.equal(result.rows.at(-1).status,'hold');
    assert.equal(Object.hasOwn(result,'handoff'),false);
    assert.equal(JSON.stringify(result).includes('private storage error'),false);
  }
  let loads=0;
  f.teams[0].xi[0].portrait.approved=false;
  const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=>{loads++;return receipt(p);}));
  assert.equal(loads,21);
  assert.equal(result.coverage.ready,21);
  assert.deepEqual(result.rows[0].reasons,['exact_approved_face_required:ykpabc0']);
});

test('requires authenticated owner, private scope, current exact revision and eleven unique confirmed roster entries per team before loading',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  const f=fixture('fixture-1',['abc','def']);
  const db=new Map([[f.matchId,f]]);
  let loads=0;
  const deps=bind(db,async p=>{loads++;return receipt(p);});
  for (const [r,session,ports] of [
    [request(),{},deps],
    [{...request(),scope:'public'},principal,deps],
    [request('fixture-2'),principal,deps],
    [request('fixture-1','old'),principal,deps],
    [request(),principal,{...deps,readCurrentApprovedFixture:async ()=>fixture('fixture-2',['abc','def'])}],
    [request(),principal,{...deps,authorizeOwner:async ()=>{throw Error('private session error');}}],
  ]) assert.equal((await preparePrivateMatchHandoff(r,session,ports)).status,'hold');
  for (const alter of [
    f=>{f.teams[1].xiConfirmed=false;},
    f=>{f.teams[0].xi.pop();},
    f=>{f.teams[1].teamId=f.teams[0].teamId;},
    f=>{f.teams[1].xi[0].playerId=f.teams[0].xi[0].playerId;},
    f=>{f.dataQc.revision='older';},
  ]) {
    const malformed=structuredClone(f);
    alter(malformed);
    const result=await preparePrivateMatchHandoff(request(),principal,bind(new Map([[f.matchId,malformed]]),deps.loadApprovedModel));
    assert.equal(result.status,'hold');
    assert.deepEqual(result.coverage,{expected:22,ready:0});
  }
  assert.equal(loads,0);
});

test('blocks missing model authorization and rejects cross-fixture, cross-team, stale or URL-backed model receipts',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  const f=fixture('fixture-1',['abc','def']);
  const db=new Map([[f.matchId,f]]);
  const spoofed=[
    {approvedFor3d:false},{available:false},{packetRevision:'other'},{matchId:'fixture-2'},{teamId:'def'},
    {playerId:'ykpdef0'},{assetId:'other'},{assetRevision:'older'},
    {format:'jpeg'},{visibility:'public'},{privateHandle:'https://invalid.example/img.jpg'},
  ];
  for(const changed of spoofed) {
    const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=> p.playerId==='ykpabc0'
      ? {...receipt(p),...changed} : receipt(p)));
    assert.equal(result.coverage.ready,21);
    assert.equal(result.status,'hold');
    assert.equal(result.rows[0].status,'hold');
  }
  delete f.teams[0].xi[0].model;
  const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=>{
    assert.notEqual(p.playerId,'ykpabc0');
    return receipt(p);
  }));
  assert.equal(result.coverage.ready,21);
});

test('discards resolved models when the current fixture revision changes mid-load',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  const f=fixture('fixture-1',['abc','def']);
  const db=new Map([[f.matchId,f]]);
  const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=>{
    if(p.playerId==='ykpabc0') db.set(f.matchId,fixture(f.matchId,['abc','def'],'r2'));
    return receipt(p);
  }));
  assert.equal(result.status,'hold');
  assert.deepEqual(result.coverage,{expected:22,ready:0});
  assert.equal(Object.hasOwn(result,'handoff'),false);
  assert.deepEqual(result.reasons,['fixture_revision_changed']);
});

test('holds every affected player when model asset revisions or private handles are shared across identities',async()=>{
  const {preparePrivateMatchHandoff}=await loadAdapter();
  for(const duplicated of ['asset','handle']) {
    const f=fixture('fixture-1',['abc','def']);
    const db=new Map([[f.matchId,f]]);
    if(duplicated==='asset') f.teams[1].xi[0].model={...f.teams[0].xi[0].model};
    const result=await preparePrivateMatchHandoff(request(),principal,bind(db,async p=>
      duplicated==='handle' && p.playerId==='ykpdef0'
        ? {...receipt(p),privateHandle:'handle-ykpabc0'} : receipt(p)));
    assert.equal(result.status,'hold');
    assert.deepEqual(result.coverage,{expected:22,ready:20});
    assert.deepEqual(result.rows.filter(p=>p.status==='hold').map(p=>p.playerId),['ykpabc0','ykpdef0']);
    assert.equal(Object.hasOwn(result,'handoff'),false);
  }
});

const appearanceChecks=['build','hairstyle','kitFit','kitColors','logoSides','frontFace',
  'threeQuarterFace','fullBodyFront','fullBodyBack','shirtNumber'];
const syntheticRender = handoff => ({
  scope,matchId:handoff.matchId,packetRevision:handoff.packetRevision,renderRunId:handoff.renderRunId,
  webGL:true,frameCount:1,framing:'both-sides-visible',errors:[],
  actors:handoff.handoff.map(({model,...actor})=>({...actor,
    modelAssetId:model.assetId,modelRevision:model.assetRevision,modelFormat:'glb',modelRendered:true,
    facePainted:true,kitApplied:true,genericFallback:false,
    rigHeightCm:actor.heightCm,bodyScale:'neutral-head-to-ground-cm'})),
  visualQc:{independent:true,decision:'pass',hardErrors:[],scores:{face:26,kit:22,motion:30,camera:9},
    likeness:handoff.handoff.map(({playerId,faceAssetId,faceRevision,model})=>({playerId,faceAssetId,faceRevision,
      modelAssetId:model.assetId,modelRevision:model.assetRevision,
      identifiersHidden:true,recognizable:true,scores:{features:40,complexion:18,hair:14,build:18},
      headToToe:Object.fromEntries(appearanceChecks.map(k=>[k,true]))
    }))},
});

async function readySetup() {
  const api=await loadAdapter();
  const f=fixture('fixture-1',['abc','def']);
  const db=new Map([[f.matchId,f]]);
  const ports=bind(db);
  const handoff=await api.preparePrivateMatchHandoff(request(),principal,ports);
  return {api,f,db,ports,handoff};
}
test('private approval accepts one trusted synthetic all-player render and independent all-player review; emits no model data',async()=>{
  const {api,handoff}=await readySetup();
  const proof=syntheticRender(handoff);
  proof.actors[0].privateHandle=handoff.handoff[0].model.privateHandle;
  assert.equal(typeof api.approvePrivateMatchRender,'function');
  assert.match(handoff.renderRunId,/^[a-f0-9-]{36}$/);
  let reads=0;
  const passed=await api.approvePrivateMatchRender(handoff,async pin=>{
    reads++;
    assert.deepEqual(pin,{matchId:'fixture-1',packetRevision:'r1',renderRunId:handoff.renderRunId});
    return proof;
  });
  assert.equal(reads,1);
  assert.deepEqual(passed,{status:'private_match_approved',matchId:'fixture-1',packetRevision:'r1',score:87,playerCount:22});
  assert.doesNotMatch(JSON.stringify(passed),/handle-|model|asset/i);
});

test('rejects counterfeit and partial handoffs, and holds an all-XI render with incomplete or untrusted review',async()=>{
  const {api,handoff,f,db}=await readySetup();
  const partial=await api.preparePrivateMatchHandoff(request(),principal,bind(db,async p=>p.playerId===f.teams[0].xi[0].playerId
    ? null : receipt(p)));
  let reads=0;
  for(const invalid of [partial,structuredClone(handoff)]) {
    const result=await api.approvePrivateMatchRender(invalid,async ()=>{reads++;return syntheticRender(handoff);});
    assert.equal(result.status,'hold');
  }
  assert.equal(reads,0);
  for(const mutate of [
    proof=>proof.actors.pop(),
    proof=>{delete proof.actors[0];},
    proof=>proof.visualQc.likeness.pop(),
    proof=>{proof.visualQc.likeness[0].headToToe.fullBodyBack=false;},
    proof=>{proof.visualQc.independent=false;},
    proof=>{proof.actors[0].facePainted=false;},
    proof=>{proof.actors[0].kitApplied=false;},
    proof=>{proof.actors[0].modelRendered=false;},
    proof=>{proof.actors[0].modelFormat='jpg';},
  ]) {
    const proof=syntheticRender(handoff);
    mutate(proof);
    assert.equal((await api.approvePrivateMatchRender(handoff,async()=>proof)).status,'hold');
  }
  assert.equal((await api.approvePrivateMatchRender(handoff,async()=>null)).status,'hold');
  assert.equal((await api.approvePrivateMatchRender(handoff,async()=>{throw Error('sensitive-path');})).status,'hold');
});
test('rejects model swaps, stale models, wrong fixture/revision and proof from another render run',async()=>{
  const {api,handoff}=await readySetup();
  for(const mutate of [
    proof=>{[proof.actors[0].modelAssetId,proof.actors[1].modelAssetId]=[proof.actors[1].modelAssetId,proof.actors[0].modelAssetId];},
    proof=>{proof.actors[0].modelRevision='old';},
    proof=>{proof.visualQc.likeness[0].modelRevision='old';},
    proof=>{proof.visualQc.likeness[0].modelAssetId=proof.actors[1].modelAssetId;},
    proof=>{proof.matchId='fixture-2';},
    proof=>{proof.packetRevision='old';},
    proof=>{proof.renderRunId='other-run';},
  ]) {
    const proof=syntheticRender(handoff);
    mutate(proof);
    assert.equal((await api.approvePrivateMatchRender(handoff,async()=>proof)).status,'hold');
  }
  const second=(await readySetup()).handoff;
  assert.equal((await api.approvePrivateMatchRender(handoff,async()=>syntheticRender(second))).status,'hold');
});
test('rejects a once-valid proof after the underlying packet is replaced while the trusted read is pending',async()=>{
  const {api,handoff,db}=await readySetup();
  const result=await api.approvePrivateMatchRender(handoff,async()=>{
    db.set('fixture-1',fixture('fixture-1',['abc','def'],'r2'));
    return syntheticRender(handoff);
  });
  assert.equal(result.status,'hold');
  assert.deepEqual(result.reasons,['fixture_revision_changed']);
});
