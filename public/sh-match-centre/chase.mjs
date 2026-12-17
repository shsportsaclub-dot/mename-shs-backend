import {recordedDeliveries} from './details.mjs';
const integer=v=>v!==''&&v!=null&&Number.isSafeInteger(+v)&&+v>=0?+v:null;
const name=v=>String(v??'').replace(/\s+innings?\s*\d+\s*$/i,'').trim();
const equiv=(a,b)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
export function ballsFromOvers(overs,bpo){
 const m=/^(\d+)(?:\.(\d))?$/.exec(String(overs??'').trim());
 const n=integer(bpo), r=m?Number(m[2]??0):null;
 return m&&n>0&&r<n?integer(Number(m[1])*n+r):null;
}
const unique=(a,f)=>{const m=(a??[]).filter(f);return m.length===1?m[0]:null;};
const score=v=>/^(\d+)\s*[-/]\s*(\d+)$/.exec(String(v??'').trim())?.slice(1).map(Number)??null;
export function chaseMetrics(m,j,v){
 const format=String(v?.format?.key??m?.type??'').toUpperCase();
 const bounded=['ODI','T20','T10','THE_HUNDRED','90_BALLS','SUPER_6'].includes(format);
 const phase=m?.ended===true?'complete':format==='TEST'?'test':
  bounded&&m?.started===true&&m.score?.length===1?'first':'chase';
 const out={target:null,rrr:null,equation:null,stage:null,conflict:null,phase};
 if(!m?.id||j?.id!==m.id||(phase!=='complete'&&j.stale===true)||j.derived===true||!bounded)return out;
 const live=m.score?.at(-1);
 const corroborate=(n,snap,entry)=>{
  const card=unique(j.sc?.scorecard,c=>equiv(name(c?.inning),name(snap?.inning))&&/\binnings?\s+([12])$/i.exec(c?.inning??'')?.[1]===String(n)&&
   ['r','w','o'].every(k=>snap?.[k]!=null&&snap[k]!==''&&c?.totals?.[k]!=null&&c.totals[k]!==''&&Number(snap[k])===Number(c.totals[k])));
  if(!card)return entry;
  return {...entry,ballsPerOver:entry?.ballsPerOver??v.format?.ballsPerOver,maxOvers:entry?.maxOvers??v.format?.maxOvers,
   confirmed:{inning:card.inning,runs:card.totals.r,wickets:card.totals.w,overs:card.totals.o,
    target:card.totals.target??(equiv(name(entry?.confirmed?.inning),name(card.inning))?entry?.confirmed?.target:null)}};
 };
 const a=corroborate(1,m.score?.[0],v?.scorecard?.innings1), b=corroborate(2,live,v?.scorecard?.innings2);
 if(!a||!b||!live||!equiv(live.inning,b.confirmed?.inning??b.inning)||m.started!==true&&m.ended!==true)return out;
 const bpo=integer(b.ballsPerOver), stage=ballsFromOvers(live.o,bpo), r=integer(live.r), w=integer(live.w);
 if(stage===null||r===null||w===null)return out;
 const normalized=a.ballsPerOver===b.ballsPerOver;
 const synced=integer(b.confirmed?.runs)===r&&integer(b.confirmed?.wickets)===w&&ballsFromOvers(b.confirmed?.overs,bpo)===stage;
 const direct=integer(live.target) || (synced?integer(b.confirmed?.target):null);
 const explicitLimit=integer(live.maxBalls??live.allocatedBalls);
 const total=bounded?integer(b.maxOvers)*bpo:0;
 const status=String(m.status??'').trim();
 const journalStatus=String(j.mi?.status??'').trim();
 const revised=/\b(?:dls|d\/l|rain|revised|reduced|adjusted|par score|vjd|duckworth|abandon(?:ed)?)\b/i.test(status+' '+journalStatus+' '+String(j.mi?.note??''));
 const first=m.score?.find(s=>equiv(s.inning,a.confirmed?.inning??a.inning));
 const old=integer(a.confirmed?.runs);
 const firstAgrees=!!first&&old!==null&&integer(first.r)===old;
 const regularFull=firstAgrees&&normalized&&total>0&&ballsFromOvers(first.o,bpo)===total&&ballsFromOvers(a.confirmed?.overs,bpo)===total&&
   integer(first.w)!==null&&integer(first.w)===integer(a.confirmed?.wickets)&&(!explicitLimit||explicitLimit===total)&&!revised;
 if(phase==='complete'){
  if(direct)out.target=direct;
  else if(synced&&regularFull&&r>=old+1&&w<10&&equiv(j.mi?.matchWinner,name(live.inning))&&/won by \d+ wickets?\b/i.test(journalStatus))out.target=old+1;
  return out;
 }
 const full=/^(.+?)\s+needs?\s+(\d+)\s+runs?(?:\s+in\s+(\d+)\s+balls?)?[.!]?$/i;
 const eq=full.exec(status.replace(/^drinks break\s*[-–:]\s*/i,''))??/^drinks break\s*[-–:]\s*(.+?)\s+needs?\s+(\d+)[.!]?$/i.exec(status);
 if(eq&&equiv(name(live.inning),eq[1])){
  const needed=integer(eq[2]), left=integer(eq[3]);
  const target=needed>0?r+needed:null;
  const limit=explicitLimit||(revised?0:total);
  const verifiedTarget=direct||old+1, verifiedLeft=limit-stage;
  // Prefer the confirmed scorecards and legal balls when prose lags behind.
  // Without a verified full-length chase, keep the existing conflict guards.
  if(synced&&regularFull&&(!direct||direct===old+1)&&verifiedTarget>r&&verifiedLeft>0&&
    (target!==verifiedTarget||left!==verifiedLeft)){
   const required=verifiedTarget-r;
   out.target=verifiedTarget;
   out.rrr=(required*bpo/verifiedLeft).toFixed(2);
   out.equation={team:name(live.inning),needed:required,left:verifiedLeft,calculated:true,
    corrected:target!==verifiedTarget||left!==null&&left!==verifiedLeft};
  }else{
   if(direct&&target===direct||!direct&&!revised&&firstAgrees&&target===old+1)out.target=target;
   else if(target)out.conflict='target';
   out.equation={team:name(live.inning),needed,left};
   if(out.target&&left>0&&limit>0&&limit-stage===left)out.rrr=(needed*bpo/left).toFixed(2);
   else if(out.target&&left!==null&&limit>0&&limit-stage!==left)out.conflict='balls';
  }
 }else if(direct){
  out.target=direct;
  const limit=explicitLimit||(regularFull?total:0);
  if(limit>stage&&direct>r){
   const left=limit-stage,needed=direct-r;
   out.rrr=(needed*bpo/left).toFixed(2);out.equation={team:name(live.inning),needed,left,calculated:true};
  }
 }else if(synced&&regularFull&&/^(?:live|in play|.* opt(?:s|ed)? to (?:bat|bowl|field))$/i.test(status)&&stage<total&&r<=old){
  out.target=old+1;
  const needed=out.target-r,left=total-stage;
  out.rrr=(needed*bpo/left).toFixed(2);out.equation={team:name(live.inning),needed,left,calculated:true};
 }
 if(!normalized||!bounded||stage===0)return out;
 const isStage=x=>x.legal===true&&x.verifiedStage===true&&x.legalBalls===stage;
 const firstBall=unique(a.ballTimeline,isStage), second=unique(b.ballTimeline,isStage);
 if(!firstBall||!second)return out;
 const raw=recordedDeliveries(j);
 const check=(id,n)=>unique(raw,x=>String(x.id)===String(id)&&(Number(x.inning)===n||new RegExp('\\binnings?\\s*'+n+'$','i').test(String(x.inning))));
 const one=score(check(firstBall.id,1)?.score), two=score(check(second.id,2)?.score);
 if(one&&two&&two[0]===r&&two[1]===w)
  out.stage={overs:String(live.o),firstTeam:name(a.confirmed?.inning??a.inning),chaseTeam:name(live.inning),runs:one[0],wickets:one[1],diff:r-one[0]};
 return out;
}
