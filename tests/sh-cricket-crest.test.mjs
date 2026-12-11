import test from 'node:test';
import assert from 'node:assert/strict';
import * as kit from '../public/shb/js/kit-format.js';

const india = {name:'India Women',short:'IND-W'};
const sa = {name:'South Africa Women',short:'SA-W'};
const fixture = {id:'ykmdb6b6964a3',type:'test',date:'2026-12-09',series:'India Women tour of South Africa 2026'};

test('correct, distinct, locally approved crests survive innings reversal', () => {
  assert.equal(typeof kit.resolveFixtureKit, 'function');
  const sides={A:{},B:{}};
  const I=kit.resolveFixtureKit(india,fixture),S=kit.resolveFixtureKit(sa,fixture);
  kit.applyFieldKits(sides,{A:{...india,col:'#1d5fd1',...I},B:{...sa,col:'#0e6b47',...S},format:'test'});
  assert.equal(sides.A.crest,'/emblems/country-india.webp');
  assert.equal(sides.B.crest,'/emblems/country-south-africa.webp');
  kit.applyFieldKits(sides,{A:{...sa,col:'#0e6b47',...S},B:{...india,col:'#1d5fd1',...I},format:'test'});
  assert.equal(sides.A.crest,'/emblems/country-south-africa.webp');
  assert.equal(sides.B.crest,'/emblems/country-india.webp');
  assert.equal(kit.cricketClothing(sides.A.col,'wk',true,sides.A).crest,sides.A.crest);
  assert.equal(kit.cricketClothing(sides.B.col,'bat',true,sides.B).shirt,'#f8f7f3');
});

test('kit details never leak between squad categories, dates, venues, or formats',()=>{
  assert.equal(typeof kit.resolveFixtureKit,'function');
  assert.equal(kit.resolveFixtureKit({name:'India Under-19s Women'},fixture).fixtureMatched,false);
  assert.equal(kit.resolveFixtureKit(india,{...fixture, date:'2027-12-09'}).fixtureMatched,false);
  assert.equal(kit.resolveFixtureKit(india,{...fixture,type:'t20'}).fixtureMatched,false);
  assert.equal(kit.resolveFixtureKit(india,{...fixture,id:'future-provider-match'}).fixtureMatched,false);
  assert.equal(kit.resolveFixtureKit(india,fixture).fixtureMatched,true);
  assert.equal(kit.resolveFixtureKit({name:'Unknown Team'},fixture,'https://example.com/fake.svg').crest,'');
});

test('an unknown successor cannot keep the old crest or load unapproved remote logo',()=>{
  const sides={A:{name:'India Women',col:'#1d5fd1',crest:'/emblems/country-india.webp',accent:'#112143'},B:{}};
  kit.applyFieldKits(sides,{A:{name:'Another Team',col:'#6e1974',crest:'//thirdparty.invalid/a.webp',accent:'red'},format:'t20'});
  assert.equal(sides.A.crest,undefined);
  assert.equal(sides.A.accent,undefined);
  assert.equal(kit.cricketClothing(sides.A.col,'ump',true,sides.A).crest,undefined);
  assert.equal(kit.cricketClothing(sides.A.col,'field',false,{crest:'/emblems/../fake.webp'}).crest,undefined);
});
