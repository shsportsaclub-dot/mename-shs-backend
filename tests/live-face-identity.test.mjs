import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoles, playerKey, lockFace, lookupFace} from '../public/vendor/sh-live-face-id.mjs';
import {matchTeamKits} from '../public/vendor/shfixturekits.js';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('identity publishes immediately without waiting for photos; late results cannot restore the last player', async()=>{
 const slow=deferred(), fast=deferred(), out=[];
 const role=createRoles((who,value)=>out.push([who,value]), p=>p.id==='ykold'?slow.promise:fast.promise);
 const one=role.set('bat',{id:'ykold',name:'Same Name'});
 assert.equal(out[0][1].id,'ykold');
 const two=role.set('bat',{id:'yknew',name:'Same Name'});
 assert.equal(out[1][1].id,'yknew');
 fast.resolve({skin:'#c0ffee'}); await two;
 slow.resolve({skin:'#ff0000'}); await one;
 assert.deepEqual(out.map(([who,p])=>[who,p.id,p.skin]),[['bat','ykold',undefined],['bat','yknew',undefined],['bat','yknew','#c0ffee']]);
 role.set('bat',null);
 assert.equal(out.at(-1)[1].id,'');
});
test('player face only resolves by exact approved provider ID and current locked revision',()=>{
 const db={faceTex:{p:{img:'approved',locked:1,t:7,lockedAt:11},draft:{img:'not approved',t:9}}};
 assert.equal(playerKey('   '),''); assert.equal(playerKey('42'),''); assert.equal(playerKey('ykab012'),'ykab012');
 assert.equal(lookupFace(db,'ykother'),null);
 assert.equal(lockFace(db,'ykab012','draft'),false);
 assert.equal(lockFace(db,'ykab012','p'),true);
 assert.equal(lookupFace(db,'ykab012')?.img,'approved');
 assert.equal(lockFace(db,'ykother','p'),false,'must not assign one legacy record to a namesake');
 assert.equal(lookupFace(db,'ykother'),null);
 db.faceTex.p={img:'different face',locked:1,t:8,lockedAt:12};
 assert.equal(lookupFace(db,'ykab012'),null,'changed record needs explicit approval');
});
test('both sides use Test whites, without color overrides or losing existing T20 kits',()=>{
 const A={name:'Perth Scorchers',col:'#ed7027'},B={name:'Melbourne Renegades',col:'#ce2028'};
 const whites=matchTeamKits({type:'women test'},A,B);
 assert.equal(whites.A.shirt,whites.B.shirt);
 assert.equal(whites.A.id,'test-whites');
 assert.equal(whites.B.collar,'#eeece4');
 assert.equal(matchTeamKits({id:'ykm480b57c493',type:'T20'},A,B).A.id,'chennai-scorchers');
 assert.equal(matchTeamKits({id:'other',type:'ODI'},A,B),null);
});
