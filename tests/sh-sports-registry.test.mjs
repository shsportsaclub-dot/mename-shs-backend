import {strict as a} from 'node:assert';
import {test} from 'node:test';
import {sportsRegistry,resolveSport,browseSports,bindSportsFeeds} from '../integrations/sh-sports-registry.mjs';
test('100 unique entries and unambiguous normalized aliases',()=>{
 a.equal(sportsRegistry.length,100);
 a.equal(new Set(sportsRegistry.map(s=>s.id)).size,100);
 for(const s of sportsRegistry)for(const k of [s.id,s.name,...s.aliases]) a.equal(resolveSport(k)?.id,s.id);
 a.equal(resolveSport('  FOOTBall (Soccer)  ')?.id,'football');
 a.equal(resolveSport('PICKLE ball')?.id,'pickleball');
 a.equal(resolveSport('unknown sport'),null);
});
test('editorial regional browse orders retain every sport without ranking claims',()=>{
 const india=browseSports({region:'india'}),world=browseSports({region:'world'});
 a.equal(india.length,100);a.equal(world.length,100);
 a.equal(india[0].id,'cricket');a.equal(world[0].id,'football');
 a.ok(india.findIndex(s=>s.id==='kabaddi')<world.findIndex(s=>s.id==='kabaddi'));
 a.ok(browseSports({category:'water'}).every(s=>s.category==='water'));
 a.deepEqual(browseSports({query:'KHO KHO'}).map(s=>s.id),['kho-kho']);
});
test('feeds are opt-in, undeclared or stale data never becomes live',async()=>{
 let calls=0;
 const api=bindSportsFeeds({cricket:{delivery:true,read:async({mode})=>{calls++;return {records:[{id:'match-1',phase:'LIVE'}],current:mode==='live'};}}, football:{live:true,read:async()=>({records:[{id:'f',phase:'LIVE'}],current:false})}});
 a.deepEqual(await api.read('cricket',{mode:'live'}),{status:'unsupported',records:[]});
 a.equal(calls,0);
 a.equal((await api.read('football',{mode:'live'})).status,'unavailable');
 a.equal((await api.read('cricket',{mode:'delivery'})).status,'ok');
 a.equal(calls,1);
 a.equal(api.capabilities('badminton').live,false);
 a.equal((await api.read('unknown',{mode:'live'})).status,'unknown-sport');
});
