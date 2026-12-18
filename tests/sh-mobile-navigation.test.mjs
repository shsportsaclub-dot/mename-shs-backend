import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as data from '../public/sh-match-centre/fixtures-data.mjs';
const read=f=>readFileSync(new URL('../public/sh-match-centre/'+f,import.meta.url),'utf8');
test('preserves existing routes and resolves mobile destinations',()=>{
 for(const key of ['live','result','upcoming','schedule','series','teams','archives','home','news','videos','more']) assert.equal(data.fixtureRoute('?view='+key),key);
 assert.equal(data.fixtureRoute('?view=unknown'),'today');
 assert.equal(data.mobileSection('schedule'),'more');
 assert.equal(data.mobileSection('upcoming'),'matches');
});
test('groups by stable series IDs, keeps missing series separate and preserves display order',()=>{
 const a={seriesId:'x',series:'Cup'},b={seriesId:'y',series:'Cup'},c={seriesId:'x',series:'Cup'},d={},e={series:'Cup'};
 assert.deepEqual(data.groupFixtureSeries([a,b,d,e,c]).map(g=>g.rows),[[a,c],[b],[d],[e]]);
});
test('shared destination order; match sections and fixture filters remain accessible',()=>{
 const keys=['home','matches','videos','news','more'];
 for(const file of ['fixtures.html','sh-apk-live-view.html']) {
  const html=read(file);
  assert.deepEqual([...html.matchAll(/data-mobile="([^"]+)"/g)].map(m=>m[1]),keys);
 }
 assert.match(read('sh-apk-live-view.html'),/id="tabs" role="tablist"/);
 assert.match(read('fixtures.mjs'),/\['live','upcoming','result'\]/);
 assert.match(read('fixtures.mjs'),/groupFixtureSeries\(matches\)/);
});
