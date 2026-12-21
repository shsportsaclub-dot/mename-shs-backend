// Go Live fee: the super admin sets the prices (the amounts below are sample values for the test only), an organiser pays by UPI and
// sends the UTR, an admin confirms, and only then can the organiser go live. Nothing here touches a real payment: the UTRs are made up.
import test from 'node:test'; import assert from 'node:assert/strict'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
test('go live fee: admin prices, UPI payment, admin confirmation, then go live', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-')), port = 8311, file = path.join(dir, 'd.json'), SECRET = 'x';
  const sign = ph => { const b = Buffer.from(JSON.stringify({ p: ph, e: Date.now() + 1e9, i: Date.now() })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url'); };
  fs.writeFileSync(file, JSON.stringify({ users: { '9000000010': { nick: 'Boss', role: 'admin' }, '9000000011': { nick: 'Org A', role: 'scorer' }, '9000000012': { nick: 'Org B', role: 'scorer' }, '9000000013': { nick: 'Fan', role: 'viewer' } }, shared: {} }));
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: file, SESSION_SECRET: SECRET, TRACKER: '0', IPTV_PLAYLISTS: 'https://127.0.0.1:1/none.m3u' }, stdio: 'ignore' });
  const B = `http://127.0.0.1:${port}`, T = { ad: sign('9000000010'), a: sign('9000000011'), b: sign('9000000012'), f: sign('9000000013') };
  const call = async (m, p, tk, body) => { const r = await fetch(B + p, { method: m, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined }); return [r.status, await r.json().catch(() => ({}))]; };
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/golive/fee'); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
    let st, j;
    // off by default: everyone streams free
    [st, j] = await call('GET', '/api/golive/fee', T.a); assert.equal(j.fee.on, false);
    [st, j] = await call('POST', '/api/streams', T.a, { key: 'mfree1', url: 'https://www.youtube.com/live/free1' }); assert.equal(st, 200);
    [st, j] = await call('POST', '/api/golive/start', T.a, { key: 'mfree1', opt: 'own' }); assert.equal(j.free, true);
    // only the super admin sets the prices, and both prices and a UPI ID are needed to turn it on
    [st] = await call('POST', '/api/golive/fee', T.a, { on: true, ours: 20, own: 50, upi: 'x@ok' }); assert.equal(st, 403);
    [st, j] = await call('POST', '/api/golive/fee', T.ad, { on: true, ours: 20, upi: 'owner@okbank' }); assert.equal(st, 400);
    [st, j] = await call('POST', '/api/golive/fee', T.ad, { on: true, ours: 20, own: 50, upi: 'not-upi' }); assert.equal(st, 400);
    [st, j] = await call('POST', '/api/golive/fee', T.ad, { on: true, ours: '20', own: '50', upi: 'owner@okbank', payee: 'Scoring Heroes', note: 'Sample note' }); assert.equal(st, 200);
    assert.deepEqual([j.fee.on, j.fee.ours, j.fee.own, j.fee.upi], [true, 2000, 5000, 'owner@okbank']);
    [st, j] = await call('GET', '/api/golive/fee', T.a); assert.equal(j.fee.upi, undefined, 'organisers do not see the raw settings');
    // locked now: an organiser cannot save a stream link before paying
    [st, j] = await call('GET', '/api/golive/status?key=mm1', T.a); assert.deepEqual([j.need, j.unlocked], [true, false]);
    [st, j] = await call('POST', '/api/streams', T.a, { key: 'mm1', url: 'https://www.youtube.com/live/own1' }); assert.equal(st, 402); assert.equal(j.golive, true);
    [st] = await call('POST', '/api/golive/start', T.f, { key: 'mm1', opt: 'own' }); assert.equal(st, 403, 'viewers cannot go live');
    [st] = await call('POST', '/api/golive/start', T.a, { key: 'mm1', opt: 'tv' }); assert.equal(st, 400);
    // the admin streams free
    [st] = await call('POST', '/api/streams', T.ad, { key: 'madmin', url: 'https://www.youtube.com/live/adm' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/status?key=madmin', T.ad); assert.deepEqual([j.need, j.unlocked], [false, true]);
    // own channel costs the own price; the same request twice reuses one charge
    [st, j] = await call('POST', '/api/golive/start', T.a, { key: 'mm1', opt: 'own' }); assert.equal(st, 200); assert.equal(j.amount, 5000); const ch = j.charge;
    [st, j] = await call('POST', '/api/golive/start', T.a, { key: 'mm1', opt: 'own' }); assert.equal(j.charge, ch);
    [st, j] = await call('GET', '/api/pay/charge?id=' + ch, T.a); assert.equal(j.charge.upi, 'owner@okbank'); assert.equal(j.charge.amount, 5000); assert.equal(j.charge.kind, 'golive'); assert.match(j.charge.title, /own channel/);
    // the organiser pays and sends a (made-up) UTR: still locked until the admin confirms
    [st, j] = await call('POST', '/api/pay/submit', T.a, { id: ch, utr: '111122223333' }); assert.equal(st, 200); const sid = j.id;
    [st, j] = await call('GET', '/api/golive/status?key=mm1', T.a); assert.deepEqual([j.status, j.unlocked], ['submitted', false]);
    [st] = await call('POST', '/api/streams', T.a, { key: 'mm1', url: 'https://www.youtube.com/live/own1' }); assert.equal(st, 402);
    [st, j] = await call('POST', '/api/golive/start', T.a, { key: 'mm1', opt: 'ours' }); assert.equal(st, 409); assert.equal(j.charge, ch);
    // the admin sees it in the payments list, another organiser cannot decide it
    [st] = await call('GET', '/api/golive/payments', T.a); assert.equal(st, 403);
    [st, j] = await call('GET', '/api/golive/payments', T.ad); assert.equal(j.items.length, 1); assert.equal(j.totals.waiting, 1); assert.equal(j.items[0].subs[0].utr, '111122223333');
    [st] = await call('POST', '/api/pay/decide', T.b, { id: ch, sid, status: 'confirmed' }); assert.equal(st, 403);
    [st] = await call('POST', '/api/pay/decide', T.ad, { id: ch, sid, status: 'confirmed' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/status?key=mm1', T.a); assert.deepEqual([j.status, j.unlocked, j.opt], ['confirmed', true, 'own']);
    [st] = await call('POST', '/api/streams', T.a, { key: 'mm1', url: 'https://www.youtube.com/live/own1' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/payments', T.ad); assert.deepEqual([j.totals.confirmed, j.totals.rupees, j.totals.waiting], [1, 50, 0]);
    // the fee is per match: another match is locked again, and another organiser's payment does not unlock it
    [st] = await call('POST', '/api/streams', T.a, { key: 'mm2', url: 'https://www.youtube.com/live/own2' }); assert.equal(st, 402);
    [st] = await call('POST', '/api/streams', T.b, { key: 'mm1', url: 'https://www.youtube.com/live/own9' }); assert.equal(st, 402);
    // our channel: cheaper, the organiser does not get the link box; the admin gives the stream key and puts the watch link on the match
    [st, j] = await call('POST', '/api/golive/start', T.b, { key: 'mm3', opt: 'ours' }); assert.equal(j.amount, 2000); const c2 = j.charge;
    [st, j] = await call('POST', '/api/pay/submit', T.b, { id: c2, utr: '111122223333' }); assert.equal(st, 409, 'a UTR is used once');
    [st, j] = await call('POST', '/api/pay/submit', T.b, { id: c2, utr: '444455556666' }); const s2 = j.id;
    [st] = await call('POST', '/api/golive/attach', T.ad, { id: c2, watch: 'https://www.youtube.com/live/ours3' }); assert.equal(st, 400, 'confirm first');
    [st] = await call('POST', '/api/pay/decide', T.ad, { id: c2, sid: s2, status: 'rejected' }); assert.equal(st, 400, 'a reason is needed');
    [st] = await call('POST', '/api/pay/decide', T.ad, { id: c2, sid: s2, status: 'rejected', reason: 'Not in the bank' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/status?key=mm3', T.b); assert.deepEqual([j.status, j.why, j.unlocked], ['rejected', 'Not in the bank', false]);
    [st, j] = await call('POST', '/api/golive/start', T.b, { key: 'mm3', opt: 'ours' }); assert.equal(st, 200); assert.equal(j.charge, c2);
    [st, j] = await call('POST', '/api/pay/submit', T.b, { id: c2, utr: '777788889999' }); const s3 = j.id;
    [st] = await call('POST', '/api/pay/decide', T.ad, { id: c2, sid: s3, status: 'confirmed' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/status?key=mm3', T.b); assert.deepEqual([j.unlocked, j.opt, j.ingest], [true, 'ours', '']);
    [st, j] = await call('POST', '/api/streams', T.b, { key: 'mm3', url: 'https://www.youtube.com/live/own3' }); assert.equal(st, 402); assert.match(j.error, /Scoring Heroes channel/);
    [st] = await call('POST', '/api/golive/attach', T.b, { id: c2, watch: 'https://www.youtube.com/live/ours3' }); assert.equal(st, 403);
    [st] = await call('POST', '/api/golive/attach', T.ad, { id: c2, watch: 'https://www.youtube.com/live/ours3', ingest: 'abcd-efgh-ijkl-mnop' }); assert.equal(st, 200);
    [st, j] = await call('GET', '/api/golive/status?key=mm3', T.b); assert.deepEqual([j.ingest, j.watch], ['abcd-efgh-ijkl-mnop', 'https://www.youtube.com/live/ours3']);
    [st, j] = await call('GET', '/api/golive/status?key=mm3', T.a); assert.equal(j.ingest, undefined, 'the stream key is only for the organiser who paid');
    [st, j] = await call('GET', '/api/streams'); assert.equal(j.streams.mm3, 'https://www.youtube.com/live/ours3');
    // the admin turns it off: everyone streams free again, prices are kept for next time
    [st, j] = await call('POST', '/api/golive/fee', T.ad, { on: false }); assert.equal(j.fee.on, false); assert.equal(j.fee.ours, 2000);
    [st] = await call('POST', '/api/streams', T.a, { key: 'mm2', url: 'https://www.youtube.com/live/own2' }); assert.equal(st, 200);
    // the fee never touches the viewer side: watch options and viewing passes are unchanged
    [st, j] = await call('POST', '/api/watch-options', null, { match: { key: 'mm1', sport: 'cricket', teams: [{ name: 'A' }, { name: 'B' }] } }); assert.equal(j.play[0].url, 'https://www.youtube.com/live/own1');
  } finally { srv.kill(); }
});
