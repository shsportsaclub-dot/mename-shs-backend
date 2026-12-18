import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixtureRoute,cricketHomeSections} from '../public/sh-match-centre/fixtures-data.mjs';
test('defaults to Cricket Home, keeps explicit daily and deep links',()=>{
 assert.equal(fixtureRoute(''),'home');
 for(const key of ['today','live','upcoming','result','schedule','series','archives','teams'])assert.equal(fixtureRoute('?view='+key),key);
 const html=readFileSync(new URL('../public/sh-match-centre/index.html',import.meta.url),'utf8');
 assert.match(html,/\.\/fixtures\.html\?view=home/);
});
test('separates states and prioritizes active scored matches',()=>{
 const a={id:'a',time:40},b={id:'b',time:5,score:[{r:0}]},c={id:'c',time:30,score:[{r:20}]};
 const groups=cricketHomeSections({live:[a,b,c],upcoming:[a],result:[b]});
 assert.deepEqual(groups.map(g=>[g.key,g.rows.map(r=>r.id)]),[['live',['c','b','a']],['upcoming',['a']],['result',['b']]]);
});
