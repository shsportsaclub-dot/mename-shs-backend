import test from 'node:test';
import assert from 'node:assert/strict';
import { yorker, shapeScore } from '../yorker-score.mjs';
const ok = body => async () => ({ ok: true, status: 200, json: async () => body });
test('guards: bad id, not enabled, no key never call upstream', async () => {
  process.env.YORKER_MATCH_IDS = '1'; process.env.YORKER_API_KEY = 'k';
  const boom = async () => { throw new Error('must not call'); };
  assert.equal((await yorker('score', 'abc', boom))[0], 400);
  assert.equal((await yorker('score', '2', boom))[0], 403);
  process.env.YORKER_API_KEY = '';
  assert.equal((await yorker('score', '1', boom))[0], 503);
});
test('score is shaped (no title) and cached; commentary keeps fielder', async () => {
  process.env.YORKER_MATCH_IDS = '7'; process.env.YORKER_API_KEY = 'k';
  let n = 0;
  const f = async () => { n++; return ok({ data: { match_id: '7', title: '^m Match', state: 'live', teams: [], this_over: ['1'] }, quota: { remaining: 9 } })(); };
  const [s, b] = await yorker('score', '7', f); await yorker('score', '7', f);
  assert.equal(s, 200); assert.equal(n, 1); assert.equal('title' in b, false); assert.equal(b.quota.remaining, 9);
  const [, c] = await yorker('commentary', '7', ok({ data: { match_id: '7', commentary: [{ id: '1.1.1', type: 'ball', wicket: true, dismissal: { how: 'caught', fielder: 'F', scorecard: null } }] } }));
  assert.equal(c.lines[0].dismissal.fielder, 'F'); assert.equal('scorecard' in c.lines[0].dismissal, false);
});
