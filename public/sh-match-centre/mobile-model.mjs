import {ballsFromOvers} from './chase.mjs';
import {recordedDeliveries} from './details.mjs';
export const list=v=>Array.isArray(v)?v:[];
export const name=v=>String(typeof v==='string'?v:v?.name??'').trim();
export const value=v=>v==null||v===''?'—':String(v);
const slot=v=>/^(\d+)$/.exec(String(v??'').trim())?.[1]??/\binnings?\s*(\d+)$/i.exec(String(v??'').trim())?.[1];
const norm=v=>name(v).toLowerCase().replace(/\s+/g,' ');
const so=b=>Number(b?.superOverRound??b?.soRound)>0||/super[\s_-]*over/i.test(String(b?.stage??b?.phase??b?.inning??''));
const valid=v=>v!=null&&v!==''&&Number.isFinite(Number(v));
export function matchPhase(m){
 return m?.ended===true?'RESULT':m?.started===true&&m?.ended===false?'LIVE':'';
}
export function outcomeChip(b){
 if(!b) return null;
 const extra=String(b.xtype??b.extraType??'').toLowerCase();
 if(b.wicket===true)return {label:'W',tone:'w',title:'Wicket recorded'};
 if(b.wide===true||extra==='wd'||extra==='w')return {label:'WD',tone:'x',title:'Wide'};
 if(b.noball===true||b.noBall===true||extra==='nb')return {label:'NB',tone:'x',title:'No-ball'};
 if(b.six===true)return {label:'6',tone:'six',title:'SIX'};
 if(b.four===true)return {label:'4',tone:'four',title:'FOUR'};
 if(!valid(b.runs))return {label:'—',tone:'',title:'Outcome unavailable'};
 return {label:String(b.runs)+(extra==='lb'?'lb':extra==='b'?'b':''),tone:'',title:Number(b.runs)===0?'Dot ball':b.runs+' R'};
}
export function liveSummary(j,m,view){
 const all=list(j?.sc?.scorecard);
 const live=list(m?.score).at(-1);
 const team=v=>norm(v).replace(/\s+innings?\s*\d+\s*$/,'');
 const matches=live?all.filter(c=>team(c?.inning)!==''&&team(c.inning)===team(live.inning)&&so(c)===so(live)&&
   ['r','w','o'].every(k=>valid(c.totals?.[k])&&valid(live[k])&&+c.totals[k]===+live[k])):[];
 const card=live?(matches.length===1?matches[0]:all.find(x=>norm(x?.inning)===norm(live?.inning))):all.at(-1);
 const row=live??card?.totals;
 const inning=String(matches.length===1?card.inning:live?.inning??card?.inning??'');
 const balls=recordedDeliveries(j).filter(b=>slot(inning)!=null&&slot(inning)===slot(b.inning)&&so({inning})===so(b));
 // A late insertion does not move the display back to an older delivery.
 balls.sort((a,b)=>Number(b.over)-Number(a.over)||Number(b.ball)-Number(a.ball));
 const last=balls[0], event=outcomeChip(last);
 const round=b=>b?.superOverRound??b?.soRound??'';
 const keyOf=b=>b?JSON.stringify([b.inning,b.stage??b.phase??'',round(b),b.id]):null;
 const sameScope=b=>b&&so(b)===so(last)&&String(round(b))===String(round(last));
 const priorBall=balls.find(b=>sameScope(b)&&(Number(b.over)<Number(last.over)||Number(b.over)===Number(last.over)&&Number(b.ball)<Number(last.ball)));
 const eventPoint=last?{scope:JSON.stringify([slot(last.inning),so(last),round(last)]),over:Number(last.over),ball:Number(last.ball),previousKey:keyOf(priorBall)}:null;
 const same=!!row&&!!card?.totals&&['r','w','o'].every(k=>valid(row[k])&&valid(card.totals[k])&&+row[k]===+card.totals[k]);
 const exact=list(view?.scorecard?.list).find(x=>(norm(x?.confirmed?.inning??x?.inning)===norm(inning)));
 const rateOk=same&&exact?.confirmed&&valid(exact.confirmed.runs)&&valid(exact.confirmed.overs)&&+exact.confirmed.runs===+row.r&&+exact.confirmed.overs===+row.o;
 const activeIds=[card?.striker,card?.nonstriker].map(v=>String(v?.id??v??'')).filter(Boolean);
 const batters=activeIds.map(id=>list(card?.batting).find(b=>String(b?.batsman?.id??'')===id)).filter(Boolean).map(b=>({...b,isStriker:String(b.batsman.id)===String(card.striker?.id??card.striker)}));
 const bowler=last&&name(last.bowler)?list(card?.bowling).find(b=>norm(b?.bowler)===norm(last.bowler)):null;
 const overGroups=new Map();
 for(const b of balls.slice().reverse()){
  const n=Number(b.over)+1, group=overGroups.get(n)??[];
  group.push(outcomeChip(b));overGroups.set(n,group);
 }
 const fmt=String(view?.format?.key??m?.type??j?.type??'').toUpperCase();
 const bpo=exact?.ballsPerOver??(['T20','T10','ODI','TEST'].includes(fmt)?6:fmt==='THE_HUNDRED'?5:null);
 const legal=ballsFromOvers(row?.o,bpo);
 const crr=legal>0&&valid(row?.r)&&Number(row.r)>=0?(Number(row.r)*bpo/legal).toFixed(2):same&&legal===null?card.totals.rr:null;
 return {inning,runs:row?.r,wickets:row?.w,overs:row?.o,crr,
  target:rateOk&&valid(exact?.confirmed?.target)?exact.confirmed.target:null,rrr:rateOk?exact.rrr:null,
  event,eventKey:last&&event?.label!=='—'?keyOf(last):null,eventPoint,oversStrip:[...overGroups].sort(([a],[b])=>a-b).slice(-8),batters,bowler,card,all};
}

export function inningsFootnotes(card,view){
 const extras=[['total','Extras'],['b','Byes'],['lb','Leg byes'],['w','Wides'],['nb','No-balls'],['p','Penalty']]
  .filter(([key])=>valid(card?.extras?.[key]))
  .map(([key,label])=>({label,runs:Number(card.extras[key])}));
 const falls=list(card?.fow).filter(f=>f&&(valid(f.wicket)||valid(f.score))).map(f=>({
  wicket:f.wicket,score:f.score,over:f.over,player:name(f.batsman??f.batter??f.player)
 }));
 const didNotBat=list(card?.didNotBat).map(name).filter(Boolean);
 const matched=list(view?.scorecard?.list).filter(x=>{
  const a=x?.confirmed,b=card?.totals;
  return norm(card?.inning)!==''&&norm(a?.inning)===norm(card.inning)&&
    [[a.runs,b?.r],[a.wickets,b?.w],[a.overs,b?.o]].every(([l,r])=>valid(l)&&valid(r)&&+l===+r);
 });
 const bt=matched.length===1?matched[0].ballTotals:null;
 const delta=Number.isFinite(bt?.reconciledDelta)&&bt?.count>0&&bt.reconciledDelta!==0?bt.reconciledDelta:null;
 return {extras,falls,didNotBat,delta};
}
