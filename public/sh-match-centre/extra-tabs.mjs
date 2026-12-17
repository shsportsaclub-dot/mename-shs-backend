import {pick,inningLabel,playerRole} from './mobile-language.mjs';
const list=v=>Array.isArray(v)?v:[];
const name=v=>typeof v==='string'?v.trim():typeof v?.name==='string'?v.name.trim():'';
export function playerMatchFacts(j,matchId,playerId){
 if(!playerId||!matchId||j?.id!==matchId)return [];
 const facts=[];
 for(const inn of list(j.sc?.scorecard)){
  for(const b of list(inn.batting)) if(b?.batsman?.id===playerId)
   facts.push({kind:'bat',inning:inn.inning,r:b.r,b:b.b,fours:b['4s'],sixes:b['6s']});
  for(const b of list(inn.bowling)) if(b?.bowler?.id===playerId)
   facts.push({kind:'bowl',inning:inn.inning,r:b.r,o:b.o,w:b.w,eco:b.eco});
 }
 return facts;
}
export function standingRows(points){
 return list(points).flatMap(v=>Array.isArray(v?.teams)?v.teams:v?[v]:[]).map(t=>[
  t?.rank??t?.position,name(t?.team??t?.teamName??t?.name),t?.played??t?.matches??t?.p,t?.won??t?.w,t?.lost??t?.l,
  t?.tied??t?.ties??t?.t,t?.noResult??t?.no_result??t?.no_results??t?.nr,t?.points??t?.pts,t?.net_run_rate??t?.netRunRate??t?.nrr
 ]).filter(x=>x[1] && x.slice(2).some(a=>a!=null));
}
export function leagueStandingGroups(data,id){
 if(!/^[a-z0-9_-]{1,80}$/i.test(id??'')||data?.id!==id)return [];
 return list(data.groups).map(g=>({
  name:name(g?.name),rows:standingRows(g?.rows??g?.teams).sort((a,b)=>(Number(a[0])||Infinity)-(Number(b[0])||Infinity))
 })).filter(g=>g.rows.length);
}
export function showPlayer(dialog,p,matchId,j,lang){
 const t=(a,b)=>pick(lang,a,b);
 const safe=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e;};
 const content=dialog.querySelector('[data-player-stats]');
 const fact=playerMatchFacts(j,matchId,p.id);
 dialog.querySelector('h2').textContent=p.name;
 dialog.querySelector('button').textContent=t('Close','మూసివేయండి');
 content.replaceChildren();
 if(p.role)content.append(safe('p',playerRole(p.role,lang),'muted'));
 content.append(safe('h3',t('This match','ఈ మ్యాచ్')));
 for(const x of fact){
  const bits=x.kind==='bat'?[[t('Runs','పరుగులు'),x.r],[t('Balls','బంతులు'),x.b],['4s',x.fours],['6s',x.sixes]]:
   [[t('Overs','ఓవర్లు'),x.o],[t('Runs conceded','ఇచ్చిన పరుగులు'),x.r],[t('Wickets','వికెట్లు'),x.w],[t('Economy','ఎకానమీ'),x.eco]];
  content.append(safe('strong',inningLabel(x.inning,lang)),safe('p',bits.filter(z=>z[1]!=null).map(([l,v])=>l+': '+v).join(' · ')));
 }
 if(!fact.length)content.append(safe('p',t('No batting or bowling figures recorded for this player.','ఈ ఆటగాడి బ్యాటింగ్ లేదా బౌలింగ్ గణాంకాలు ఇంకా నమోదు కాలేదు.'),'muted'));
 content.append(safe('p',t('Career history is not supplied by this match feed.','ఈ మ్యాచ్ ఫీడ్‌లో కెరీర్ చరిత్ర అందుబాటులో లేదు.'),'muted'));
 if(!dialog.open)dialog.showModal();
}

// Timestamped SH series-table snapshots for the cross-origin static review.
export const leagueSnapshots=Object.freeze({"s31fcb5c493":{"at":"2026-12-17T15:43:45Z","data":{"id":"s31fcb5c493","groups":[{"name":"Big Bash League 2026-27","rows":[{"team":"Sydney Sixers","rank":1,"played":1,"won":1,"lost":0,"tied":null,"no_result":0,"points":2,"net_run_rate":2.8},{"team":"Perth Scorchers","rank":2,"played":1,"won":1,"lost":0,"tied":null,"no_result":0,"points":2,"net_run_rate":1.221},{"team":"Adelaide Strikers","rank":3,"played":1,"won":1,"lost":0,"tied":null,"no_result":0,"points":2,"net_run_rate":0.9},{"team":"Brisbane Heat","rank":4,"played":2,"won":1,"lost":1,"tied":null,"no_result":0,"points":2,"net_run_rate":-1.236},{"team":"Melbourne Stars","rank":6,"played":0,"won":0,"lost":0,"tied":null,"no_result":0,"points":0,"net_run_rate":0},{"team":"Hobart Hurricanes","rank":5,"played":1,"won":0,"lost":1,"tied":null,"no_result":0,"points":0,"net_run_rate":-0.322},{"team":"Sydney Thunder","rank":8,"played":1,"won":0,"lost":1,"tied":null,"no_result":0,"points":0,"net_run_rate":-0.9},{"team":"Melbourne Renegades","rank":7,"played":1,"won":0,"lost":1,"tied":null,"no_result":0,"points":0,"net_run_rate":-1.221}]}]}},"se170ef461c":{"at":"2026-12-17T15:49:50Z","data":{"id":"se170ef461c","groups":[{"name":"International League T20 2026","rows":[{"team":"Gulf Giants","rank":1,"played":10,"won":6,"lost":4,"tied":null,"no_result":0,"points":12,"net_run_rate":0.577},{"team":"Abu Dhabi Knight Riders","rank":2,"played":10,"won":6,"lost":4,"tied":null,"no_result":0,"points":12,"net_run_rate":0.012},{"team":"MI Emirates","rank":3,"played":10,"won":6,"lost":4,"tied":null,"no_result":0,"points":12,"net_run_rate":-0.004},{"team":"Dubai Capitals","rank":4,"played":10,"won":5,"lost":5,"tied":null,"no_result":0,"points":10,"net_run_rate":-0.254},{"team":"Sharjah Warriorz","rank":5,"played":10,"won":4,"lost":6,"tied":null,"no_result":0,"points":8,"net_run_rate":-0.002},{"team":"Desert Vipers","rank":6,"played":10,"won":3,"lost":7,"tied":null,"no_result":0,"points":6,"net_run_rate":-0.304}]}]}},"s43d277e479":{"at":"2026-12-17T15:49:50Z","data":{"id":"s43d277e479","groups":[{"name":"Oman D20 League 2026","rows":[{"team":"Yalla Shabab Giants","rank":1,"played":8,"won":7,"lost":1,"tied":null,"no_result":0,"points":14,"net_run_rate":1.455},{"team":"Majees Titans","rank":2,"played":8,"won":6,"lost":2,"tied":null,"no_result":0,"points":12,"net_run_rate":1.422},{"team":"Royal Oman Stallions","rank":3,"played":7,"won":4,"lost":3,"tied":null,"no_result":0,"points":8,"net_run_rate":0.27},{"team":"IAS Invincibles","rank":4,"played":8,"won":3,"lost":5,"tied":null,"no_result":0,"points":6,"net_run_rate":0.178},{"team":"Muscat Thunders","rank":5,"played":7,"won":3,"lost":4,"tied":null,"no_result":0,"points":6,"net_run_rate":-0.881},{"team":"Mustafa Fragrance Strikers","rank":6,"played":8,"won":0,"lost":8,"tied":null,"no_result":0,"points":0,"net_run_rate":-2.5}]}]}}});
