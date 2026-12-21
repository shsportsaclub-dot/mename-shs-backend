import fs from 'node:fs';
import crypto from 'node:crypto';
import {BODY_TAIL} from '../served-html.mjs';
const base=process.env.SH_VERIFY_BASE||'https://scoring-heroes-api.onrender.com';
const expected=process.env.SH_EXPECTED_COMMIT||process.env.GITHUB_SHA||'';
const file=new URL('../app-index.html',import.meta.url);
const source=fs.readFileSync(file,'utf8');
const expectedHash=crypto.createHash('sha256').update(source).digest('hex');
const evidence={checkedAt:new Date().toISOString(),base,readOnly:true,expectedCommit:expected||null,expectedAppSha256:expectedHash,productionVerified:false};
try{
 const health=await fetch(base+'/health',{cache:'no-store',signal:AbortSignal.timeout(20000)});
 const status=await health.json();
 const build=String(status.commit||status.version||'local').slice(0,7);
 const stylePath=new URL('../public/main-live-reference.css',import.meta.url);
 const scripts=new Map();
 const servedSource=source.replace('__SH_BUILD__',build).replace('</body>', BODY_TAIL+'</body>').replace('</head>', '<style id="sh-main-live-reference">'+fs.readFileSync(stylePath,'utf8')+'</style><script>'+fs.readFileSync(new URL('../public/match-market-display.js',import.meta.url),'utf8')+'</script></head>').replace(/<script>([\s\S]*?)<\/script>/g,(tag,code)=>{
  if(code.length<50000)return tag;
  const path='/app-js/'+crypto.createHash('sha1').update(code).digest('hex').slice(0,20)+'.js';
  scripts.set(path,crypto.createHash('sha256').update(code).digest('hex'));
  return '<script src="'+path+'"></script>';
 });
 const expectedServedHash=crypto.createHash('sha256').update(servedSource).digest('hex');
 const response=await fetch(base+'/?deployment-check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
 const html=await response.text();
 const actualHash=crypto.createHash('sha256').update(html).digest('hex');
 Object.assign(evidence,{healthStatus:health.status,appStatus:response.status,deployedCommit:status.commit||status.version||null,expectedServedSha256:expectedServedHash,actualAppSha256:actualHash,serverReportsAppHash:status.appSha256||null,exactHtmlMatch:actualHash===expectedServedHash,sourceHashMatch:status.appSha256===expectedHash,commitMatch:expected?status.commit===expected:null});
 // The compact page can look right even if its hashed JS asset is stale or missing.
 evidence.appScripts=await Promise.all([...scripts].map(async ([path,expectedSha256])=>{
  try{
   const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(20000)});
   const sha256=crypto.createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');
   return {path,status:r.status,expectedSha256,sha256,exactMatch:r.ok&&sha256===expectedSha256};
  }catch(e){return {path,exactMatch:false,error:e.message};}
 }));
 evidence.externalScriptsMatch=evidence.appScripts.every(asset=>asset.exactMatch);
 evidence.productionVerified=health.ok&&status.ok===true&&response.ok&&evidence.exactHtmlMatch&&evidence.sourceHashMatch&&evidence.externalScriptsMatch&&(!expected||evidence.commitMatch);
 if(!evidence.productionVerified)evidence.error='Live server does not match the expected build. A source-code push is not deployment proof.';
}catch(e){evidence.error=e.message;}
fs.mkdirSync('runtime-evidence',{recursive:true});
fs.writeFileSync('runtime-evidence/deployment-verification.json',JSON.stringify(evidence,null,2));
console.log(JSON.stringify(evidence,null,2));
if(!evidence.productionVerified)process.exitCode=1;
