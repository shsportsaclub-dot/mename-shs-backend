import test from 'node:test';
import assert from 'node:assert/strict';
const {createTheatreServer} = await import('../virtual-next-server.mjs').catch(error=>{
 if(error.code==='ERR_MODULE_NOT_FOUND')return {};
 throw error;
});
test('theatre serves only its own opt-in route and the required shared assets, never the old player',async()=>{
 assert.equal(typeof createTheatreServer,'function');
 let reads=0;
 const server=createTheatreServer({providerFetch:async (url)=>{reads++;assert.equal(url.origin,'https://scoring-heroes-api.onrender.com');return new Response(JSON.stringify({matches:[]}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 try{
  const page=await fetch(origin+'/virtual-next/');
  assert.equal(page.status,200);
  assert.match(page.headers.get('content-security-policy'),/connect-src 'self' blob:/,'GLB embedded textures need same-process blob decoding');
  assert.match(await page.text(),/Match Theatre/);
  assert.equal((await fetch(origin+'/virtual-live')).status,404);
  assert.equal((await fetch(origin+'/api/cric?ep=bogus&id=y123')).status,400);
  assert.equal((await fetch(origin+'/api/cric?ep=match_bbb&id=%2F%2Fbad')).status,400);
  assert.equal(reads,0,'opening the page itself never starts remote polling');
  assert.equal((await fetch(origin+'/api/live')).status,200);
  assert.equal(reads,1);
 }finally{await new Promise(r=>server.close(r));}
});
