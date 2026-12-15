import assert from 'node:assert/strict';
import {test} from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('live game can fetch its original grip module from the actual server',async t=>{
 const free=createServer().listen(0,'127.0.0.1');await once(free,'listening');
 const port=free.address().port;await new Promise(resolve=>free.close(resolve));
 const dir=await mkdtemp(join(tmpdir(),'sh-live-gear-'));
 const child=spawn(process.execPath,[fileURLToPath(new URL('../server.js',import.meta.url))],{
  cwd:dir, env:{PATH:process.env.PATH,HOME:dir,PORT:String(port),SESSION_SECRET:'isolated-qa',TRACKER:'0',DATA_FILE:join(dir,'db.json')},
  stdio:'ignore',
 });
 const ended=once(child,'exit');t.after(async()=>{child.kill();await ended;await rm(dir,{recursive:true,force:true})});
 const root='http://127.0.0.1:'+port;
 let healthy=false;
 for(let i=0;i<60;i++){
  healthy=await fetch(root+'/health').then(r=>r.ok,()=>false);
  if(healthy)break; if(child.exitCode!==null)break;
  await new Promise(r=>setTimeout(r,80));
 }
 assert.ok(healthy,'local app started');
 const game=await fetch(root+'/shb/game.html?mode=embed&faceid=1&motion=natural&look=natural');
 assert.equal(game.status,200);
 const html=await game.text();
 const [,moduleURL]=html.match(/from '(\/vendor\/sh-bat-grip\.js[^']*)'/)||[];
 assert.ok(moduleURL,'live game imports grip module');
 const grip=await fetch(root+moduleURL);
 assert.equal(grip.status,200,'new grip module is allowed by the deployed server');
 assert.match(grip.headers.get('content-type'),/javascript/);
 assert.match(await grip.text(),/export function fitBatGrip/);
 const [,fitURL]=html.match(/from '(\/vendor\/sh-pro3d\.js[^']*)'/)||[];
 assert.ok(fitURL,'live game imports the Pro3D module');
 const fit=await fetch(root+fitURL);
 assert.equal(fit.status,200);
 assert.match(fit.headers.get('content-type'),/javascript/);
 assert.match(await fit.text(),/export function shinMount/);
});
