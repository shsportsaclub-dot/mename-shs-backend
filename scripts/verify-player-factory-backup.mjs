// Read-only verification of an explicitly supplied V5 backup. This checks
// bytes and stable mapping, not player likeness or image reuse permission.
import { PLAYER_RE } from '../ids.mjs';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const MAX_BYTES=8*1024*1024;

export async function verifyAvatarBackup(folder,manifest,expectedCount){
  const issues=[];
  let checked=0;
  const result=()=>({status:issues.length?'HOLD':'PASS',expectedCount:Number.isSafeInteger(expectedCount)?expectedCount:null,checked,issues});
  if(!Number.isSafeInteger(expectedCount)||expectedCount<1||manifest?.version!==5||!Number.isSafeInteger(manifest.sheets)||!Array.isArray(manifest.entries)){
    issues.push({code:'invalid_baseline'});return result();
  }
  if(manifest.entries.length!==expectedCount)issues.push({code:'count_mismatch',manifestCount:manifest.entries.length});
  const ids=new Set(),slots=new Set(),digests=new Set();
  for(const e of manifest.entries){
    const id=e?.shPlayerId;
    if(typeof id!=='string'||!PLAYER_RE.test(id)||!Number.isSafeInteger(e.sheet)||e.sheet<1||e.sheet>manifest.sheets||!Number.isInteger(e.cellIndex)||e.cellIndex<0||e.cellIndex>15||typeof e.sha256!=='string'||!/^[a-f0-9]{64}$/.test(e.sha256)){
      issues.push({code:'invalid_entry'});continue;
    }
    const slot=e.sheet+':'+e.cellIndex;
    if(ids.has(id)||slots.has(slot)||digests.has(e.sha256)){
      issues.push({code:'duplicate_mapping',shPlayerId:id});continue;
    }
    ids.add(id);slots.add(slot);digests.add(e.sha256);
    let fd;
    try {
      const file=path.join(folder,id+'.png');
      fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const st=await fd.stat();
      if(!st.isFile()||st.size<1||st.size>MAX_BYTES){issues.push({code:'unsafe_file',shPlayerId:id});continue;}
      const bytes=await fd.readFile();
      if(bytes.length!==st.size||createHash('sha256').update(bytes).digest('hex')!==e.sha256){
        issues.push({code:'hash_mismatch',shPlayerId:id});continue;
      }
      const im=sharp(bytes,{limitInputPixels:512*512,failOn:'error'});
      const m=await im.metadata();
      if(m.format!=='png'||m.width!==512||m.height!==512||m.channels!==4||!m.hasAlpha||(m.pages??1)!==1){
        issues.push({code:'invalid_image',shPlayerId:id});continue;
      }
      const data=await im.raw().toBuffer();
      let clear=0,visible=0;for(let i=3;i<data.length;i+=4){if(data[i]===0)clear++;else visible++;}
      if(!clear||!visible){issues.push({code:'invalid_alpha',shPlayerId:id});continue;}
      checked++;
    } catch(e) {
      issues.push({code:e.code==='ENOENT'?'missing_backup':e.code==='ELOOP'||e.code==='EISDIR'?'unsafe_file':'unreadable_image',shPlayerId:id});
    } finally {if(fd)await fd.close();}
  }
  try{for(const f of await fs.readdir(folder,{withFileTypes:true})){
    if(/\.png$/i.test(f.name)&&(!f.name.endsWith('.png')||!ids.has(f.name.slice(0,-4))))issues.push({code:'unexpected_png'});
  }}catch{issues.push({code:'backup_directory_unavailable'});}
  return result();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [folder,file,count]=process.argv.slice(2);
 try{
  if(!folder||!file||!count)throw new Error('Usage: node scripts/verify-player-factory-backup.mjs BACKUP_DIR VERIFIED_MANIFEST_JSON EXPECTED_COUNT');
  const r=await verifyAvatarBackup(folder,JSON.parse(await fs.readFile(file,'utf8')),Number(count));
  console.log(JSON.stringify(r,null,2));if(r.status!=='PASS')process.exitCode=1;
 }catch(e){console.error('Backup verification could not complete: '+e.message);process.exitCode=1;}
}
