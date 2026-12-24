import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { extractProductionSheet, stageProductionSheet } from '../scripts/extract-player-avatars.mjs';
const cell = 512, side = 2048;
const row = i => ({ cellIndex:i, shPlayerId:'SH-P-202612-'+String(i+1).padStart(6,'0'), identityVerified:true, rightsApproved:true });
async function sheet(indices) {
  const pixels=Buffer.alloc(side*side*4);
  for (const i of indices) {
    const x=(i%4)*cell+256, y=Math.floor(i/4)*cell+256, offset=(y*side+x)*4;
    pixels.set([i+1, 100, 200, 255],offset);
  }
  return sharp(pixels,{raw:{width:side,height:side,channels:4}}).png().toBuffer();
}
test('production grid extracts all 16 fixed cells, retains alpha and exact ID/coordinates/hash', async () => {
  const cells=Array.from({length:16},(_,i)=>row(i));
  const records=await extractProductionSheet(await sheet(cells.map(c=>c.cellIndex)),{sheet:1,cells});
  assert.equal(records.length,16);
  for(let i=0;i<16;i++) {
    const a=records[i];
    assert.equal(a.shPlayerId,cells[i].shPlayerId);
    assert.deepEqual([a.x,a.y],[(i%4)*512,Math.floor(i/4)*512]);
    const {data,info}=await sharp(a.png).raw().toBuffer({resolveWithObject:true});
    assert.deepEqual([info.width, info.height, info.channels],[512,512,4]);
    assert.deepEqual([...data.subarray((256*512+256)*4,(256*512+256)*4+4)],[i+1,100,200,255]);
    assert.equal(data[3],0); assert.equal(a.sha256,createHash('sha256').update(a.png).digest('hex'));
  }
});
test('partial sheet does not shift assigned positions or fill unassigned cells',async()=>{
  const result=await extractProductionSheet(await sheet([0,15]),{sheet:24,cells:[row(15),row(0)]});
  assert.deepEqual(result.map(r=>[r.cellIndex,r.shPlayerId]),[[0,'SH-P-202612-000001'],[15,'SH-P-202612-000016']]);
});
test('rejects duplicate IDs, cell indices, path separators, and unapproved mapping',async()=>{
  const image=await sheet([1,2]); const tryCells=cells=>extractProductionSheet(image,{sheet:1,cells});
  await assert.rejects(tryCells([row(1),{...row(2),shPlayerId:row(1).shPlayerId}]),/duplicate player/i);
  await assert.rejects(tryCells([row(1),{...row(1),shPlayerId:'SH-P-202612-000099'}]),/duplicate cell/i);
  await assert.rejects(tryCells([{...row(1),shPlayerId:'../unsafe'}]),/player ID/i);
  await assert.rejects(tryCells([{...row(1),shPlayerId:'ykp-provider-id'}]),/player ID/i);
  await assert.rejects(tryCells([{...row(1),rightsApproved:false}]),/approval/i);
});
test('rejects invalid dimensions, unassigned pixels and empty assigned cells',async()=>{
  const short=await sharp({create:{width:1024,height:1024,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toBuffer();
  await assert.rejects(extractProductionSheet(short,{sheet:1,cells:[row(0)]}),/2048/i);
  await assert.rejects(extractProductionSheet(await sheet([1,2]),{sheet:1,cells:[row(1)]}),/unassigned/i);
  await assert.rejects(extractProductionSheet(await sheet([]),{sheet:1,cells:[row(1)]}),/empty/i);
});

test('staging never overwrites an existing directory or live manifest',async()=>{
  const parent=await fs.mkdtemp(path.join(os.tmpdir(),'sh-v5-'));
  try {
    const target=path.join(parent,'sheet-024');
    const img=await sheet([0,15]), mapping={sheet:24,cells:[row(0),row(15)]};
    const r=await stageProductionSheet(img,mapping,target);
    assert.equal(r.state,'staged-only');
    const previous=await fs.readFile(path.join(target,'manifest.json'));
    await assert.rejects(stageProductionSheet(img,mapping,target),{code:'EEXIST'});
    assert.deepEqual(await fs.readFile(path.join(target,'manifest.json')),previous);
    assert.equal(r.cells.length,2);
  } finally {await fs.rm(parent,{recursive:true,force:true});}
});
