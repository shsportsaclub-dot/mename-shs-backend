import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewFeedUrl } from '../scripts/review-live-feed.mjs';
test('the isolated review can read public scorecards, not arbitrary services, private faces or admin APIs',()=>{
  let u=reviewFeedUrl('/api/live',new URLSearchParams('token=ignored'));
  assert.equal(u.href,'https://scoring-heroes-api.onrender.com/api/live');
  u=reviewFeedUrl('/api/cric',new URLSearchParams({ep:'match_scorecard',id:'ykm92fe60542b',origin:'https://example.invalid',authorization:'ignored'}));
  assert.equal(u.href,'https://scoring-heroes-api.onrender.com/api/cric?ep=match_scorecard&id=ykm92fe60542b');
  assert.equal(reviewFeedUrl('/api/avatar-face',new URLSearchParams({playerId:'ykabc012'})),null);
  assert.equal(reviewFeedUrl('/api/cric',new URLSearchParams({ep:'match_scorecard',id:'../../unrelated'})),null);
  assert.equal(reviewFeedUrl('/api/cric',new URLSearchParams({ep:'unknown',id:'ykabc012'})),null);
});
