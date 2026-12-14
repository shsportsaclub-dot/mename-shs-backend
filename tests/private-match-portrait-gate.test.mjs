import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePortraitProof,checkRenderedProof} from '../private-match-portrait-gate.mjs';

const matchId='synthetic-fixture-01', packetRevision='fixture-r1';
const approvedMark=(assetId)=>({approved:true,assetId,revision:'crest-r1'});
const ownerMark=approvedMark('sh-helmet-crest');
const team = prefix => ({
  teamId:prefix, xiConfirmed:true,
  xi:Array.from({length:11},(_,i)=>({
    playerId:'ykp'+prefix+i,name:prefix+' '+i,number:i,numberVerified:true,
    portrait:{approved:true, playerId:'ykp'+prefix+i, assetId:'approvedasset'+prefix+i,revision:'face-r1'},
    physical:{playerId:'ykp'+prefix+i,heightCm:182+i,heightVerified:true,sourceRef:'height-source-'+prefix+i},
  })),
  kit:{approved:true, exactFixture:true,assetId:'approvedkit'+prefix,revision:'kit-r1',
    chest:{right:{...ownerMark},left:approvedMark('team-crest-'+prefix)}},

});
const packet=()=>({matchId,revision:packetRevision,dataQc:{decision:'pass',revision:packetRevision},
  ownerHelmetLogo:{...ownerMark},teams:[team('home'),team('away')]});
const request=(extra={})=>({matchId,packetRevision,scope:'private-owner-proof',playerIds:['ykphome0','ykpaway0'],...extra});
const draft=()=>preparePortraitProof(request(),packet()).plan;
const resultFor=plan=>({
  matchId,packetRevision,scope:plan.scope,webGL:true,frameCount:1,errors:[],framing:'both-sides-visible',
  visualQc:{independent:true,decision:'pass',hardErrors:[],scores:{face:25,kit:21,motion:28,camera:8},
    likeness:plan.actors.map(a=>({
      playerId:a.playerId,faceAssetId:a.faceAssetId,faceRevision:a.faceRevision,
      identifiersHidden:true,recognizable:true,scores:{features:36,complexion:16,hair:12,build:16},
      headToToe:{build:true,hairstyle:true,kitFit:true,kitColors:true,logoSides:true,
        frontFace:true,threeQuarterFace:true,fullBodyFront:true,fullBodyBack:true,shirtNumber:true},
    })),
  },
  actors:plan.actors.map(a=>({...a,facePainted:true,genericFallback:false,kitApplied:true,
    bodyScale:'neutral-head-to-ground-cm',rigHeightCm:a.heightCm})),

});
test('a confirmed match packet makes a private pinned plan with both teams',()=>{
  const r=preparePortraitProof(request(),packet());
  assert.equal(r.status,'ready_to_render');
  assert.deepEqual(r.plan.actors.map(x=>[x.playerId,x.teamId,x.number]),[['ykphome0','home',0],['ykpaway0','away',0]]);
  assert.equal(r.plan.actors[0].faceRevision,'face-r1');
  assert.equal(r.plan.actors[1].kitRevision,'kit-r1');
});
test('pre-toss squad, stale QC, wrong team/fixture, and unapproved assets are held',()=>{
  for(const mutate of [
    p=>p.teams[0].xiConfirmed=false,
    p=>p.dataQc.revision='stale',
    p=>p.teams[1].xi[0].playerId='ykphome0',
    p=>p.teams[1].kit.exactFixture=false,
    p=>p.teams[1].kit.approved=false,
    p=>p.teams[1].xi[0].portrait.approved=false,
    p=>p.teams[1].xi[0].portrait.playerId='ykphome0',
    p=>p.teams[1].xi[0].portrait.assetId='https://invalid.local/file',
    p=>p.teams[1].xi[0].numberVerified=false,
  ]) {
    const p=packet(); mutate(p);
    assert.equal(preparePortraitProof(request(),p).status,'hold');
  }
  for(const r of [
    request({scope:'public-stream'}), request({matchId:'another'}),request({packetRevision:'stale'}),
    request({playerIds:['ykphome0','ykphome1']}),request({playerIds:['ykphome0','ykphome0']}),
    request({playerIds:['ykphome0','ykpnot-confirmed']}),
  ]) assert.equal(preparePortraitProof(r,packet()).status,'hold');
});
test('capture passes only on resolved frames and independent visual QC',()=>{
  const p=draft();
  assert.equal(checkRenderedProof(p,resultFor(p)).status,'private_frame_approved');
  for(const mutate of [
    r=>r.actors[0].genericFallback=true,
    r=>r.actors[0].facePainted=false,
    r=>r.actors[1].faceRevision='stale',
    r=>r.actors[1].kitRevision='stale',
    r=>r.actors[1].playerId='ykphome0',
    r=>r.matchId='wrong-fixture',
    r=>r.webGL=false,
    r=>r.frameCount=2,
    r=>r.visualQc.independent=false,
    r=>r.visualQc.scores.face=1,
    r=>r.visualQc.hardErrors.push('wrong team crest'),
  ]) {
    const r=resultFor(p); mutate(r);
    assert.equal(checkRenderedProof(p,r).status,'hold');
  }
});

test('head-to-toe data must pin exact height and authorized crest sides',()=>{
  for(const mutate of [
    p=>{delete p.teams[0].xi[0].physical;},
    p=>{p.teams[0].xi[0].physical.playerId='ykphome1';},
    p=>{p.teams[0].xi[0].physical.heightVerified=false;},
    p=>{p.teams[0].xi[0].physical.heightCm=300;},
    p=>{p.teams[0].kit.chest.left.approved=false;},
    p=>{p.teams[0].kit.chest.right.assetId='wrong-crest';},
    p=>{p.teams[0].kit.chest.left={...ownerMark};},
  ]){
    const p=packet();mutate(p);
    assert.equal(preparePortraitProof(request(),p).status,'hold');
  }
  const plan=draft();
  assert.equal(plan.actors[0].heightCm,182);
  assert.equal(plan.actors[0].rightChestLogoId,ownerMark.assetId);
  assert.equal(plan.actors[0].leftChestLogoId,'team-crest-home');
});

test('wrong scale, hairstyle, kit fit, back view or swapped crests cannot pass',()=>{
  const plan=draft();
  for(const mutate of [
    p=>{p.actors[0].bodyScale='unscaled';},
    p=>{p.actors[0].rigHeightCm=176;},
    p=>{p.actors[0].rigHeightCm=null;},
    p=>{[p.actors[0].rightChestLogoId,p.actors[0].leftChestLogoId]=[p.actors[0].leftChestLogoId,p.actors[0].rightChestLogoId];},
    p=>{p.actors[1].leftChestLogoRevision='stale';},
    p=>{p.visualQc.likeness[1].headToToe.hairstyle=false;},
    p=>{p.visualQc.likeness[1].headToToe.build=false;},
    p=>{p.visualQc.likeness[0].headToToe.kitFit=false;},
    p=>{p.visualQc.likeness[0].headToToe.logoSides=false;},
    p=>{delete p.visualQc.likeness[0].headToToe.fullBodyBack;},
  ]){
    const p=resultFor(plan);mutate(p);
    assert.equal(checkRenderedProof(plan,p).status,'hold');
  }
});

test('a high scene score cannot pass a single mismatched player',()=>{
  const plan=draft();
  for(const fail of [
    q=>{delete q.likeness;},
    q=>{q.likeness[0].scores={features:26,complexion:14,hair:10,build:19};},
    q=>{q.likeness[0].recognizable=false;},
    q=>{q.likeness[0].identifiersHidden=false;},
    q=>{q.likeness[0].faceAssetId=q.likeness[1].faceAssetId;},
    q=>{q.likeness[0].faceRevision='stale';},
    q=>{q.likeness[1]=q.likeness[0];},
    q=>{q.likeness[0].scores.features=46;},
  ]){
    const r=resultFor(plan);fail(r.visualQc);
    assert.equal(checkRenderedProof(plan,r).status,'hold');
  }
  const exactMinimum=resultFor(plan);
  exactMinimum.visualQc.likeness[0].scores={features:27,complexion:14,hair:10,build:19};
  assert.equal(checkRenderedProof(plan,exactMinimum).status,'private_frame_approved');
});
