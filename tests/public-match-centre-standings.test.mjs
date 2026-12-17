import test from 'node:test';
import assert from 'node:assert/strict';
import {leagueStandingGroups} from '../public/sh-match-centre/extra-tabs.mjs';
import {avatarPath,hasStudioAvatar} from '../public/sh-match-centre/player-avatar.mjs';
test('league rows retain non-fixture teams, zero values and groups with supplied ranking',()=>{
 const rows=['Eight','One','Two','Three','Four','Five','Six','Seven'].map((team,i)=>({team,rank:i||8,played:i?1:0,points:i?2:0,no_result:0,net_run_rate:0}));
 const g=leagueStandingGroups({id:'s1234',groups:[{name:'League',rows},{name:'Other group',rows:[{team:'Other',rank:1,played:0,points:0}]}]},'s1234');
 assert.equal(g.length,2);assert.equal(g[0].rows.length,8);
 assert.deepEqual(g[0].rows.map(r=>r[1]),['One','Two','Three','Four','Five','Six','Seven','Eight']);
 assert.deepEqual(g[0].rows.at(-1).slice(6),[0,0,0]);
});
test('cannot use a table for another league or match snapshot in place of league data',()=>{
 assert.deepEqual(leagueStandingGroups({id:'swrong',groups:[{rows:[{team:'X',rank:1,points:2}]}]},'s1234'),[]);
 assert.deepEqual(leagueStandingGroups([{team:'X',rank:1,points:2}],'s1234'),[]);
});
test('self-hosted studio art differs from missing photography and stays fixture-scoped',()=>{
 assert.equal(hasStudioAvatar('ykp909b88cf2a','ykm286e879c9c'),true);
 assert.equal(hasStudioAvatar('ykp909b88cf2a','ykm1c1728abac'),false);
 assert.match(avatarPath('ykpunknown','ykm286e879c9c'),/sh-placeholder/);
});
