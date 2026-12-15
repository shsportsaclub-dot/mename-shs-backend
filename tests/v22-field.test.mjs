import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldLayout,fieldKeys} from '../public/shb/sh-field-v22.mjs';
test('four formations contain nine distinct legal outfield rehearsal stations',()=>{
 for(const key of fieldKeys){
  const rows=fieldLayout(key,0,-11,27.43,90);
  assert.equal(rows.length,9);assert.equal(new Set(rows.map(r=>r.name)).size,9);
  assert.equal(new Set(rows.map(r=>[r.x,r.z].join(','))).size,9);
  const deep=rows.filter(r=>Math.hypot(r.x,r.z+11)>27.43).length;
  assert.equal(deep,{powerplay:2,attack:3,spin:4,death:5}[key]);
  for(const r of rows) assert.ok(Math.hypot(r.x,r.z+11)<90);
 }
});
test('unknown presets do not change the formation',()=>assert.equal(fieldLayout('invalid',0,0,27,80),null));
