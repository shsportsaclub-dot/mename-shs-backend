// After the match: our own live's recording is made public by itself, once per match, only when it is finished,
// processed and long enough; paid-pass matches, matches turned off and duplicates stay as they are. Fake YouTube API, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createYtPlanner } from '../yt-planner.mjs';

function fake(videos) {
  const calls = [];
  const fetchImpl = async (url, opt = {}) => {
    const u = new URL(url), p = u.pathname.replace('/youtube/v3/', ''), m = opt.method || 'GET'; calls.push(m + ' ' + p + (u.searchParams.get('id') ? ' ' + u.searchParams.get('id') : ''));
    const ok = j => new Response(JSON.stringify(j), { status: 200 });
    if (p === 'videos' && m === 'GET') return ok({ items: [videos[u.searchParams.get('id')]].filter(Boolean) });
    if (p === 'videos' && m === 'PUT') { const b = JSON.parse(opt.body); calls.push('BODY ' + JSON.stringify(b)); videos[b.id].status.privacyStatus = b.status.privacyStatus; return ok(b); }
    return new Response('{"error":{"message":"unexpected"}}', { status: 400 });
  };
  return { calls, fetchImpl };
}
const vid = (id, { end = true, proc = 'succeeded', dur = 'PT2H10M', priv = 'unlisted' } = {}) => ({ id, status: { privacyStatus: priv, uploadStatus: proc === 'succeeded' ? 'processed' : 'uploaded' }, processingDetails: { processingStatus: proc }, contentDetails: { duration: dur }, liveStreamingDetails: { actualStartTime: '2026-12-21T10:00:00Z', ...(end ? { actualEndTime: '2026-12-21T13:00:00Z' } : {}) } });
const item = (id, b, extra = {}) => ({ id, lang: 'hi', broadcast: b, aired: true, start: '2026-12-21T10:00:00Z', ...extra });
const make = (dbv, f, env = {}, matches = []) => createYtPlanner({ db: () => dbv, save: () => {}, env, accessToken: async () => 'tok', liveMatches: async () => ({ matches }), fetchImpl: f.fetchImpl, now: () => Date.parse('2026-12-21T14:00:00Z') });

test('finished, processed, long recording goes public once; the rest are left alone', async () => {
  const videos = { V1: vid('V1'), V2: vid('V2', { proc: 'processing' }), V3: vid('V3', { dur: 'PT4M' }), V4: vid('V4', { end: false }), V5: vid('V5'), V6: vid('V6'), V7: vid('V7'), V8: vid('V8') };
  const dbv = { streamGate: { w5: 'py1' }, ytAfterPublic: { on: true, off: { '6': { at: 1 } } }, ytPlan: { items: {
    '1|hi': item('1', 'V1'), '2|hi': item('2', 'V2'), '3|hi': item('3', 'V3'), '4|hi': item('4', 'V4'), '5|hi': item('5', 'V5'), '6|hi': item('6', 'V6'),
    '1|en': item('1', 'V7'),                     // a second live for match 1: must never be published too
    '8|hi': item('8', 'V8'),                     // match 8 is still being played
  } } };
  const f = fake(videos), yt = make(dbv, f, {}, [{ id: '8', ended: false }, { id: '1', ended: true }]);
  const n = await yt.publishFinished([{ id: '8', ended: false }, { id: '1', ended: true }]);
  const r = Object.fromEntries(Object.entries(dbv.ytPlan.items).map(([k, v]) => [k, v.pub || 'waiting']));
  assert.equal(n, 1);
  assert.deepEqual(r, { '1|hi': 'public', '2|hi': 'waiting', '3|hi': 'short', '4|hi': 'waiting', '5|hi': 'paid', '6|hi': 'off', '1|en': 'duplicate', '8|hi': 'waiting' });
  assert.equal(videos.V1.status.privacyStatus, 'public');
  for (const v of ['V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8']) assert.notEqual(videos[v].status.privacyStatus, 'public', v + ' stayed as it was');
  assert.equal(f.calls.filter(c => c.startsWith('PUT')).length, 1);
  assert.ok(!f.calls.some(c => / V5| V6| V7| V8/.test(c)), 'paid, switched-off, duplicate and still-playing matches are not even looked up');
  // the next round publishes nothing again, and V2 goes public once YouTube finished processing it
  videos.V2.processingDetails.processingStatus = 'succeeded';
  const L = [{ id: '8', ended: false }];
  assert.equal(await yt.publishFinished(L), 1);
  assert.equal(await yt.publishFinished(L), 0);
  assert.equal(f.calls.filter(c => c.startsWith('PUT')).length, 2);
  assert.deepEqual(dbv.ytPlan.published, { 1: 'V1', 2: 'V2' });
  assert.ok(yt.status().afterMatch.on);
});
test('switch off: nothing is published and lives use the normal privacy', async () => {
  const videos = { V1: vid('V1') }, dbv = { ytAfterPublic: { on: false }, ytPlan: { items: { '1|hi': item('1', 'V1') } } };
  const f = fake(videos), yt = make(dbv, f, { YT_PRIVACY: 'public' });
  assert.equal(await yt.publishFinished([]), 0); assert.equal(f.calls.length, 0);
  assert.equal(yt.status().afterMatch.livePrivacy, 'public');
  dbv.ytAfterPublic.on = true; assert.equal(yt.status().afterMatch.livePrivacy, 'unlisted');
  assert.equal(make({}, f, { YT_PRIVACY: 'private' }).status().afterMatch.livePrivacy, 'private');
  assert.equal(make({}, f, {}).status().afterMatch.on, false, 'off until the owner turns it on');
  assert.equal(make({}, f, { YT_AFTER_PUBLIC: '1' }).status().afterMatch.on, true);
});
