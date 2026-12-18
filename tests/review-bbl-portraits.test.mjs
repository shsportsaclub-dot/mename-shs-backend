import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewPortrait} from '../public/sh-match-centre/review-profile-assets.mjs';
const p={id:'ykp455faafa03',name:'Elsa Hunter',team:'Sydney Sixers Women',division:'WOMEN'};
test('WBBL portrait is exact and separated from BBL',()=>{
 assert.match(reviewPortrait(p),/\/portrait\/ykp455faafa03\.png$/);
 assert.equal(reviewPortrait({...p,division:'MEN'}),null);
 assert.equal(reviewPortrait({...p,name:'Different Name'}),null);
 assert.equal(reviewPortrait({...p,team:'Brisbane Heat Women'}),null);
});
test('preserves old portraits and uses exact male ID',()=>{
 assert.match(reviewPortrait({id:'ykp0061365035',name:'Glenn Maxwell',team:'Melbourne Stars',division:'MEN'}),/glenn-maxwell-studio\.webp$/);
 assert.match(reviewPortrait({id:'ykp67cfc3b0a2',name:'Marnus Labuschagne',team:'Brisbane Heat',division:'MEN'}),/ykp67cfc3b0a2\.png$/);
});
import {fixtureDivision} from '../public/sh-match-centre/sh-gender-division.mjs';
test('archived fixture uses only its exact journal division',()=>{
 const journal={id:'match-a',mi:{series:'Womens Big Bash League 2026'},squads:[{teamName:'Brisbane Heat Women'},{teamName:'Perth Scorchers Women'}]};
 assert.equal(fixtureDivision(null,journal,'match-a').division,'WOMEN');
 assert.equal(fixtureDivision(null,journal,'match-b').division,'UNKNOWN');
 assert.equal(fixtureDivision({id:'match-a',women:false},journal,'match-a').division,'UNKNOWN');
});
