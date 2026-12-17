import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import http from 'node:http';
import { once } from 'node:events';
import { serveMatchCentre } from '../public-match-centre.mjs';

test('isolated opt-in preview, with its own modules and avatars', async () => {
  const server = http.createServer(async (req,res) => {
    if (await serveMatchCentre(req,res,new URL(req.url,'http://local').pathname)) return;
    res.end('unchanged');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const base='http://127.0.0.1:'+server.address().port;
    for (const path of ['/','/watch','/virtual-live','/api/live','/health']) {
      assert.equal(await (await fetch(base+path)).text(),'unchanged');
    }
    const redirect=await fetch(base+'/sh-apk-live-view.html?id=ykm286e879c9c',{redirect:'manual'});
    assert.equal(redirect.status,302);
    assert.equal(redirect.headers.get('location'),'/sh-match-centre/sh-apk-live-view.html?id=ykm286e879c9c');
    const html=await fetch(base+redirect.headers.get('location'));
    assert.equal(html.status,200);
    assert.match(html.headers.get('x-robots-tag'),/noindex/);
    assert.match(await html.text(),/src="\.\/mobile\.mjs"/);
    for (const [path,mime] of [
      ['mobile.mjs','text/javascript'],
      ['mobile.css','text/css'],
      ['api/player-avatar/ykpeed0d6454a.svg','image/svg+xml'],
      ['api/player-avatar/sh-placeholder.svg','image/svg+xml']
    ]) {
      const response=await fetch(base+'/sh-match-centre/'+path);
      assert.equal(response.status,200,path);
      assert.ok(response.headers.get('content-type').startsWith(mime),path);
    }
    assert.equal((await fetch(base+'/sh-match-centre/%2e%2e%2fserver.js')).status,404);
    assert.equal((await fetch(base+'/sh-match-centre/unknown.mjs')).status,404);
    assert.equal((await fetch(base+'/sh-match-centre/mobile.mjs',{method:'POST'})).status,405);
    const head=await fetch(base+'/sh-match-centre/',{method:'HEAD'});
    assert.equal(head.status,200);
    assert.equal(await head.text(),'');
  } finally { server.closeAllConnections(); await new Promise(r=>server.close(r)); }
});
