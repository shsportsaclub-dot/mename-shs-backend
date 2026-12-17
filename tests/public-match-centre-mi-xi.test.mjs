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
const dcNames=[
 ['ykp2b4fd4b41f','Philip Salt'],['ykp106b1c8659','Faf du Plessis'],['ykpe56c5185a6','Rehan Ahmed'],
 ['ykp2fd780b6bd','Tom Moores'],['ykp1b839ac2f6','Hassan Khan'],['ykpcbbda0becd','Rovman Powell'],['ykp45056a2a6f','Karim Janat'],
 ['ykpc80ea4631b','Noor Ahmad'],['ykp559d0f8446','Muhammad Arfan'],['ykp5ca426894a','Zuhaib Zubair'],['ykpab020b420c','Mustafizur Rahman']
];
const wood={id:'ykpa2039ad242',name:'Luke Wood'};
const dcPlayers=[...dcNames,[wood.id,wood.name]].map(([id,name])=>({id,name,playing:true,role:'Bowler'}));
const dc={teamName:'Dubai Capitals',playingXiKnown:true,players:dcPlayers};
test('both 12-player feeds preserve the verified opening XI and separate recorded later participants',()=>{
 const perera={id:'ykpdd1e411e92',name:'Kusal Perera',playing:true};
 const journal={id:'ykm1c1728abac',sc:{scorecard:[{batting:[{batsman:perera,r:0,b:1}],bowling:[{bowler:wood,o:1,w:2}]}]}};
 const [a,b]=squadView([{...mi,players:[...players.slice(0,11),perera]},dc],journal.id,journal);
 assert.equal(a.xi.length,11);
 assert.deepEqual(b.xi.map(p=>p.name),dcNames.map(x=>x[1]));
 assert.deepEqual(a.additional.map(p=>p.name),['Kusal Perera']);
 assert.deepEqual(b.additional.map(p=>p.name),['Luke Wood']);
 assert.deepEqual(squadView([dc],journal.id,{...journal,id:'other'})[0].additional,[]);
});
