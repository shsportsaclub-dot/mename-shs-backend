import {cpSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url)),dest=path.join(root,'stadium-v2-dist');
const copy=(src,dst)=>{mkdirSync(path.dirname(dst),{recursive:true});cpSync(src,dst)};
rmSync(dest,{recursive:true,force:true});
for(const name of ['index.html','preview.css','preview.js','field-controls.js'])copy(path.join(root,'preview/stadium-v2',name),path.join(dest,name));
const assets=['shb/game.html','shb/sh-movement-v2.mjs','shb/sh-broadcast-v22.mjs','shb/sh-field-v22.mjs','logo-wide.png','shb/css/overlay.css',
 ...['bridge.js','game-link.js','overlay-view.js','sports.js','store.js','swing-bat.js'].map(x=>'shb/js/'+x),
 ...['sh-live-face-id.js','sh-live-stature.js','sh-bat-grip.js','shnative-look.js','shtoss-closeup.js','shbowlact.js','shdress.js','shmatch-fit.js','sh-helmet.js','sh-pads.js','shfixturekits.js','sh-pad-front.webp','sh-pad-back.webp','sh-pad-strap.webp','sh-toss-crest.webp','Xbot.glb','sh_r1.glb','sh_r2.glb','sh_r3.glb','sh_r1m.glb','sh_r2m.glb','sh_r3m.glb','SH_3D_CREDITS.md','SH_PLAYERS_LICENSE.txt','SH_ROCKETBOX_LICENSE.txt'].map(x=>'vendor/'+x)];
for(const x of assets)copy(path.join(root,'public',x),path.join(dest,x));
const temp=process.env.SH_PREVIEW_THREE?null:mkdtempSync(path.join(tmpdir(),'sh-preview-three-'));
try{
 if(temp)execFileSync('npm',['install','--prefix',temp,'--no-audit','--no-fund','--ignore-scripts','--no-save','three@0.169.0'],{stdio:'inherit'});
 const three=process.env.SH_PREVIEW_THREE||path.join(temp,'node_modules/three');
 for(const name of ['LICENSE','build/three.module.js','examples/jsm/controls/OrbitControls.js','examples/jsm/loaders/GLTFLoader.js','examples/jsm/utils/BufferGeometryUtils.js','examples/jsm/utils/SkeletonUtils.js','examples/jsm/environments/RoomEnvironment.js'])copy(path.join(three,name),path.join(dest,'three',name));
 const game=path.join(dest,'shb/game.html');
 const source=readFileSync(game,'utf8'), cdn='https://unpkg.com/three@0.169.0/';
 if(!source.includes(cdn))throw Error('Unexpected Three.js import map');
 writeFileSync(game,source.replaceAll(cdn,'/three/'));
}finally{if(temp)rmSync(temp,{recursive:true,force:true})}
console.log('Static rehearsal built (no backend or credentials)');
