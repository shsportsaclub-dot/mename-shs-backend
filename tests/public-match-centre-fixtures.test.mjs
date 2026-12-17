import test from 'node:test';
import assert from 'node:assert/strict';
import {bucketFixtures,istDay} from '../public/sh-match-centre/fixtures-data.mjs';
const m=(id,time,status)=>({id,name:id,seriesId:'league',dateTimeGMT:time,...status});
const live={started:true,ended:false}, upcoming={started:false,ended:false}, result={started:true,ended:true};
test('today follows IST midnight and today only includes explicit states',()=>{
 const x=bucketFixtures([m('old','2026-12-17T18:29:59',result),m('today','2026-12-17T18:30:00',upcoming),m('live','2026-12-17T12:00:00',live),m('unknown','2026-12-18T01:00:00',{})],'2026-12-18',Date.parse('2026-12-17T18:30:00Z'));
 assert.deepEqual(x.today.map(y=>y.id),['today']);
 assert.deepEqual(x.live.map(y=>y.id),['live']);
 assert.deepEqual(x.upcoming.map(y=>y.id),['today']);
});
test('does not list delayed past fixtures as upcoming and only uses dated schedule records',()=>{
 const x=bucketFixtures([m('late','2026-12-18T01:00:00',upcoming),m('next','2026-12-18T03:00:00',upcoming),m('missing','',upcoming)],'2026-12-18',Date.parse('2026-12-18T02:00:00Z'));
 assert.deepEqual(x.schedule.map(y=>y.id),['late','next']);
 assert.deepEqual(x.upcoming.map(y=>y.id),['next']);
 assert.equal(istDay(new Date('2026-12-17T18:30:00Z')),'2026-12-18');
});
