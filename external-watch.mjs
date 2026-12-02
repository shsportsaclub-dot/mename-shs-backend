// Read-only adapter over Scoring Heroes' existing stream registry and entitlements.
function playback(raw, explicitType) {
 if(typeof raw!=='string'||raw.length>4096||raw!==raw.trim()||/[\s\x00-\x1f]/.test(raw))return null;
 let u;try{u=new URL(raw)}catch{return null}
 if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||u.hostname==='localhost'||u.hostname.endsWith('.local'))return null;
 const geo=new URLSearchParams(u.hash.slice(1)).get('geo');u.hash='';
 const regions=geo===null?[]:geo.toUpperCase().split(/[,; ]+/).filter(Boolean);
 if(geo!==null&&(!regions.length||regions.some(x=>!(/^[A-Z]{2}$/).test(x))))return null;
 let type=explicitType==='mp4'?'mp4':/\.m3u8$/i.test(u.pathname)?'hls':/\.(mp4|webm)$/i.test(u.pathname)?'mp4':'embed';
 if(/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(u.hostname)){
  const id=u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||u.pathname.split('/').filter(Boolean).at(-1);
  if(!/^[\w-]{11}$/.test(id||''))return null;
  u=new URL('https://www.youtube-nocookie.com/embed/'+id);type='youtube';
 }else if(/(^|\.)(facebook\.com|fb\.watch)$/.test(u.hostname)){
  u=new URL('https://www.facebook.com/plugins/video.php?href='+encodeURIComponent(u.href)+'&show_text=false');type='facebook';
 }
 return {url:u.href,type,geo:regions};
}
export function externalCatalogue({streams={},configured=[],territory='',entitled=()=>true}={}){
 const items=[];const country=String(territory).toUpperCase();
 for(const [key,raw] of Object.entries(streams||{})){
  const base=key.replace(/_s\d$/,'');if(!/^[mw][\w-]{1,80}$/.test(key)||!entitled(base))continue;
  const p=playback(raw);if(!p||(p.geo.length&&!p.geo.includes(country)))continue;
  items.push({id:key,matchId:base,title:'Match '+base.slice(1),source:'Saved Scoring Heroes stream',url:p.url,type:p.type,state:'configured'});
 }
 for(const [i,f] of (Array.isArray(configured)?configured:[]).entries()){
  if(!f||!f.matchId||!Array.isArray(f.territories)||!f.territories.includes(country)||/[?#].*(token|key|secret)=/i.test(String(f.url||'')))continue;
  const mid=String(f.matchId);const base=/^[mw]/.test(mid)?mid:'w'+mid;if(!entitled(base))continue;
  const p=playback(f.url,f.type);if(!p||(p.geo.length&&!p.geo.includes(country)))continue;
  items.push({id:'provider-'+i,matchId:mid,title:String(f.name||'Match '+mid).slice(0,160),source:'Configured external feed',url:p.url,type:p.type,state:'configured'});
 }
 return items.slice(0,200);
}
