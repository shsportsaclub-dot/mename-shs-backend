import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
import {verifyAvatarBackup} from '../scripts/verify-player-factory-backup.mjs';
const sid=i=>'SH-P-202612-'+String(i).padStart(6,'0');
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'v5-backup-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const cells=[];
 for(let i=1;i<=2;i++){
  const raw=Buffer.alloc(512*512*4);raw.set([i,255,0,255],4);
  const png=await sharp(raw,{raw:{width:512,height:512,channels:4}}).png().toBuffer();
  const shPlayerId=sid(i);
  await fs.writeFile(path.join(root,shPlayerId+'.png'),png);
  cells.push({shPlayerId,sheet:1,cellIndex:i-1,sha256:createHash('sha256').update(png).digest('hex')});
 }
 return {root,manifest:{version:5,sheets:100,entries:cells}};
}
test('immutable backup passes only when exact IDs, cells, count, hashes, and real PNG bytes match',async t=>{
 const {root,manifest}=await setup(t), result=await verifyAvatarBackup(root,manifest,2);
 assert.equal(result.status,'PASS'); assert.equal(result.checked,2);
 assert.equal(result.issues.length,0);
});
test('missing baseline/count, duplicate cells and missing or altered backups HOLD',async t=>{
 const {root,manifest}=await setup(t);
 for(const m of [null,{...manifest,entries:[manifest.entries[0],manifest.entries[0]]}]){
  assert.equal((await verifyAvatarBackup(root,m,2)).status,'HOLD');
 }
 assert.equal((await verifyAvatarBackup(root,manifest,376)).status,'HOLD');
 await fs.unlink(path.join(root,sid(1)+'.png'));
 await fs.writeFile(path.join(root,sid(2)+'.png'),'not image');
 const result=await verifyAvatarBackup(root,manifest,2);
 assert.equal(result.status,'HOLD'); assert.equal(result.checked,0);
 assert.ok(result.issues.some(x=>x.code==='missing_backup'));
 assert.ok(result.issues.some(x=>x.code==='hash_mismatch'));
});
test('unexpected PNGs and symlinks are reported and never treated as valid backups',async t=>{
 const {root,manifest}=await setup(t);
 await fs.copyFile(path.join(root,sid(1)+'.png'),path.join(root,'extra.png'));
 await fs.unlink(path.join(root,sid(2)+'.png'));
 await fs.symlink(path.join(root,sid(1)+'.png'),path.join(root,sid(2)+'.png'));
 const result=await verifyAvatarBackup(root,manifest,2);
 assert.equal(result.status,'HOLD');
 assert.ok(result.issues.some(x=>x.code==='unexpected_png'));
 assert.ok(result.issues.some(x=>x.code==='unsafe_file'));
});
