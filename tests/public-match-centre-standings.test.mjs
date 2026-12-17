import test from 'node:test';
import assert from 'node:assert/strict';
import {leagueStandingGroups,leagueSnapshots} from '../public/sh-match-centre/extra-tabs.mjs';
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
test('squad-loaded studio artwork is deterministic, offline and XML safe even without a portrait',()=>{
 const id='ykp1234567890',match='ykm1c1728abac';
 const player={name:'<bad> & Smith',team:'MI Emirates'};
 const src=avatarPath(id,match,player);
 assert.ok(src.startsWith('data:image/svg+xml,'));
 assert.equal(src,avatarPath(id,match,player));
 assert.doesNotMatch(decodeURIComponent(src),/<bad>|<image|<script/);
 assert.match(avatarPath('ykp909b88cf2a','ykm286e879c9c'),/\?v=studio-/);
});

test('verified BBL fallback carries all eight teams with a capture time',()=>{
 const capture=leagueSnapshots.s31fcb5c493;
 assert.ok(Number.isFinite(Date.parse(capture.at)));
 assert.equal(leagueStandingGroups(capture.data,'s31fcb5c493')[0].rows.length,8);
});
test('studio portraits have visible team colors and vary geometry by verified player ID',()=>{
 const match='ykm1c1728abac', named={name:'Identical Test Name',team:'MI Emirates'};
 const a=decodeURIComponent(avatarPath('ykpb4a6eec11a',match,named)), b=decodeURIComponent(avatarPath('ykp9b4c1cd4a1',match,named));
 assert.notEqual(a,b);
 assert.notEqual(a.match(/<path id="hair" d="([^"]+)/)?.[1],b.match(/<path id="hair" d="([^"]+)/)?.[1]);
 assert.match(a,/#214eac/);assert.match(a,/>MIE</);
 const c=decodeURIComponent(avatarPath('ykp106b1c8659',match,{name:'Faf du Plessis',team:'Dubai Capitals'}));
 assert.match(c,/#ae2348/);assert.match(c,/>DC</);assert.match(c,/Illustrated/);
});
