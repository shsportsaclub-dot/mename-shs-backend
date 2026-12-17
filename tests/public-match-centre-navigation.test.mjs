import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fixtureRoute, teamDirectory } from '../public/sh-match-centre/fixtures-data.mjs';
test('restores independent scores, schedule, archives, series and team locations',()=>{
 for (const name of ['live','result','upcoming','schedule','series','teams','archives']) assert.equal(fixtureRoute('?view='+name),name);
 assert.equal(fixtureRoute('?view=constructor'),'today');
});
test('lists actual feed teams without merging women and men by short name',()=>{
 const m={teams:[{name:'India',short:'IND'},{name:'India Women',short:'IND'}]};
 const out=teamDirectory([m,m,{teams:null}]);assert.deepEqual([...out.keys()],['India','India Women']);assert.equal(out.get('India').length,1);
});
test('both screens provide the same primary navigation, using actual links',()=>{
 for(const path of ['fixtures.html','sh-apk-live-view.html']){
  const html=fs.readFileSync(new URL('../public/sh-match-centre/'+path,import.meta.url),'utf8');
  for(const v of ['live','schedule','series','teams','archives']) assert.ok(html.includes('./fixtures.html?view='+v),v);
 }
});
