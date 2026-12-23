import { createIds } from './ids.mjs';

export const REGISTRY_KEY = 'sh-id-registry-v1';
export function createDurableIds({query, now, tz, maxAttempts = 12, lookupWhileUninitialized}) {
  if (typeof query !== 'function') throw new TypeError('A database query function is required');
  let initialized = false;
  async function read(){
    const r = await query('SELECT v FROM kv WHERE k=$1', [REGISTRY_KEY]);
    const raw = r.rows?.[0]?.v;
    if(typeof raw !== 'string') {
      if (!initialized && typeof lookupWhileUninitialized === 'function') return null;
      throw new Error('Durable ID registry not initialized');
    }
    const state=JSON.parse(raw);
    if(!state || !state.players || !state.matches || !state.pub || !state.seq || !state.keys?.player || !state.keys?.match || !Array.isArray(state.ext) || !Array.isArray(state.audit)) throw new Error('Invalid durable ID registry');
    initialized = true;
    return {raw,state};
  }
  async function invoke(method,arg,write){
    for(let attempt=0;attempt<maxAttempts;attempt++){
      const row=await read();
      if (!row) {
        if (!write && method === 'lookup') return lookupWhileUninitialized(arg);
        throw new Error('Durable ID registry not initialized');
      }
      const {raw,state}=row;
      const db={idReg:state};
      let dirty=false;
      const ids=createIds({db:()=>db,save:()=>{dirty=true;return true},now,tz});
      const result=ids[method](arg);
      if(!write || !dirty)return result;
      const next=JSON.stringify(db.idReg);
      const r=await query('UPDATE kv SET v=$3 WHERE k=$1 AND v=$2 RETURNING v',[REGISTRY_KEY,raw,next]);
      if(r.rows?.length===1 && r.rows[0].v===next)return result;
      if(r.rows?.length)throw new Error('Unexpected ID registry write response');
    }
    throw new Error('Durable ID registry busy; retry request');
  }
  return {
    allocPlayer:i=>invoke('allocPlayer',i,true),
    allocMatch:i=>invoke('allocMatch',i,true),
    mapExternal:i=>invoke('mapExternal',i,true),
    lookup:id=>invoke('lookup',id,false)
  };
}
