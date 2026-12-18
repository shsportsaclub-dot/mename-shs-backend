import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {firstInningsProjection} from '../public/sh-match-centre/projected-score.mjs';
const row={inning:'Stars Inning 1',r:68,w:2,o:'10.5'};
const match={type:'T20',started:true,ended:false,score:[row]};
test('projects from legal balls, rounds only final score and honours allocation',()=>{
 assert.deepEqual(firstInningsProjection(match),{runs:126,ballsLeft:55});
 assert.deepEqual(firstInningsProjection({...match,score:[{...row,allocatedBalls:90}],status:'Rain delay'}),{runs:94,ballsLeft:25});
 assert.deepEqual(firstInningsProjection({...match,type:'THE_HUNDRED',score:[{...row,o:'10.4'}]}),{runs:126,ballsLeft:46});
});
test('does not project an unknown/revised allocation, Test, chase, break, all-out, or a score before the first legal ball',()=>{
 for(const m of [
 {...match,type:'TEST'}, {...match,ended:true}, {...match,started:false},
 {...match,status:'Innings break'}, {...match,status:'Rain delay'},
 {...match,score:[{...row,inning:'Other Inning 2'}]},
 {...match,score:[row,{...row,inning:'Other Inning 2'}]},
 {...match,score:[{...row,w:10}]},{...match,score:[{...row,o:'0.0'}]},
 {...match,score:[{...row,o:'10.6'}]},{...match,score:[{...row,allocatedBalls:''}]}])
 assert.equal(firstInningsProjection(m),null);
});
test('renames preview heading and selects one of projection or chase metrics',()=>{
 const read=f=>readFileSync(new URL('../public/sh-match-centre/'+f,import.meta.url),'utf8');
 assert.match(read('sh-apk-live-view.html'),/data-en="Cricket World"/);
 assert.match(read('mobile.mjs'),/firstInningsDisplay\s*\?\s*\[\[L\('Projected Score'/);
 assert.match(read('mobile.mjs'),/Required Run Rate/);
});
