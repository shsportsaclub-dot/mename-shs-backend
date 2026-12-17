import {detectMatchDivision} from './sh-gender-division.mjs';
const formats=new Map(Object.entries({test:'TEST',odi:'ODI',t20:'T20',t20i:'T20',t10:'T10',hundred:'THE_HUNDRED',the_hundred:'THE_HUNDRED','90_balls':'90_BALLS',super_6:'SUPER_6'}));
const formatOf=v=>formats.get(String(v??'').trim().toLowerCase().replace(/[ -]+/g,'_'));
const text=v=>typeof v==='string'?v.trim():'';
const key=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s*,\s*/g,', ').replace(/\s+/g,' ');
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const list=x=>Array.isArray(x)?x:[];
const ballsByFormat={T20:120,ODI:300,T10:60,THE_HUNDRED:100,'90_BALLS':90,SUPER_6:36};
export function archiveQuery(fixture){
 const venue=text(fixture?.venue),format=formatOf(fixture?.type),date=text(fixture?.dateTimeGMT);
 if(!venue||venue.length>120||!format||!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(date)||!Number.isFinite(Date.parse(date)))return null;
 const gender=detectMatchDivision(fixture).archiveGender;
 if(!gender)return null;
 const before=date.slice(0,10)+'T00:00:00Z';
 const qs=new URLSearchParams({q:venue.split(',')[0],type:format,gender,limit:'100'});
 return {venueId:key(venue),venue,format,before,gender,path:'/api/history/matches?'+qs};
}
export function adaptArchive(query,rows){
 if(!query)return [];
 const cutoff=query.before.slice(0,10), out=[];
 for(const m of list(rows)){
  if(!/^\d+$/.test(m?.id)||key(m?.v)!==query.venueId||formatOf(m?.t)!==query.format||m?.g!==query.gender||detectMatchDivision({gender:m?.g,teams:m?.tm,event:m?.ev}).archiveGender!==query.gender||
    !/^\d{4}-\d\d-\d\d$/.test(m.d)||!Number.isFinite(Date.parse(m.d))||m.d>=cutoff)continue;
  const teams=list(m.tm).map(text),winner=text(m.w),res=text(m.res);
  if(teams.length!==2||new Set(teams).size!==2||!teams.includes(winner))continue;
  const sc=list(m.sc), limit=ballsByFormat[query.format];
  if(sc.length<2||sc.some(i=>!teams.includes(i?.t)||!nat(i?.b)||!nat(i?.r)||!nat(i?.w)))continue;
  if(limit&&(sc.length!==2||sc[0].t===sc[1].t||sc.some(i=>i.b>limit||i.w>10)||(sc[0].b!==limit&&sc[0].w!==10)))continue;
  const [a,b]=sc;
  const defended=/^(\d+) runs?$/i.exec(res), chased=/^(\d+) wickets?$/i.exec(res);
  // The compact archive does not carry the revised target. Count a defense only if both innings
  // completed and the recorded winning margin matches. Count a chase only when it passes the
  // first score and the reported wickets remaining match the innings.
  const ordinary=!!limit&&((defended&&winner===a.t&&(b.b===limit||b.w===10)&&+defended[1]===a.r-b.r&&a.r>b.r)||
   (chased&&winner===b.t&&b.r>a.r&&+chased[1]===10-b.w));
  out.push({matchId:m.id,venueId:query.venueId,format:query.format,completed:true,endedAt:m.d+'T23:59:59Z',
   verified:true,source:'SH archived scorecard',resultKind:'WIN',winnerTeamId:winner,targetAdjusted:!ordinary,
   innings:sc.map((i,n)=>({number:n+1,teamId:i.t,runs:i.r,complete:true,isSuperOver:false}))});
 }
 return out;
}
export function priorJournalCandidates(query,matches){
 if(!query)return [];
 return [...new Set(list(matches).filter(m=>m?.ended===true&&typeof m.women==='boolean'&&
  detectMatchDivision(m).archiveGender===query.gender&&key(m.venue)===query.venueId&&formatOf(m.type)===query.format&&
  /^ykm[a-f0-9]{6,20}$/.test(m.id)&&/^\d{4}-\d\d-\d\d/.test(m.dateTimeGMT??'')&&m.dateTimeGMT.slice(0,10)<query.before.slice(0,10))
  .sort((a,b)=>b.dateTimeGMT.localeCompare(a.dateTimeGMT)).map(m=>m.id))].slice(0,5);
}
export function adaptPriorJournal(query,j,id){
 const d=text(j?.mi?.dateTimeGMT).slice(0,10);
 if(!query||j?.id!==id||j.ended!==true||j.stale===true||key(j.mi?.venue)!==query.venueId||
  formatOf(j.type)!==query.format||!/^\d{4}-\d\d-\d\d$/.test(d)||d>=query.before.slice(0,10))return null;
 const figures=new Map(), bpo=query.format==='THE_HUNDRED'?5:6;
 const add=(p,k,n,b)=>{const id=p?.id;if(!/^ykp[a-z0-9]{6,32}$/i.test(id)||!nat(n)||!nat(b))return;
  const v=figures.get(id)||{playerId:id};
  const sk=k==='runs'?'ballsFaced':'ballsBowled';
  v[k]=(v[k]??0)+n;v[sk]=(v[sk]??0)+b;figures.set(id,v);
 };
 for(const inn of list(j.sc?.scorecard)){
  if(/super over/i.test(inn?.inning??''))continue;
  for(const b of list(inn?.batting))add(b?.batsman,'runs',b?.r,b?.b);
  for(const b of list(inn?.bowling)){
   const o=/^(\d{1,3})(?:\.([0-5]))?$/.exec(String(b?.o??''));
   if(o&&Number(o[2]??0)<bpo)add(b?.bowler,'wickets',b?.w,+o[1]*bpo+Number(o[2]??0));
  }
 }
 if(!figures.size)return null;
 return {matchId:id,venueId:query.venueId,format:query.format,completed:true,endedAt:d+'T23:59:59Z',
  verified:true,source:'SH exact player-ID match journal',playerStats:[...figures.values()]};
}
