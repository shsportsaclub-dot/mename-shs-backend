import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchTeamKits} from '../public/vendor/shfixturekits.js';
import {matchClothFit,matchTrouserHex} from '../public/vendor/shmatch-fit.js';

const fixture={id:'ykme965c08864',type:'odi'};
const sa={name:'South Australian Scorpions'}, wa={name:'Western Australia Women'};
test('verified WNCL strips follow the team across innings and do not leak to other matches',()=>{
 const first=matchTeamKits(fixture,sa,wa), second=matchTeamKits(fixture,wa,sa);
 assert.equal(first?.A.id,'wncl-sa-1214');
 assert.equal(first?.B.id,'wncl-wa-1214');
 assert.equal(second.A,first.B); assert.equal(second.B,first.A);
 assert.equal(matchTeamKits(fixture,{name:'SA Scorpions Women'},wa)?.A,first.A,'match-info fallback uses the short SA name');
 assert.equal(first.A.shirt,'#c72237'); assert.equal(matchTrouserHex(first.A),'#17243e');
 assert.equal(first.B.shirt,'#edbd29'); assert.equal(matchTrouserHex(first.B),'#19202a');
 assert.equal(first.B.shade,first.B.trousers);
 assert.equal(matchTeamKits({...fixture,id:'another-match'},sa,wa),null);
 assert.equal(matchTeamKits({...fixture,type:'t20'},wa,sa),null);
 assert.equal(matchTeamKits(fixture,{name:'Australia Women'},sa),null);
 assert.equal(matchTeamKits({...fixture,type:'test'},wa,sa).A.id,'test-whites');
});
test('this match has clearance at the side and back waist, not a stretched-out hem',()=>{
 const ref={hem:.954,top:1.372,side:.265,centerZ:.013};
 const lower=[.143,1.025,-.064], old=matchClothFit(lower,ref,[],true);
 const loose=matchClothFit(lower,ref,[],true,'clean-waist');
 assert.ok(loose[0]-old[0]>.004&&loose[0]-old[0]<.02,'side seam hangs clear rather than pinching');
 assert.ok(old[2]-loose[2]>.002&&old[2]-loose[2]<.016,'back clears the waist without a balloon');
 assert.ok(loose[1]<lower[1]&&loose[1]>.99,'hem does not stretch far down into trousers');
 assert.deepEqual(matchClothFit([.086,1.333,.025],ref,[],true,'clean-waist'),[.086,1.333,.025]);
});
