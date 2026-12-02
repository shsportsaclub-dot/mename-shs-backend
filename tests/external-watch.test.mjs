import test from 'node:test';
import assert from 'node:assert/strict';
const module = () => import('../external-watch.mjs');
test('catalogue retains only entitled sources and excludes unknown territory restrictions',async()=>{
 const {externalCatalogue}=await module();
 const r=externalCatalogue({streams:{m12:'https://video.example/live.m3u8',m13:'https://video.example/paid.m3u8',m12_s2:'https://video.example/india.m3u8#geo=IN'},entitled:k=>k!=='m13'});
 assert.equal(r.length,1);assert.equal(r[0].matchId,'m12');assert.equal(r[0].type,'hls');
 const india=externalCatalogue({streams:{m12_s2:'https://video.example/india.m3u8#geo=IN'},territory:'IN'});
 assert.equal(india.length,1);assert.equal(india[0].url,'https://video.example/india.m3u8');
});
test('catalogue supports platform embeds and no fabricated fallback',async()=>{
 const {externalCatalogue}=await module();assert.deepEqual(externalCatalogue({}),[]);
 const r=externalCatalogue({streams:{w123:'https://www.youtube.com/live/AAAAAAAAAAA',w124:'https://fb.watch/example'}});
 assert.equal(r[0].type,'youtube');assert.match(r[0].url,/youtube-nocookie.com/);assert.equal(r[1].type,'facebook');
});
test('configured feeds preserve territory and paid gate checks',async()=>{
 const {externalCatalogue}=await module();const configured=[{matchId:'abc',name:'Official video',url:'https://cdn.example/live.m3u8',territories:['IN']}];
 assert.equal(externalCatalogue({configured}).length,0);
 assert.equal(externalCatalogue({configured,territory:'IN',entitled:()=>false}).length,0);
 const r=externalCatalogue({configured,territory:'IN'});assert.equal(r.length,1);assert.equal(r[0].title,'Official video');
});
test('invalid links and credentials are not exposed',async()=>{
 const {externalCatalogue}=await module();
 for(const url of ['http://example.com/a.m3u8','https://u:secret@example.com/a.m3u8','javascript:alert(1)','https://localhost/a.m3u8','https://video.example/a\n'])
  assert.deepEqual(externalCatalogue({streams:{m12:url}}),[],url);
});
test('lowercase and malformed geo restrictions fail closed',async()=>{
 const {externalCatalogue}=await module();
 assert.equal(externalCatalogue({streams:{m12:'https://video.example/a.m3u8#geo=in'},territory:'GB'}).length,0);
 assert.equal(externalCatalogue({streams:{m12:'https://video.example/a.m3u8#geo=in'},territory:'IN'}).length,1);
 for(const geo of ['XYZ','IN,XYZ',''])assert.equal(externalCatalogue({streams:{m12:'https://video.example/a.m3u8#geo='+geo},territory:'GB'}).length,0);
});
test('configured feeds retain existing provider-secret exclusion',async()=>{
 const {externalCatalogue}=await module();
 for(const url of ['https://video.example/a.m3u8?token=secret','https://video.example/a.m3u8?key=private'])assert.equal(externalCatalogue({configured:[{matchId:'a',url,territories:['IN']}],territory:'IN'}).length,0);
});
