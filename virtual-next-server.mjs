import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const PROVIDER='https://scoring-heroes-api.onrender.com';
const ENDPOINTS=new Set(['match_bbb','match_info','match_scorecard']);
const PUB=new URL('./public/',import.meta.url);
const MIME={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',glb:'model/gltf-binary',webp:'image/webp',png:'image/png',json:'application/json; charset=utf-8',md:'text/plain; charset=utf-8',txt:'text/plain; charset=utf-8'};
function publicPath(path){
 if(path==='/virtual-next'||path==='/virtual-next/')return 'virtual-next/index.html';
 if(/^\/virtual-next\/(?:[a-z][a-z0-9-]*\.(?:html|js|css|json)|motion\/[A-Za-z0-9-]+\.(?:glb|txt|md)|art\/sh-jersey-logo\.webp)$/.test(path))return path.slice(1);
 if(/^\/vendor\/(?:three\.(?:core|module)\.js|BufferGeometryUtils\.js|GLTFLoader\.js|SkeletonUtils\.js|sh_(?:anim|[fp][1-9])\.glb|sh-jersey-logo\.webp)$/.test(path))return path.slice(1);
 if(/^\/(?:logo-wide\.png|(?:balls|emblems)\/[a-z0-9_-]+\.webp)$/.test(path))return path.slice(1);
 return null;
}
function send(res,status,value,type='application/json; charset=utf-8',headers={}){
 res.writeHead(status,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store',...headers});
 return res.end(value);
}

// A stand-alone adapter, not a route or startup change in the legacy server.
export function createTheatreServer({providerFetch=fetch}={}){
 const shared=new Map(),requests=new Map();
 return createServer(async (req,res)=>{
  const json=(code,obj)=>send(res,code,JSON.stringify(obj));
  try {
   if(req.method!=='GET')return json(405,{ok:false,error:'Read only'});
   const url=new URL(req.url,'http://theatre.local'),path=url.pathname;
   if(path==='/api/live'||path==='/api/cric'){
    const upstream=new URL(path,PROVIDER);
    if(path==='/api/cric'){
     const id=url.searchParams.get('id')??'',ep=url.searchParams.get('ep')??'';
     if(!ENDPOINTS.has(ep)||!(/^[A-Za-z0-9:_-]{2,90}$/).test(id))return json(400,{ok:false,error:'Choose a Scoring Heroes fixture'});
     upstream.searchParams.set('ep',ep);upstream.searchParams.set('id',id);
    }
    const key=upstream.href, hit=shared.get(key);
    if(hit&&Date.now()-hit.at<4000)return send(res,200,hit.body);
    if(requests.size>=12&&!requests.has(key))return json(503,{ok:false,error:'Live feed busy. Retry shortly.'});
    if(!requests.has(key)){
     const pending=(async()=>{
      const u=await providerFetch(upstream,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
      if(!u.ok)throw Error('upstream response');
      const raw=await u.text();
      if(raw.length>4_000_000)throw Error('feed too large');
      JSON.parse(raw);
      if(shared.size>=96)shared.delete(shared.keys().next().value);
      shared.set(key,{at:Date.now(),body:raw});return raw;
     })();
     requests.set(key,pending);
     pending.finally(()=>requests.delete(key)).catch(()=>{});
    }
    try{return send(res,200,await requests.get(key));}catch{return json(502,{ok:false,error:'Live feed unavailable'});}
   }
   if(path==='/')return send(res,302,'','text/plain',{Location:'/virtual-next/'});
   const file=publicPath(path);
   if(!file)return json(404,{ok:false,error:'Not part of Match Theatre'});
   let body;
   try{body=await readFile(new URL(file,PUB));}catch{return json(404,{ok:false,error:'Preview file unavailable'});}
   const ext=file.slice(file.lastIndexOf('.')+1),headers={'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
   if(ext==='html'){
    const importMap=body.toString().match(/<script type="importmap">([\s\S]*?)<\/script>/)?.[1]??'';
    const hash=createHash('sha256').update(importMap).digest('base64');
    headers['Content-Security-Policy']=`default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; base-uri 'none'; frame-ancestors 'self'; form-action 'self'; object-src 'none'`;
   }
   if(ext==='glb'||ext==='webp'||ext==='png')headers['Cache-Control']='public, max-age=3600';
   return send(res,200,body,MIME[ext]||'application/octet-stream',headers);
  } catch {return json(400,{ok:false,error:'Invalid preview request'});}
 });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT??8787);
 if(!Number.isInteger(port)||port<0||port>65535)throw new Error('Invalid theatre port');
 createTheatreServer().listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Scoring Heroes Match Theatre listening on '+port));
}
