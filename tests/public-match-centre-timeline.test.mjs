import test from 'node:test';import assert from 'node:assert/strict';
import {fixtureDays,scheduleGroups} from '../public/sh-match-centre/fixtures-data.mjs';
test('uses weekdays and exact dates',()=>{
 assert.deepEqual(fixtureDays('2026-12-21').slice(2,5).map(x=>[x.id,x.weekday]),[['2026-12-20','Sun'],['2026-12-21','Mon'],['2026-12-22','Tue']]);
});
test('groups exact IST date into live, scheduled, and results',()=>{
 const m=(id,date,started,ended)=>({id,name:id,dateTimeGMT:date,started,ended});
 const a=scheduleGroups([m('wrong-day','2026-12-20T18:29:59Z',true,true),m('final','2026-12-20T18:30:00Z',true,true),m('next','2026-12-21T03:00:00Z',false,false),m('live','2026-12-21T02:00:00Z',true,false)],'2026-12-21');
 assert.deepEqual(a.map(x=>[x.phase,x.rows.map(y=>y.id)]),[['live',['live']],['scheduled',['next']],['result',['final']]]);
});
