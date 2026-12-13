import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

test('real routes serve only the admin-approved exact player ID; previously locked look disappears on unlock',async()=>{
 const tcp=createServer().listen(0,'127.0.0.1');await once(tcp,'listening');const port=tcp.address().port;
 await new Promise(r=>tcp.close(r));
 const d=await mkdtemp(path.join(tmpdir(),'live-faces-')), file=path.join(d,'data.json'),secret='test-only';
 const token=ph=>{const data=Buffer.from(JSON.stringify({p:ph,e:Date.now()+6e4})).toString('base64url');return data+'.'+crypto.createHmac('sha256',secret).update(data).digest('base64url')};
 const data=await sharp({create:{width:24,height:24,channels:3,background:'#ba6ea9'}}).jpeg().toBuffer(), img='data:image/jpeg;base64,'+data.toString('base64');
 const admin=token('+911'), viewer=token('+912');
 await writeFile(file, JSON.stringify({users:{'+911':{role:'admin',nick:'Test Admin'},'+912':{role:'viewer',nick:'Test Viewer'}},faceTex:{'same name':{img,t:982}},shared:{}}));
 const child=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,HOME:d,PORT:String(port),DATA_FILE:file,SESSION_SECRET:secret,TRACKER:'0'},stdio:'ignore'});
 try{
   const base='http://127.0.0.1:'+port;
   for(let i=0;i<60;i++){if(await fetch(base+'/health').then(r=>r.ok,()=>false))break;await new Promise(r=>setTimeout(r,100))}
   const get=(query)=>fetch(base+'/api/avatar-face?'+query);
   const lock=(t,body)=>fetch(base+'/api/avatar-face/lock',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+t},body:JSON.stringify({name:'Same Name',...body})});
   const mod=await fetch(base+'/vendor/sh-live-face-id.mjs'); assert.equal(mod.status,200);assert.match(mod.headers.get('content-type'),/javascript/);
   assert.equal((await get('name=Same%20Name')).status,200,'legacy manual check retained');
   assert.equal((await get('playerId=ykplus&name=Same%20Name')).status,404,'does not fall back to the same name');
   assert.equal((await lock(viewer,{playerId:'ykplus'})).status,403);
   assert.equal((await lock(admin,{playerId:'42'})).status,400);
   const approved=await lock(admin,{playerId:'ykplus'});
   assert.equal(approved.status,200);assert.equal((await approved.json()).playerId,'ykplus');
   const face=await get('playerId=ykplus');
   assert.equal(face.status,200);assert.match(face.headers.get('x-face-revision'),/^982:\d+$/);
   assert.deepEqual(Buffer.from(await face.arrayBuffer()),data);
   assert.equal((await lock(admin,{playerId:'ykother'})).status,409,'one photo cannot be assigned to a namesake');
   assert.equal((await get('playerId=ykother')).status,404);
   assert.equal((await get('playerId=ykplus')).status,200);
   assert.equal((await lock(admin,{lock:false,playerId:'ykplus'})).status,200);
   assert.equal((await get('playerId=ykplus')).status,404);
 } finally { child.kill(); if(child.exitCode===null)await once(child,'exit');await rm(d,{recursive:true,force:true}); }
});
