
const assert=(await import('node:assert/strict')).default;
import {buildPitchImpact as build} from "../public/sh-match-centre/pitch-impact.mjs";
const fixture={venueId:'A',format:'T20',before:'2026-12-17T20:00:00Z'};
const base={verified:true, source:'SH',venueId:'A',format:'T20',completed:true,endedAt:'2026-12-16T19:00:00Z',targetAdjusted:false,resultKind:'WIN',winnerTeamId:'B',innings:[{complete:true,isSuperOver:false,number:1,teamId:'A',runs:129},{complete:true,isSuperOver:false,number:2,teamId:'B',runs:130}],playerStats:[{playerId:'P',runs:26,ballsFaced:20}]};
const got=build({...fixture,archive:[{...base,matchId:'1'},{...base,matchId:'2'},{...base,matchId:'3'},{...base,matchId:'4',format:'ODI'},{...base,matchId:'5',venueId:'a'},{...base,matchId:'6',verified:false},{...base,matchId:'7',endedAt:'2026-12-17T20:00:00Z'}],confirmedXI:[{playerId:'P',confirmed:true,name:'P',role:'batting all-rounder'}]});
assert.equal(got.sample.completed,3);assert.equal(got.records.averageFirstInnings,129);assert.equal(got.records.highestChase,130);assert.equal(got.records.lowestDefended,null);assert.equal(got.impactBatters[0].total,78);assert.deepEqual(got.impactBowlers,[]);
assert.deepEqual(Object.values(build().records),[null,null,null,null]);assert.equal(build({...fixture,archive:[{...base,matchId:'1'},{...base,matchId:'1'}]}).sample.completed,0);
assert.equal(build({...fixture,archive:[{...base,matchId:'2',targetAdjusted:true}]}).records.highestChase,null);
console.log('Verified: blank, venue/format/status/time/verified filtering, duplicate/adjusted exclusion, small-sample gate, batting qualification and chase totals');

const observation={verified:true,source:'SH curator',venueId:'A',observedAt:'2026-12-17T20:02:00Z'};
const prof=build({...fixture,asOf:'2026-12-17T20:03:00Z',pitchEvidence:{matchId:'M',soil:{...observation,value:'Red Soil'},surface:{...observation,value:'Wet',matchId:'Other'},turf:{...observation,value:'Unknown'}}});
assert.equal(prof.pitch.soil.value,'Red Soil');
assert.equal(prof.pitch.surface,undefined);
assert.equal(prof.pitch.turf,undefined);
const f={...fixture,archive:[{...base,matchId:'1'},{...base,matchId:'2'}],confirmedXI:[{playerId:'P',confirmed:true,name:'P',role:'batter'}]};
assert.equal(build(f).impactBatters.length,0);
assert.equal(build({...f,archive:[...f.archive,{...base,matchId:'3'}],confirmedXI:[{...f.confirmedXI[0],confirmed:false}]}).impactBatters.length,0);
