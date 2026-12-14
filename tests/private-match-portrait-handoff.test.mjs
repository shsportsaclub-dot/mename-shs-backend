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
