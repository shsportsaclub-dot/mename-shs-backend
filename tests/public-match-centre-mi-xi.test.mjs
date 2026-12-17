import test from 'node:test';
import assert from 'node:assert/strict';
import {squadView} from '../public/sh-match-centre/details.mjs';
const names=[
 ['ykpb4a6eec11a','KS Bharat'],['ykp9ff1f7398f','Muhammad Waseem'],['ykp9b4c1cd4a1','Nicholas Pooran'],
 ['ykp60ee38ee2d','Zain Ul Abidin'],['ykp1dabf98a5a','Kieron Pollard'],['ykp52eeed833a','Sherfane Rutherford'],
 ['ykp418a333bf8','Rashid Khan'],['ykp7511288070','Romario Shepherd'],['ykp6555c28103','Chris Jordan'],
 ['ykpd2239a0436','Allah Mohammad Ghazanfar'],['ykp19d7df3594','Fazalhaq Farooqi']
];
const players=[...names,[ 'ykpcab1ddb03c','Ross Adair']].map(([id,name])=>({id,name,playing:true,role:'Batter'}));
const mi={teamName:'MI Emirates',playingXiKnown:false,players};
test('recover only the 11 players in the official exact-fixture MI lineup',()=>{
 const [v]=squadView([mi],'ykm1c1728abac');
 assert.deepEqual(v.xi.map(p=>p.name),names.map(x=>x[1]));
 assert.equal(v.xi[0].role,'Wicketkeeper · Batter');
 assert.equal(v.xiSource,'official-scorecard');
});
test('reject other fixture, incomplete crosswalk, or same ID with changed name',()=>{
 assert.equal(squadView([mi],'ykm123')[0].xi.length,0);
 assert.equal(squadView([{...mi,players:players.slice(1)}],'ykm1c1728abac')[0].xi.length,0);
 assert.equal(squadView([{...mi,players:[{...players[0],name:'Another player'},...players.slice(1)]}],'ykm1c1728abac')[0].xi.length,0);
});
