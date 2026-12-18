import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtureMatchDetails,fixtureSquads} from '../public/sh-match-centre/fixture-match-details.mjs';
const m={id:'ykm8fbb6b622a',seriesId:'s31fcb5c493',date:'2026-12-18'};
test('enrichment is pinned to exact fixture and named regions',()=>{
 assert.equal(fixtureMatchDetails({...m,date:'2026-12-21'}),null);
 assert.equal(fixtureMatchDetails(m).broadcast.indiaTV,'Eurosport');
 assert.equal(fixtureMatchDetails(m).staff[1].headCoach,'Tim Paine');
});
test('shows both match squads and does not mistake twelve names for an XI',()=>{
 const j={id:m.id,squads:[{teamName:'Adelaide Strikers',playingXiKnown:false,players:[{id:'ykp138033bf56',name:'Matthew Short',playing:true}]}]};
 const [stars,strikers]=fixtureSquads(m,j);
 assert.deepEqual([stars.players.length,strikers.players.length],[14,14]);
 assert.equal(stars.reportedXI.length,11);
 assert.equal(strikers.reportedXI.length,0);
 assert.equal(strikers.players.find(x=>x.name==='Matthew Short').id,'ykp138033bf56');
});
