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
export function ballUpdate(state,fixture,key,point){
 const same=state?.fixture===fixture;
 const cursors=same?new Map(state.cursors):new Map();
 const valid=key&&point?.scope&&Number.isSafeInteger(point.over)&&point.over>=0&&Number.isSafeInteger(point.ball)&&point.ball>0;
 if(!valid)return {fixture,cursors,armed:false,active:null,play:false};
 const prior=cursors.get(point.scope);
 const fresh=!prior||point.over>prior.over||point.over===prior.over&&point.ball>prior.ball;
 const play=!!(fresh&&prior&&same&&state.armed&&state.active===point.scope&&point.previousKey===prior.key&&key!==prior.key);
 if(fresh)cursors.set(point.scope,{key,over:point.over,ball:point.ball});
 return {fixture,cursors,armed:true,active:point.scope,play};
}
