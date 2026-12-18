import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewPortrait,matchViewTab} from '../public/sh-match-centre/review-profile-assets.mjs';
test('direct info links resolve and unrelated tabs are unchanged',()=>{
 assert.equal(matchViewTab('?tab=info'),'t-info');
 assert.equal(matchViewTab('?tab=points'),'t-points');
 assert.equal(matchViewTab('?tab=bogus'),'t-live');
});
test('approved face follows exact SH ID, team and division, not a fixture or name alone',()=>{
 const p={id:'ykp0061365035',name:'Glenn Maxwell',team:'Melbourne Stars',division:'MEN'};
 assert.match(reviewPortrait(p,'ykm8fbb6b622a'),/glenn-maxwell-studio\.webp$/);
 assert.equal(reviewPortrait(p,'second-fixture'),reviewPortrait(p,'ykm8fbb6b622a'));
 for(const bad of [{id:'wrong'},{id:undefined},{team:'Adelaide Strikers'},{division:'WOMEN'},{name:'Paul Walter'}])
  assert.equal(reviewPortrait({...p,...bad},'ykm8fbb6b622a'),null);
});
