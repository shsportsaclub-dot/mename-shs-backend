// Build only the browser rehearsal and its existing public stadium/assets.
// No production app, API routes, database settings, or private user files.
import { cp, mkdir, writeFile, readFile, rm, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const base=new URL('../',import.meta.url);
const out=new URL('human-review-dist/',base);
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
await cp(new URL('public/shb/',base),new URL('shb/',out),{recursive:true});
await cp(new URL('public/vendor/',base),new URL('vendor/',out),{recursive:true});
// Bundle the pinned, MIT-licensed baseline renderer so a mobile browser need
// not reach a third-party CDN. Stage only the imports used by the stadium.
const thirdParty=await mkdtemp(join(tmpdir(),'sh-human-three-'));
try {
  const archive=join(thirdParty,'three-0.169.0.tgz');
  execFileSync('curl',['-fsSL','--max-time','90','https://registry.npmjs.org/three/-/three-0.169.0.tgz','-o',archive],{stdio:'inherit'});
  if(createHash('sha256').update(await readFile(archive)).digest('hex')!=='c86d0937570fb425d981e156ddf919c43dbc45d4e91fd7c8dd0de56723b3ec71')
    throw Error('Pinned Three.js archive checksum mismatch');
  const files=['build/three.module.js','examples/jsm/controls/OrbitControls.js',
    'examples/jsm/loaders/GLTFLoader.js','examples/jsm/utils/BufferGeometryUtils.js',
    'examples/jsm/utils/SkeletonUtils.js','examples/jsm/environments/RoomEnvironment.js','LICENSE'];
  execFileSync('tar',['-xzf',archive,'-C',thirdParty,...files.map(f=>'package/'+f)]);
  const target=new URL('vendor/three169/',out);await mkdir(target,{recursive:true});
  await cp(join(thirdParty,'package'),fileURLToPath(target),{recursive:true});
} finally { await rm(thirdParty,{recursive:true,force:true}); }
const game=new URL('shb/game.html',out);
const html=await readFile(game,'utf8');
await writeFile(game,html
  .replace('https://unpkg.com/three@0.169.0/build/three.module.js','/vendor/three169/build/three.module.js')
  .replace('https://unpkg.com/three@0.169.0/examples/jsm/','/vendor/three169/examples/jsm/')
  .replace('<head>', "<head><script>const q=new URLSearchParams(location.search);if(q.get('mode')!=='embed'||q.get('rehearsal')!=='1'||q.get('human')!=='1') location.replace('/');</script>"));
await cp(new URL('shb/human-review.html',out),new URL('index.html',out));
await cp(new URL('public/logo-wide.png',base),new URL('logo-wide.png',out));
await writeFile(new URL('robots.txt',out),'User-agent: *\nDisallow: /\n');
const modules=['shb/js/human-mode/feed.mjs','shb/js/human-mode/take.mjs','shb/js/human-mode/director.mjs','shb/js/human-mode/presentation.mjs','shb/game.html'];
const hashes=Object.fromEntries(await Promise.all(modules.map(async f=>[f,createHash('sha256').update(await readFile(new URL(f,out))).digest('hex')])));
await writeFile(new URL('review-build.json',out),JSON.stringify({mode:'rehearsal-only',hashes},null,2));
