import test from 'node:test';
import assert from 'node:assert/strict';
import * as kit from '../public/shb/js/kit-format.js';
import * as appearance from '../public/shb/js/player-appearance.js';
import * as bat from '../public/shb/js/bat-profile.js';

test('verified provider labels choose distinct Test, ODI and T20 categories', () => {
  assert.equal(kit.matchKitFormat({type:'cricket',matchType:'One-Day International'}),'odi');
  assert.equal(kit.matchKitFormat({type:"Women's T20 International"}),'t20');
  assert.equal(kit.matchKitFormat({format:'WTEST'}),'test');
  assert.equal(kit.matchKitFormat({type:'T10'}),'t10');
  assert.equal(kit.matchKitFormat({name:'India Test XI vs France',type:'unknown'}),'');
});

test('separate SH ODI and T20 visual kits do not leak across formats or youth squads', () => {
  for (const name of ['India','Australia','England','South Africa','Pakistan','New Zealand','West Indies','Sri Lanka','Bangladesh','Afghanistan']) {
    const one=kit.resolveFixtureKit({name},{type:'odi'}), twenty=kit.resolveFixtureKit({name},{type:'t20i'});
    assert.ok(one.primary && twenty.primary && one.pants && twenty.pants,name);
    assert.notDeepEqual([one.primary,one.accent,one.pants],[twenty.primary,twenty.accent,twenty.pants],name);
    assert.equal(one.kitSource,'sh-format-reference');
    assert.equal(kit.resolveFixtureKit({name},{type:'t10'}).primary,'');
    assert.equal(kit.resolveFixtureKit({name:name+' U19 Women'},{type:'odi'}).primary,'');
  }
});

test('Test whites include trousers and trim for both teams and every playing role', () => {
  const sides={A:{},B:{}};
  const format=kit.applyFieldKits(sides,{format:'Test Match',A:{name:'India',col:'#1d5fd1',pants:'#112233',accent:'#ff8800'},B:{name:'South Africa',col:'#12744d'}});
  for(const team of Object.values(sides)) for(const role of ['bat','bowl','wk','field']){
    const clothes=kit.cricketClothing(team.col,role,format==='test',team);
    assert.equal(clothes.shirt,'#f8f7f3');
    assert.equal(clothes.pants,'#f8f7f3');
    assert.equal(clothes.accent,undefined);
  }
});

test('kit clash fallback preserves the curated side and does not depend on the batting order',()=>{
  const official={name:'India',col:'#1d5fd1',kitSource:'sh-format-reference'};
  const fallback={name:'Local side',col:'#2360d1',kitSource:'fallback'};
  const first=kit.keepKitContrast([fallback,official]);
  const second=kit.keepKitContrast([official,fallback]).reverse();
  assert.deepEqual(first,second);
  assert.equal(first[1].col,official.col);
  assert.notEqual(first[0].col,fallback.col);
});
test('unknown kit metadata does not inherit the previous uniform',()=>{
  const sides={A:{},B:{}};
  assert.equal(kit.applyFieldKits(sides,{format:'ODI',A:{name:'India',col:'#1d5fd1',pants:'#102d53',kitSource:'sh-format-reference'},B:{name:'SA',col:'#006840'}}),'odi');
  assert.equal(sides.A.pants,'#102d53');
  assert.equal(kit.applyFieldKits(sides,{format:'T20I',A:{name:'India',col:'#245090',kitSource:'sh-format-reference'},B:{name:'SA',col:'#146b50'}}),'t20');
  assert.equal(sides.A.pants,undefined);
});

test('fitted cloth has millimetre-scale ease with tighter openings',()=>{
  for(const piece of ['shirt','collar','trousers']){
    const {edge,body}=appearance.clothFit(piece);
    assert.ok(edge>=.001&&edge<body&&body<=.005,piece);
  }
});
test('blade toe is nearly full width and grip is white, without changing the playing envelope',()=>{
  assert.equal(bat.BAT_GRIP_COLOR,'#f6f5ef');
  assert.equal(bat.bladeProfile.at(-1)[0],-.56);
  assert.ok(bat.bladeProfile.at(-1)[1]>=.043&&bat.bladeProfile.at(-1)[1]<.054);
  assert.equal(Math.max(...bat.bladeProfile.map(r=>r[1])),.054);
});
test('cloth easing and polo follow the indexed garment, not unused head and toe vertices',()=>{
  const points=[[-.16,1.1,.08],[.00,1.61,.11],[.015,1.59,.14],[.0,1.67,-.02],[.05,1.63,.10],[0,1.94,.15],[0,0,.08]];
  const pos={count:points.length,getX:i=>points[i][0],getY:i=>points[i][1],getZ:i=>points[i][2]};
  const ids=[0,1,2,3,4],index={count:ids.length,getX:i=>ids[i]};
  assert.deepEqual(appearance.garmentFitBounds(pos,index),{bottom:1.1,top:1.67,frontNeck:1.61});
});
