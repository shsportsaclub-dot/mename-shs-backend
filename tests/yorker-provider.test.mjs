import test from 'node:test';
import assert from 'node:assert/strict';
process.env.YORKER_API_KEY = ' "k" ';
const P = await import('../yorker-provider.mjs');
const T = [{ id: 'ta', name: 'South Africa A', short: 'SA-A' }, { id: 'tb', name: 'England A', short: 'ENG-A' }];
const item = { id: 'mabc123', state: 'live', format: 'One Day', format_group: 'one-day', gender: 'men', series: { name: 'ENG-A tour' }, venue: 'City Oval', start_time: '2026-12-01T07:30:01.000Z', teams: T, status: 'x', innings: [{ number: 1, team_id: 'ta', runs: 282, wickets: 6, overs: '50.0' }, { number: 2, team_id: 'tb', runs: 52, wickets: 2, overs: '9.1' }] };
const pl = id => ({ id, name: 'P ' + id });
const routes = {
  '/matches?limit=80': [item, { ...item, id: 'mold', state: 'finished' }],
  '/matches/mabc123': { ...item, venue: { name: 'City Oval' }, toss: null, squads: [{ team: T[0], players: [{ ...pl('p1'), captain: true, wicketkeeper: false }] }] },
  '/matches/mabc123/scorecard': { innings: [{ number: 1, team: T[0], runs: 282, wickets: 6, overs: '50.0', run_rate: 5.6, extras: { total: 15, byes: 0, leg_byes: 2, wides: 11, no_balls: 2, penalty: 0 },
    batting: [{ player: pl('p1'), runs: 47, balls: 58, fours: 3, sixes: 3, strike_rate: 81, out: true, dismissal: { kind: 'caught', text: 'c X b Y', bowler: pl('p9'), fielders: [pl('p8')] } }],
    bowling: [{ player: pl('p9'), overs: '8.0', maidens: 0, runs: 46, wickets: 1, economy: 5.75 }], fall_of_wickets: [{ wicket: 1, score: 26, over: '3.6', player: pl('p1') }], partnerships: [], did_not_bat: [pl('p7')] }] },
  '/matches/mabc123/commentary?limit=500': { commentary: [{ id: '2.8.6', type: 'ball', innings: 2, over: '8.6', text: 'dot', runs: 0, value: '0', wicket: false, batter: 'B', bowler: 'C' }, { id: '2.8.5', type: 'ball', innings: 2, over: '8.5', text: 'FOUR', runs: 4, value: '4', four: true }, { id: '2.9.0', type: 'over', innings: 2, over: '9.0', text: 'End' }] }
};
const f = async u => { const p = String(u).replace('https://score.yorker99.com/v1', ''); assert.ok(routes[p], 'unexpected ' + p); return { ok: true, status: 200, json: async () => ({ ok: true, data: routes[p], meta: { quota: { limit: 1000, used: 3, remaining: 997 } } }) }; };
test('isYk', () => { assert.ok(P.isYk('ykmabc123')); assert.ok(!P.isYk('yk')); assert.ok(!P.isYk('abc')); assert.ok(!P.isYk('yk1;x')); });
test('list: live first, app shape', async () => { const m = await P.liveMatches(f); assert.equal(m[0].id, 'ykmabc123'); assert.equal(m[0].type, 'odi'); assert.equal(m[0].started, true); assert.equal(m[1].ended, true); assert.equal(m[0].score[1].r, 52); assert.equal(m[0].name, 'South Africa A vs England A'); });
test('scorecard full', async () => { const s = await P.scorecard('ykmabc123', f); const i = s.scorecard[0]; assert.equal(i.batting[0]['4s'], 3); assert.equal(i.batting[0].bowler.name, 'P p9'); assert.equal(i.bowling[0].eco, 5.75); assert.equal(i.fow[0].score, 26); assert.equal(i.extras.w, 11); });
test('squad + info', async () => { const q = await P.squad('ykmabc123', f); assert.equal(q[0].players[0].role, 'Captain'); const i = await P.matchInfo('ykmabc123', f); assert.equal(i.venue, 'City Oval'); });
test('bbb oldest first, balls only', async () => { const b = await P.bbb('ykmabc123', f); assert.equal(b.length, 2); assert.equal(b[0].ball, 5); assert.equal(b[1].over, 8); assert.equal(b[0].four, true); });
test('BUSY (503) is retried once and then answered', async () => {
  let n = 0;
  const f2 = async () => (++n < 2 ? { ok: false, status: 503, json: async () => ({ ok: false, error: { code: 'BUSY' } }) } : { ok: true, status: 200, json: async () => ({ ok: true, data: [item], meta: {} }) });
  process.env.YORKER_LIST_LIMIT = '81'; const m = await P.liveMatches(f2); assert.equal(m.length, 1); assert.equal(n, 2);
});
test('finished match answers are kept for hours: one call, however many viewers', async () => {
  let calls = 0;
  const f3 = async u => { calls++; const p = String(u).replace('https://score.yorker99.com/v1', ''); return { ok: true, status: 200, json: async () => ({ ok: true, data: p.startsWith('/matches?') ? [{ ...item, id: 'mdone9', state: 'finished' }] : routes['/matches/mabc123/scorecard'], meta: {} }) }; };
  process.env.YORKER_LIST_LIMIT = '82';
  await P.liveMatches(f3);
  const before = calls;
  for (let i = 0; i < 50; i++) await P.scorecard('ykmdone9', f3);
  assert.ok(calls - before <= 2, 'calls after list: ' + (calls - before));   // scorecard + info once each, not 50 times
});
