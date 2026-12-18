const checkpoints={T20:[6,10,15,20],ODI:[10,15,20,25,30,35,40,45,50]};
const int=v=>v!=null&&/^\d+$/.test(String(v))&&Number.isSafeInteger(Number(v))?Number(v):null;
const inningNo=v=>Number(/^(?:([12]))$/.exec(String(v??'').trim())?.[1]??/\binnings?\s+([12])$/i.exec(String(v??'').trim())?.[1]??0);
const special=x=>/super[ _-]*over/i.test(String(x?.bucket??x?.stage??x?.phase??x?.inning??''))||Number(x?.superOverRound)>0;
const rawScore=v=>/^(\d+)\s*[/-]\s*(\d+)$/.exec(String(v??'').trim())?.slice(1).join('/')??null;
export function stageScores(entries,deliveries){
 const snapshots=new Map();
 for(const raw of deliveries??[]){
  const no=inningNo(raw.inning), score=rawScore(raw.score);
  if(!no||raw.id==null||special(raw)||!score)continue;
  const key=no+':'+raw.id;
  if(snapshots.has(key)&&snapshots.get(key)!==score)snapshots.set(key,null);
  else snapshots.set(key,score);
 }
 return [1,2].map(no=>{
  const candidates=(entries??[]).filter(x=>x?.inningNumber===no&&!special(x));
  const out=new Map();if(candidates.length!==1)return out;
  const x=candidates[0], bpo=int(x.ballsPerOver);
  if(!bpo)return out;
  for(const p of x.ballTimeline??[]){
   if(!p?.legal||!p.verifiedStage||int(p.legalBalls)===null||p.legalBalls<=0)continue;
   const score=snapshots.get(no+':'+p.id);
   if(score)out.set(p.legalBalls,score);
  }
  const c=x.confirmed??{}, o=/^(\d+)(?:\.(\d))?$/.exec(String(c.overs??''));
  const r=int(c.runs), w=int(c.wickets), slot=o?Number(o[2]??0):bpo;
  if(o&&slot<bpo&&r!==null&&w!==null)out.set(Number(o[1])*bpo+slot,r+'/'+w);
  return out;
 });
}
export function inningsAnalysis(format,entries,deliveries,stages=stageScores(entries,deliveries)){
 const fmt=String(format??'').toUpperCase();
 return (Object.hasOwn(checkpoints,fmt)?checkpoints[fmt]:[]).map(over=>[over,stages[0].get(over*6)??null,stages[1].get(over*6)??null]);
}
export function ballUpdate(state,fixture,key){
 const same=state?.fixture===fixture;
 const seen=same?new Set(state.seen):new Set();
 const play=!!(key&&seen.size&&!seen.has(key));
 if(key)seen.add(key);
 return {fixture,seen,play};
}
