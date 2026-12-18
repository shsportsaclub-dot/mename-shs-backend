import test from 'node:test';
import assert from 'node:assert/strict';
import {liveRates,teamsOf,railMatches,chronologicalMatch} from '../public/sh-match-centre/match-identity.mjs';
const first={inning:'Bangladesh Women Inning 1',r:219,w:5,o:50}, second={inning:'New Zealand Women Inning 2',r:6,w:0,o:3};
const match={id:'nz',type:'odi',started:true,ended:false,status:'New Zealand Women need 214 runs in 282 balls'};
test('current rate from legal balls, target and required rate from mutually agreeing innings and equation',()=>{
 assert.deepEqual(liveRates({...match,score:[first,second]}),{crr:'2.00',target:220,rrr:'4.55'});
 assert.equal(liveRates({...match,score:[{...first,r:149,o:40}]}).target,null);
 assert.equal(liveRates({...match,score:[{...first,r:149,o:40},second]}).target,null);
 assert.equal(liveRates({...match,score:[first,second],status:'New Zealand Women need 214 runs in 289 balls'}).rrr,null);
});
test('accepts explicit adjusted target and legal-ball allocation, not unconfirmed comparison',()=>{
 const x={...match,score:[{...first,o:40},{...second,target:200,allocatedBalls:240}],status:'Revised target'};
 assert.equal(liveRates(x).rrr,'5.24');
 assert.equal(liveRates({...x,ended:true}).rrr,null);
});
test('uses exact feed identity only and refuses arbitrary image URLs',()=>{
 const x={...match,teams:[{name:'New Zealand Women',short:'NZ-W',img:'https://score.yorker99.com/assets/flag-nz.svg'},{name:'Bangladesh Women',img:'https://other.org/logo.svg'}],score:[first,second]};
 const [a,b]=teamsOf(x);assert.equal(a.score,'6/0 (3)');assert.match(a.image,/flag-nz/);assert.equal(b.image,'');assert.equal(b.score,'219/5 (50)');
 assert.deepEqual(railMatches([x,x,{id:'next',started:false,ended:false},{id:'old',ended:true}],'nz').map(m=>m.id),['nz','next','old']);
});
test('orders a provider array that lists the chasing team first',()=>{
 const out=chronologicalMatch({...match,score:[second,first]});
 assert.deepEqual(out.score,[first,second]);assert.equal(liveRates(out).rrr,'4.55');
 const partial={...match,score:[first]};assert.equal(chronologicalMatch(partial),partial);
});
test('uses sourced NZ target and corrects duplicate innings labels only on its exact score fingerprint',()=>{
 const a={...first,r:224,w:7}, b={...second,inning:'New Zealand Women Inning 1',r:11};
 const m={...match,id:'ykm65d015dfea',score:[b,a],status:'New Zealand Women need 205 runs in 277 balls'};
 const ordered=chronologicalMatch(m);
 assert.equal(ordered.score[1].inning,'New Zealand Women Inning 2');
 assert.deepEqual(liveRates(ordered),{crr:'3.67',target:225,rrr:'4.55'});
 assert.equal(liveRates(chronologicalMatch({...m,score:[a]})).rrr,null);
 assert.equal(liveRates(chronologicalMatch({...m,score:[b,{...a,r:149,o:40}]})).target,225);
});
test('verified target remains visible against a stale first innings without inventing a required rate',()=>{
 const m={...match,id:'ykm65d015dfea',score:[{...first,r:149,o:40}]};
 assert.deepEqual(liveRates(m),{crr:'3.73',target:225,rrr:null});
 assert.equal(liveRates({...m,score:[{...first,r:226,w:7,o:50}]}).target,null);
});
