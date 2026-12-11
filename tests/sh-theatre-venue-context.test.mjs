import test from 'node:test';
import assert from 'node:assert/strict';
import {findMatch, normalizeMatch} from '../public/virtual-next/feed.js';
import {resolveVenueLight} from '../public/virtual-next/venue-context.js';

const row = v => ({id:'yk-1',name:'India vs Australia',type:'Test',...v});
const current = now => Date.parse(now);
const resolve = async (raw,now) => {
 const match=normalizeMatch(row(raw));
 assert.ok(match?.venueContext,'SH match retains venue context');
 const {resolveVenueLight}=await import('../public/virtual-next/venue-context.js');
 return resolveVenueLight(match.venueContext,current(now));
};

test('confirmed live time changes at the venue, independent of viewer timezone',async()=>{
 const raw={dateTimeGMT:'2026-12-11T02:00:00',venueTimeZone:'Australia/Sydney',status:'Live'};
 assert.deepEqual(await resolve(raw,'2026-12-11T06:00:00Z'),{phase:'day',weather:null,source:'venue-clock-estimate'});
 assert.equal((await resolve(raw,'2026-12-11T07:00:00Z')).phase,'dusk');
 assert.equal((await resolve(raw,'2026-12-11T09:00:00Z')).phase,'night');
 assert.equal((await resolve(raw,'2026-12-12T00:00:00Z')).phase,'day');
});

test('upcoming and completed matches are anchored to match time, not viewer clock',async()=>{
 const base={dateTimeGMT:'2026-12-11T08:00:00Z',venueTimeZone:'Australia/Sydney'};
 assert.equal((await resolve({...base,status:'Match not started'},'2026-12-10T23:00:00Z')).phase,'night');
 assert.equal((await resolve({...base,status:'Scheduled',started:true},'2026-12-12T00:00:00Z')).phase,'night');
 assert.equal((await resolve({...base,status:'Live',ended:true},'2026-12-12T00:00:00Z')).phase,'night');
 assert.equal((await resolve({...base,status:'Finished',finishedAt:'2026-12-12T00:00:00Z'},'2026-12-12T09:00:00Z')).phase,'day');
});

test('sun observations apply only to the matching local date and supersede estimate',async()=>{
 const base={dateTimeGMT:'2026-12-11T02:00:00Z',venueTimeZone:'Asia/Kolkata',status:'Live',
  weather:{condition:'Cloudy',observedAt:'2026-12-11T12:00:00Z',sunriseAt:'2026-12-11T01:15:00Z',sunsetAt:'2026-12-11T11:20:00Z'}};
 assert.deepEqual(await resolve(base,'2026-12-11T12:05:00Z'),{phase:'night',weather:'Cloudy',source:'sun-times'});
 assert.deepEqual(await resolve(base,'2026-12-12T11:00:00Z'),{phase:'day',weather:null,source:'venue-clock-estimate'});
 assert.deepEqual(await resolve({...base,weather:{...base.weather,lightPhase:'day'}},'2026-12-11T12:05:00Z'),{phase:'day',weather:'Cloudy',source:'provider'});
});

test('exact trusted ground aliases and city carry a provenance and the correct zone',async()=>{
 const args={dateTimeGMT:'2026-12-11T08:00:00',status:'Upcoming'};
 for(const [venue,phase] of [['Eden Gardens, Kolkata','day'],['Wankhede Stadium','day'],['Arun Jaitley Stadium, Delhi','day'],
  ['Sydney Cricket Ground','night'],['Melbourne Cricket Ground, Melbourne','night'],['Optus Stadium, Perth','day']]){
  const result=await resolve({...args,venue},'2026-12-11T06:00:00Z');
  assert.deepEqual(result,{phase,weather:null,source:'venue-clock-estimate'},venue);
  assert.equal(normalizeMatch(row({...args,venue})).venueContext.zoneSource,'known-venue');
 }
 assert.equal((await resolve({...args,venue:'Sydney Cricket Ground, Perth'},'2026-12-11T06:00:00Z')).phase,'unknown');
 assert.equal((await resolve({...args,venue:'Australia'},'2026-12-11T06:00:00Z')).phase,'unknown');
 assert.equal((await resolve({...args,venue:'Perth Stadium Practice Nets'},'2026-12-11T06:00:00Z')).phase,'unknown');
});

test('explicit venue UTC offset works, but inferred browser/GMT zone and date-only time do not',async()=>{
 const clock={dateTimeGMT:'2026-12-11T12:38:00Z'};
 assert.equal((await resolve({...clock,venueUtcOffset:'+05:30'},'2026-12-11T02:00:00Z')).phase,'dusk');
 assert.equal((await resolve({...clock,venueTimeZone:'bad/place'},'2026-12-11T02:00:00Z')).phase,'unknown');
 assert.equal((await resolve({dateTimeGMT:'2026-12-11',venueTimeZone:'Asia/Kolkata'},'2026-12-11T02:00:00Z')).phase,'unknown');
 assert.equal((await resolve({dateTimeGMT:'2026-02-31T10:00:00Z',venueTimeZone:'Asia/Kolkata'},'2026-12-11T02:00:00Z')).phase,'unknown');
 assert.equal(normalizeMatch(row({status:'Rain delay'})).venueContext,undefined);
});

test('same-origin SH match info fallback keeps valid venue and structured weather fields',async()=>{
 const answers={
  '/api/live':{matches:[]},
  '/api/cric?ep=match_info&id=yk-1':{ok:true,data:row({dateTimeGMT:'2026-12-11T03:00:00Z',venue:{name:'Cricket Ground',timeZone:'Asia/Kolkata'},weather:{condition:'Clear'}})}
 };
 const match=await findMatch('yk-1',{fetcher:async path=>({ok:true,json:async()=>answers[path]})});
 assert.equal(match.venue,'Cricket Ground');
 assert.equal(match.venueContext.timeZone,'Asia/Kolkata');
 const {resolveVenueLight}=await import('../public/virtual-next/venue-context.js');
 assert.deepEqual(resolveVenueLight(match.venueContext,current('2026-12-30T00:00:00Z')),{phase:'day',weather:'Clear',source:'venue-clock-estimate'});
});

test('observed SH venue rows retain their UTC start without guessing weather',async()=>{
 const raw={id:'ykmdb6b6964a3', name:'India Women vs South Africa Women', type:'Test',
  dateTimeGMT:'2026-12-09T08:00:00',venue:"St George's Park, Gqeberha",
  status:'Day 3, South Africa Women trail by 76 runs',started:true,ended:false};
 const actual=normalizeMatch(raw).venueContext;
 assert.equal(actual.startAt,'2026-12-09T08:00:00.000Z');
 assert.equal(actual.timeZone,'Africa/Johannesburg');
 assert.equal(actual.live,true);
 const {resolveVenueLight}=await import('../public/virtual-next/venue-context.js');
 assert.deepEqual(resolveVenueLight(actual,current('2026-12-11T18:00:00Z')),
  {phase:'night',weather:null,source:'venue-clock-estimate'});
 assert.deepEqual(resolveVenueLight(actual,current('2026-12-12T08:00:00Z')),
  {phase:'day',weather:null,source:'venue-clock-estimate'});
 for(const [venue,timeZone] of [
  ['Sharjah Cricket Stadium, Sharjah','Asia/Dubai'],['Dubai International Cricket Stadium, Dubai','Asia/Dubai'],
  ['Nairobi Gymkhana Club Ground, Nairobi','Africa/Nairobi'],['Wanderers Stadium, Johannesburg','Africa/Johannesburg'],
  ['SuperSport Park, Centurion','Africa/Johannesburg'],['Pretoria','Africa/Johannesburg'],
  ['Kingsmead, Durban','Africa/Johannesburg']
 ]){
  const ctx=normalizeMatch({...raw,venue}).venueContext;
  assert.equal(ctx.timeZone,timeZone,venue);
  assert.equal(resolveVenueLight(ctx,current('2026-12-11T08:00:00Z')).weather,null,venue);
 }
});

test('active non-Test SH rows use the venue clock and exact city plus country labels',()=>{
 const row={started:true,ended:false,status:'Haryana Warriors need 143 runs',venue:'Gymkhana Club Ground, Nairobi Kenya',dateTimeGMT:'2026-12-11T11:30:00'};
 const ctx=normalizeMatch({...row,id:'chase-qa',teams:['London Giants','Haryana Warriors']})?.venueContext;
 assert.equal(ctx?.timeZone,'Africa/Nairobi');
 assert.equal(ctx?.live,true);
 assert.equal(resolveVenueLight(ctx,Date.parse('2026-12-11T17:00:00Z')).phase,'night');
 const done=normalizeMatch({...row,id:'chase-qa',teams:['London Giants','Haryana Warriors'],status:'London Giants won by 10 runs'})?.venueContext;
 assert.equal(done?.live,undefined);
});
