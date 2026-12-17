import {recordedDeliveries} from './details.mjs';

const slot=b=>{
 const s=String(b.inning??'').trim();
 const m=/^(\d+)$/.exec(s)||/\binnings?\s*(\d+)$/i.exec(s);
 const n=Number(m?.[1]);
 if(!Number.isSafeInteger(n)||n<1||n>4)return null;
 if(/super[\s_-]*over/i.test([s,b.stage,b.phase].filter(Boolean).join(' '))||Number(b.superOverRound??b.soRound)>0)return null;
 return [n,Number(b.over),Number(b.ball)];
};
const compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
export function createWicketAlertWatcher(){
 let activeId=null,frontier=null,seen=new Set();
 const reset=()=>{activeId=null;frontier=null;seen=new Set();};
 function inspect(matchId,journal,live=true){
  if(!live){reset();return [];}
  if(!matchId||journal?.id!==matchId||journal.derived===true||journal.stale===true)return [];
  if(activeId!==matchId){reset();activeId=matchId;}
  const start=frontier;
  const next=[];
  for(const b of recordedDeliveries(journal)){
   if(b.derived===true||b.isDerived===true||b._isDerivedBall===true)continue;
   const p=slot(b);if(!p)continue;
   const key=JSON.stringify([p[0],String(b.id).trim()]);
   if(frontier===null||compare(p,frontier)>0)frontier=p;
   if(seen.has(key))continue;
   seen.add(key);
   if(start&&compare(p,start)>0&&b.wicket===true)next.push({p,b});
  }
  // A new ID mapped onto a previously observed ball is ambiguous; do not alert for that possible correction.
  return next.sort((a,b)=>compare(a.p,b.p)).map(x=>x.b);
 }
 return {reset,inspect};
}
