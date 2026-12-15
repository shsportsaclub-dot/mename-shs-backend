import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureKitById,matchTeamKits,studioKitById,addStudioShirtDetail,addStudioCollarDetail} from '../public/vendor/shfixturekits.js';

const T={Color:class{constructor(value){this.value=value}}};
const shader=()=>({uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>'});
test('studio kits do not become fixture presets and whites stay white',()=>{
 assert.equal(fixtureKitById('studio-sh'),null);
 assert.equal(studioKitById('other'),null);
 assert.equal(studioKitById('studio-sh').shirt,'#0b1d3a');
 assert.equal(studioKitById('studio-whites').trousers,'#f1f0e9');
 assert.equal(matchTeamKits({type:'test'},{},{})?.A.id,'test-whites');
});
test('detail uses rig-local up and antialiasing; micro knit is optional on mobile',()=>{
 const k=studioKitById('studio-sh'),r=shader(),y=shader();
 addStudioShirtDetail(T,r,k,{rocketbox:true,knit:true});
 addStudioShirtDetail(T,y,k,{rocketbox:false,knit:false});
 assert.match(r.vertexShader,/position\.x,position\.z,-position\.y/);
 assert.match(y.vertexShader,/shRest=position;/);
 assert.match(r.fragmentShader,/fwidth/);
 assert.match(r.fragmentShader,/shWeaveFade/);
 assert.doesNotMatch(y.fragmentShader,/shWeaveFade/);
 assert.strictEqual(r.uniforms.shStudioPiping.value.value,k.piping);
});
test('collar trim uses fitted mesh fall coordinate, not an overlaid ring',()=>{
 const s=shader(),k=studioKitById('studio-sh');
 addStudioCollarDetail(T,s,k);
 assert.match(s.vertexShader,/attribute float shCollarFall/);
 assert.match(s.fragmentShader,/fwidth\(shFallV\)/);
 assert.equal(s.uniforms.shCollarEdge.value.value,k.piping);
});
