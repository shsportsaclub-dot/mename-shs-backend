import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {BODY_TAIL} from '../served-html.mjs';

test('production verification checks commit, compact HTML and every externalized app script',async()=>{
 const source=fs.readFileSync('app-index.html','utf8'),style=fs.readFileSync('public/main-live-reference.css','utf8'),mm=fs.readFileSync('public/match-market-display.js','utf8'),sha='1234567890abcdef1234567890abcdef12345678';
 const hash=(input,algorithm='sha256')=>crypto.createHash(algorithm).update(input).digest('hex');
 const sourceHash=hash(source);
 const scripts=new Map();
 let tamper='';
 const served=source.replace('__SH_BUILD__',sha.slice(0,7))
  .replace('</body>',BODY_TAIL+'</body>')
  .replace('</head>','<style id="sh-main-live-reference">'+style+'</style><script>'+mm+'</script></head>')
  .replace(/<script>([\s\S]*?)<\/script>/g,(tag,code)=>{
   if(code.length<50000)return tag;
   const path='/app-js/'+hash(code,'sha1').slice(0,20)+'.js';
   scripts.set(path,code);return '<script src="'+path+'"></script>';
  });
 assert.ok(scripts.size>0);
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://test').pathname;
  if(path==='/health'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,commit:sha,version:sha.slice(0,7),appSha256:sourceHash}));return;}
  if(scripts.has(path)){
   if(tamper==='missing-js'){res.statusCode=404;res.end();return;}
   res.setHeader('Content-Type','text/javascript');
   res.end(tamper==='changed-js'?scripts.get(path)+';':scripts.get(path));return;
  }
  res.end(served+(tamper==='changed-html'?' ':''));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const evidenceDir=fs.mkdtempSync('/tmp/sh-verify-results-');
 const verifyPath=fs.realpathSync('scripts/verify-production.mjs');
 const run=expected=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[verifyPath],{cwd:evidenceDir,env:{...process.env,SH_VERIFY_BASE:'http://127.0.0.1:'+server.address().port,SH_EXPECTED_COMMIT:expected}});
  let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);
  child.on('error',reject);child.on('close',code=>{try{resolve({code,evidence:JSON.parse(out)});}catch(e){reject(new Error(out||err||e.message));}});
 });
 try{
  const good=await run(sha);assert.equal(good.code,0,JSON.stringify(good.evidence));
  assert(good.evidence.productionVerified&&good.evidence.sourceHashMatch&&good.evidence.exactHtmlMatch&&good.evidence.externalScriptsMatch);
  assert.equal(good.evidence.appScripts.length,scripts.size);
  assert.notEqual(good.evidence.expectedAppSha256,good.evidence.expectedServedSha256);
  const wrong=await run('ffffffffffffffffffffffffffffffffffffffff');assert.equal(wrong.code,1);assert(!wrong.evidence.commitMatch);
  tamper='changed-html';const changed=await run(sha);assert.equal(changed.code,1);assert(!changed.evidence.exactHtmlMatch);
  tamper='changed-js';const changedJs=await run(sha);assert.equal(changedJs.code,1);assert(!changedJs.evidence.externalScriptsMatch);
  tamper='missing-js';const missing=await run(sha);assert.equal(missing.code,1);assert(missing.evidence.appScripts.some(s=>s.status===404&&!s.exactMatch));
 } finally {
  await new Promise(r=>server.close(r));
  fs.rmSync(evidenceDir,{recursive:true,force:true});
 }
});

test('the live check builds the page with exactly what the server adds before </body>',()=>{
 const server=fs.readFileSync('server.js','utf8');
 assert.match(server,/replace\('<\/body>', SERVED_BODY_TAIL \+ '<\/body>'\)/,'server uses the shared tail');
 assert.match(BODY_TAIL,/watch-live\.js/,'the Live TV script is part of the expected page');
});
