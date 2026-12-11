import test from 'node:test';
import assert from 'node:assert/strict';
import { applyFieldKits, cricketClothing, isTestFormat } from '../public/shb/js/kit-format.js';

const A = {name:'India Women', col:'#215fd1'};
const B = {name:'South Africa Women', col:'#0e6b47'};
const white = '#f8f7f3';
const logo = '/vendor/sh-jersey-logo.webp';

test('the parent format survives the iframe handoff even when the batting side reverses', () => {
  const teams = {A:{}, B:{}};
  assert.equal(applyFieldKits(teams, {A,B,format:'test'}), 'test');
  assert.equal(teams.A.col, A.col, 'the batting helmet retains the team color');
  assert.equal(teams.B.col, B.col, 'the fielding cap retains the team color');
  assert.equal(cricketClothing(teams.A.col,'bat',true).pants,white);
  assert.equal(cricketClothing(teams.B.col,'wk',true).shirt,white);
  assert.equal(applyFieldKits(teams, {A:B,B:A,format:"Women's Test"}), 'test');
  for (const [key,role] of [['A','bat'],['B','bowl'],['B','field'],['B','wk']]) {
    const kit = cricketClothing(teams[key].col,role,true);
    assert.deepEqual(kit,{shirt:white,pants:white,logo});
  }
});

test('a new limited-overs match and a missing or misleading format are not Tests', () => {
  for (const value of [undefined,'','t20','ODI','Test XI v Another XI','contest','testing','First Class']) {
    assert.equal(isTestFormat(value),false);
  }
  for (const value of [' Test ','test match','one-off Test','Men’s Test',"Women's Test"]) {
    assert.equal(isTestFormat(value),true);
  }
  const teams = {A:{}, B:{}};
  assert.equal(applyFieldKits(teams,{A,B,format:'T20'}),'t20');
  assert.deepEqual(cricketClothing(teams.A.col,'bat',false),{shirt:A.col,pants:null,logo});
  assert.deepEqual(cricketClothing(teams.B.col,'field',false),{shirt:B.col,pants:null,logo});
});

test('keepers get the same supplied artwork, but the umpire and other sports do not', () => {
  assert.equal(cricketClothing(B.col,'wk',false).logo,logo);
  for (const role of ['ump','soccer','court']) {
    assert.deepEqual(cricketClothing(B.col,role,true),{shirt:B.col,pants:null,logo:null});
  }
});
