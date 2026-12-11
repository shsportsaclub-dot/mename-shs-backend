import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveClip, kitPalette} from '../public/virtual-next/actors.js';

test('Test whites stay white for both teams; T20 colours and official uniforms are separate', () => {
  assert.deepEqual(kitPalette('Test', {color:'#be1024',pants:'#252524'}, 'batter'), {
    shirt:'#f6f4ed', pants:'#f6f4ed', trim:'#f6f4ed',
  });
  assert.deepEqual(kitPalette('T20', {color:'#be1024',pants:'#252524',accent:'#fcc606'}, 'keeper'), {
    shirt:'#be1024', pants:'#252524', trim:'#fcc606',
  });
  assert.notEqual(kitPalette('Test', {}, 'umpire').pants, kitPalette('Test', {}, 'keeper').pants);
});
test('same role-neutral names and explicit cricket names resolve to authored clips', () => {
  assert.equal(resolveClip('batter','idle'), 'Batting_Stance_Loop');
  assert.equal(resolveClip('keeper','idle'), 'Keeper_Ready_Loop');
  assert.equal(resolveClip('umpire','Umpire_Four'), 'Umpire_Four');
  assert.equal(resolveClip('runner','run'), 'Batter_Run');
  assert.equal(resolveClip('bowler','not-a-real-asset'), null);
});
