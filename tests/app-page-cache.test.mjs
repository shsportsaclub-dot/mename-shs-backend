// The 2.5 MB app page is compressed and revalidated with an ETag, so repeat visits cost a 304 instead of megabytes of Render bandwidth.
import test from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http';
test('app page: brotli/gzip, ETag, 304', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap-')), port = 8291, file = path.join(dir, 'd.json'); fs.writeFileSync(file, JSON.stringify({ users: {}, shared: {} }));
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(port), DATA_FILE: file, SESSION_SECRET: 'x', TRACKER: '0' }, stdio: 'ignore' });
  const get = (h) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/', headers: h }, r => { let n = 0; r.on('data', c => n += c.length); r.on('end', () => res({ status: r.statusCode, h: r.headers, n })); }).on('error', rej));
  try {
    await new Promise(r => setTimeout(r, 1800));
    const plain = await get({}); assert.equal(plain.status, 200); assert.ok(plain.n > 5e4 && plain.n < 1e6, `page ${plain.n}`);   // the big code lives in /app-js files
    const html = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: '/' }, r => { let b = ''; r.setEncoding('utf8'); r.on('data', c => b += c); r.on('end', () => res(b)); }).on('error', rej));
    const files = [...html.matchAll(/<script src="(\/app-js\/[0-9a-f]{20}\.js)"><\/script>/g)].map(m => m[1]); assert.ok(files.length >= 2, 'app code split into cached files');
    for (const f of files) {
      const js = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: f, headers: { 'accept-encoding': 'br' } }, r => { let n = 0; r.on('data', c => n += c.length); r.on('end', () => res({ status: r.statusCode, h: r.headers, n })); }).on('error', rej));
      assert.equal(js.status, 200); assert.equal(js.h['content-encoding'], 'br'); assert.match(js.h['cache-control'], /max-age=31536000.*immutable/); assert.match(js.h['content-type'], /javascript; charset=utf-8/);
    }
    const br = await get({ 'accept-encoding': 'br, gzip' }); assert.equal(br.h['content-encoding'], 'br'); assert.ok(br.n < plain.n * 0.8, `compressed ${br.n} vs ${plain.n}`);
    const gz = await get({ 'accept-encoding': 'gzip' }); assert.equal(gz.h['content-encoding'], 'gzip');
    assert.equal(br.h['cache-control'], 'no-cache'); assert.ok(br.h.etag);
    const nm = await get({ 'accept-encoding': 'br', 'if-none-match': br.h.etag }); assert.equal(nm.status, 304); assert.equal(nm.n, 0);
  } finally { srv.kill(); }
});
