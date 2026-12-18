import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL("../public/sh-match-centre/"+f,import.meta.url),'utf8');
test('SH wordmark and unchanged primary link titles on both screens',()=>{
 for(const file of ['sh-apk-live-view.html','fixtures.html']){
  const html=read(file);
  assert.match(html,/class="sh-wordmark"[^>]+scoring-heroes-api\.onrender\.com\/logo-wide\.png/);
  assert.deepEqual([...html.matchAll(/data-nav="[^"]+"[^>]*>([^<]+)<\/a>/g)].map(x=>x[1]),['Live Scores','Schedule','Archives','Series','Teams']);
  assert.ok(html.indexOf('sh-wordmark')<html.indexOf('Cricket navigation'));
 }
});
test('primary menu is directly above the match carousel, match tabs unchanged',()=>{
 const html=read('sh-apk-live-view.html');
 assert.ok(html.indexOf('Cricket navigation')<html.indexOf('id="match-rail"'));
 assert.deepEqual([...html.matchAll(/role="tab" id="([^"]+)"/g)].map(x=>x[1]),['t-info','t-xi','t-comment','t-live','t-score','t-graphs','t-points']);
 assert.match(read('mobile.mjs'),/sh-fixture-phase/);
});
