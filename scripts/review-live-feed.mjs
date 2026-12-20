const LIVE_ORIGIN='https://scoring-heroes-api.onrender.com';
const PUBLIC_CATEGORIES=new Set(['match_bbb','match_info','match_scorecard','match_squad','players_info']);
const fresh=new Map(),pending=new Map();
export function reviewFeedUrl(path,query) {
  if (path==='/api/live') return new URL('/api/live',LIVE_ORIGIN);
  if (path!=='/api/cric') return null;
  const ep=query.get('ep')||'',id=query.get('id')||'';
  if(!PUBLIC_CATEGORIES.has(ep)||!/^[a-zA-Z0-9_-]{3,80}$/.test(id))return null;
  const url=new URL('/api/cric',LIVE_ORIGIN);
  url.search=new URLSearchParams({ep,id}).toString();
  return url;
}
export async function reviewScoreFeed(url) {
  const k=url.href, previous=fresh.get(k);
  if(previous&&Date.now()-previous.at<7500)return previous;
  if(pending.has(k))return pending.get(k);
  const promise=(async()=>{
    try{
      // Never send inbound cookies, authorization, admin commands, private media addresses, or arbitrary URLs.
      const result=await fetch(url,{redirect:'error',headers:{accept:'application/json'},signal:AbortSignal.timeout(12000)});
      if(!result.ok||!/application\/json/.test(result.headers.get('content-type')||''))throw Error('feed unavailable');
      const json=await result.json(),v={json,at:Date.now()};
      if(fresh.size>=60)fresh.delete(fresh.keys().next().value);
      fresh.set(k,v);return v;
    }catch{
      return previous && Date.now()-previous.at<90000 ? {...previous,stale:true} : null;
    }
  })().finally(()=>pending.delete(k));
  pending.set(k,promise);
  return promise;
}
