// Private forwarder state. The only database writes are separate existing kv keys.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';

const prefix='scoreline-outbox:v1:';
const safeId=id=>typeof id==='string' && /^[\w-]{3,60}$/.test(id);
const maxPending=64, maxBytes=16*1024*1024;
function parse(raw){
  if(raw==null)return {revision:0,lastHash:null,pending:[],held:false};
  const v=JSON.parse(raw);
  if(!v||!Number.isSafeInteger(v.revision)||v.revision<0||!Array.isArray(v.pending))throw Error('invalid outbox row');
  return v;
}
function operations(read,change){
  return {
    async append(id,snapshot) {
      const hash=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
      return change(id,v=>{
        if(v.held)return [v,false];
        if(v.lastHash===hash)return [v,true];
        if(v.pending.length>=maxPending||v.pending.reduce((n,p)=>n+p.bytes,0)>maxBytes-768000||v.revision>=Number.MAX_SAFE_INTEGER)throw Error('outbox capacity');
        const revision=v.revision+1;
        const body=JSON.stringify({...snapshot,revision});
        const bytes=Buffer.byteLength(body);
        if(bytes>768000)throw Error('outbox snapshot too large');
        return [{...v,revision,lastHash:hash,pending:[...v.pending,{revision,body,bytes}]},true];
      });
    },
    async head(id){const v=await read(id);return v.held?null:(v.pending[0]||null)},
    ack(id,revision){return change(id,v=>v.pending[0]?.revision!==revision?[v,false]:[{...v,pending:v.pending.slice(1)},true])},
    hold(id,revision){return change(id,v=>v.pending[0]?.revision!==revision?[v,false]:[{...v,held:true},true])}
  };
}
export function createPostgresOutbox(query){
  const key=id=>{if(!safeId(id))throw Error('bad outbox id');return prefix+id};
  const raw=async id=>(await query('select v from kv where k=$1',[key(id)])).rows?.[0]?.v??null;
  return operations(async id=>parse(await raw(id)),async(id,fn)=>{
    for(let i=0;i<32;i++){
      const old=await raw(id), state=parse(old);
      const [next,result]=fn(state);
      if(next===state)return result;
      const wire=JSON.stringify(next);
      const r=old===null
        ? await query('insert into kv(k,v) values($1,$2) on conflict(k) do nothing returning k',[key(id),wire])
        : await query('update kv set v=$2 where k=$1 and v=$3 returning k',[key(id),wire,old]);
      if(r.rows?.length)return result;
    }
    throw Error('outbox write contention');
  });
}
export function createJsonOutbox(filename){
  // Development fallback only. The Render worker never uses an ephemeral disk.
  let tail=Promise.resolve();
  const read=async()=>{
    try{return JSON.parse(await fs.readFile(filename,'utf8'));}
    catch(e){if(e.code==='ENOENT')return {};throw e}
  };
  return operations(async id=>{if(!safeId(id))throw Error('bad outbox id');return parse((await read())[id]??null)},(id,fn)=>{
    if(!safeId(id))throw Error('bad outbox id');
    const next=tail.then(async()=>{
      const rows=await read(), state=parse(rows[id]??null);
      const [out,result]=fn(state);
      if(out!==state){
        rows[id]=JSON.stringify(out);
        const tmp=filename+'.tmp';
        const f=await fs.open(tmp,'w',0o600);
        try{await f.writeFile(JSON.stringify(rows));await f.sync()}finally{await f.close()}
        await fs.rename(tmp,filename);
        const parent=await fs.open(path.dirname(filename),'r');
        try{await parent.sync()}finally{await parent.close()}
      }
      return result;
    });
    tail=next.catch(()=>{});
    return next;
  });
}
