// V5 production-only extraction. The existing 15-cell reference sheet endpoint
// stays unchanged. This is staging only: it never changes live avatar records.
import sharp from 'sharp';
import { PLAYER_RE } from '../ids.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const SIDE=2048, CELL=512, GRID=4, OPT={limitInputPixels:SIDE*SIDE,failOn:'error'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function extractProductionSheet(bytes, manifest) {
  if(!Number.isSafeInteger(manifest?.sheet)||manifest.sheet<1||!Array.isArray(manifest.cells)||manifest.cells.length<1||manifest.cells.length>16)
    throw new Error('Supply a positive sheet number and 1–16 explicitly mapped cells');
  const ids=new Set(), byCell=new Map();
  for(const c of manifest.cells){
    if(!Number.isInteger(c.cellIndex)||c.cellIndex<0||c.cellIndex>15) throw new Error('Invalid cell index');
    if(byCell.has(c.cellIndex)) throw new Error('Duplicate cell index');
    if(typeof c.shPlayerId!=='string'||!PLAYER_RE.test(c.shPlayerId)) throw new Error('Invalid player ID');
    if(ids.has(c.shPlayerId)) throw new Error('Duplicate player ID');
    if(c.identityVerified!==true||c.rightsApproved!==true) throw new Error('Identity and rights approval required');
    ids.add(c.shPlayerId); byCell.set(c.cellIndex,c);
  }
  const image=sharp(bytes,OPT), m=await image.metadata();
  if(m.format!=='png'||m.width!==SIDE||m.height!==SIDE||m.channels!==4||!m.hasAlpha||(m.pages??1)!==1)
    throw new Error('Production sheet must be a single 2048 × 2048 RGBA PNG');
  const records=[], digests=new Set();
  for(let i=0;i<16;i++){
    const x=(i%GRID)*CELL,y=Math.floor(i/GRID)*CELL;
    const raw=await sharp(bytes,OPT).extract({left:x,top:y,width:CELL,height:CELL}).raw().toBuffer();
    let visible=0,clear=0;
    for(let k=3;k<raw.length;k+=4){if(raw[k]!==0) visible++; else clear++;}
    const c=byCell.get(i);
    if(!c){if(visible) throw new Error('Unassigned cell '+i+' is not empty'); continue;}
    if(!visible) throw new Error('Assigned cell '+i+' is empty');
    if(!clear) throw new Error('Assigned cell '+i+' has no transparent background');
    const pixelHash=hash(raw);
    if(digests.has(pixelHash)) throw new Error('Duplicate cell pixels');
    digests.add(pixelHash);
    const png=await sharp(raw,{raw:{width:CELL,height:CELL,channels:4}}).png().toBuffer();
    records.push({sheet:manifest.sheet,cellIndex:i,shPlayerId:c.shPlayerId,x,y,width:CELL,height:CELL,sha256:hash(png),png});
  }
  return records;
}

// Existing directories are never overwritten. Write the manifest only after
// every PNG is successfully staged. A failed batch removes only its new directory.
export async function stageProductionSheet(bytes,manifest,outDir){
  const records=await extractProductionSheet(bytes,manifest);
  await fs.mkdir(outDir,{recursive:false});
  try{
    for(const r of records) await fs.writeFile(path.join(outDir,r.shPlayerId+'.png'),r.png,{flag:'wx'});
    const result={sheet:manifest.sheet,sourceSha256:hash(bytes),state:'staged-only',cells:records.map(({png,...r})=>r)};
    await fs.writeFile(path.join(outDir,'manifest.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    return result;
  }catch(error){await fs.rm(outDir,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const [source,mapping,outDir]=process.argv.slice(2);
  try{
    if(!source||!mapping||!outDir) throw new Error('Usage: node scripts/extract-player-avatars.mjs sheet.png approved-sheet-mapping.json NEW_STAGING_DIR');
    const result=await stageProductionSheet(await fs.readFile(source),JSON.parse(await fs.readFile(mapping,'utf8')),outDir);
    console.log(JSON.stringify(result,null,2));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
