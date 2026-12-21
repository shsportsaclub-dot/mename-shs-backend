import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

// The app calls apiBase()+'/geo', '/view' and '/viewers' (no /api prefix). They must reach the real routes,
// or the viewer's country is never known and the per-match "watching" counts stay empty.
test('short paths used by the app reach their API routes: /geo, /view, /viewers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-')), port = 8291;
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: path.join(dir, 'd.json'), SESSION_SECRET: 'x', TRACKER: '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
  const B = `http://127.0.0.1:${port}`;
  try {
    await new Promise(r => setTimeout(r, 1500));
    let r = await fetch(B + '/geo', { headers: { 'cf-ipcountry': 'IN' } }); assert.equal(r.status, 200); assert.equal((await r.json()).iso, 'IN');
    r = await fetch(B + '/view', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'm-test', vid: 'viewer12345' }) }); assert.equal(r.status, 200);
    r = await fetch(B + '/viewers'); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.ok, true); assert.equal(j.v['m-test'], 1);
    r = await fetch(B + '/viewersx'); assert.equal(r.status, 404);   // only the exact paths are mapped
  } finally { srv.kill(); }
});
