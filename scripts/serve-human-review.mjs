// Standalone, read-only branch preview. Never starts the production API.
import { createServer } from 'node:http';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { join, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const publicDir=realpathSync(fileURLToPath(new URL('../public',import.meta.url)));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.webp':'image/webp',
  '.svg':'image/svg+xml','.glb':'model/gltf-binary','.json':'application/json',
  '.woff2':'font/woff2','.mp3':'audio/mpeg','.ogg':'audio/ogg'};
const port=Number(process.env.PORT||4174);
createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
  try{
    let p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    if(p==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain'});res.end(req.method==='HEAD'?'':'ready');return;}
    if(p==='/')p='/shb/human-review.html';
    // Do not expose app routes, production APIs, hidden files or arbitrary files.
    if(!(/^\/(shb|vendor)\/[\w./-]+$/.test(p)||p==='/sh-icon.png')||p.split('/').some(x=>x.startsWith('.')))throw Error();
    const file=realpathSync(join(publicDir,p));if(!file.startsWith(publicDir+sep)||!statSync(file).isFile()||!MIME[extname(file)])throw Error();
    res.writeHead(200,{'Content-Type':MIME[extname(file)],'Cache-Control':'no-cache','Content-Length':statSync(file).size});
    if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);
  }catch{res.writeHead(404).end('Not in this rehearsal preview');}
}).listen(port,'0.0.0.0',()=>console.log(`SH Human Mode rehearsal listening on ${port}`));
