import test from 'node:test';
import assert from 'node:assert/strict';
import * as kits from '../public/shb/js/team-kits.js';
const f=kits.resolveMatchTeamKit||(()=>({}));
test('use Test whites even for teams with a coloured limited-overs identity',()=>{
  const k=f('Perth Scorchers',{format:'test',fallback:'#f47722'});
  assert.deepEqual([k.primary,k.pants,k.accent],['#f8fafc','#f8fafc','#f8fafc']);
});
test('both opener team palettes are separate and do not claim exact-match jerseys',()=>{
  const a=f('Melbourne Renegades Men',{format:'t20',fallback:'#0000ff'});
  const b=f('Perth Scorchers Men',{format:'t20',fallback:'#0000ff'});
  assert.notEqual(a.primary,b.primary);
  assert.equal(a.profile,'team-palette');
  assert.equal(b.profile,'team-palette');
});
test('unknown side keeps the approved fallback and is never labeled a verified jersey',()=>{
  const k=f('Unknown Ground XI',{format:'t20',fallback:'#007777'});
  assert.equal(k.primary,'#007777');
  assert.equal(k.profile,'fallback-palette');
});
