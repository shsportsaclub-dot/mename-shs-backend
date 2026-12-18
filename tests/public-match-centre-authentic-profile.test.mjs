import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewPortrait,matchViewTab} from '../public/sh-match-centre/review-profile-assets.mjs';
test('direct info links resolve and unrelated tabs are unchanged',()=>{
 assert.equal(matchViewTab('?tab=info'),'t-info');
 assert.equal(matchViewTab('?tab=points'),'t-points');
 assert.equal(matchViewTab('?tab=bogus'),'t-live');
});
test('only exact team licensed portrait is used and arbitrary guesses are not',()=>{
 const p={name:'Glenn Maxwell',team:'Melbourne Stars'};
 assert.match(reviewPortrait(p,'ykm8fbb6b622a'),/glenn-maxwell-studio\.webp$/);
 assert.equal(reviewPortrait({...p,team:'Adelaide Strikers'},'ykm8fbb6b622a'),null);
 assert.equal(reviewPortrait(p,'wrong'),null);
 assert.equal(reviewPortrait({...p,name:'Paul Walter'},'ykm8fbb6b622a'),null);
});
