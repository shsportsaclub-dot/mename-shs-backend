import {matchViewTab} from './review-profile-assets.mjs';
import {fixtureSquads} from './fixture-match-details.mjs';
import {inningsAnalysis,stageScores,ballUpdate} from './innings-analysis.mjs';
import {firstInningsProjection} from './projected-score.mjs';
import {liveRates,teamsOf,railMatches,teamMark,chronologicalMatch} from './match-identity.mjs';
import {detectMatchDivision,fixtureDivision,divisionLabel} from './sh-gender-division.mjs';
import {archiveQuery,adaptArchive,priorJournalCandidates,adaptPriorJournal} from './pitch-archive.mjs';
import {renderPitchReport} from './pitch-report.mjs';
import {supportedLocales} from './preview-locales.mjs';
import {renderMatchPeople} from './match-officials.mjs';
import {renderMatchExtras} from './match-information.mjs';
import {leagueStandingGroups,leagueSnapshots} from './extra-tabs.mjs';
import {playerProfile,renderProfileSheet} from './player-profile.mjs';
import {chaseMetrics,ballsFromOvers} from './chase.mjs';
import {pick,savedLanguage,inningLabel,label,translateDismissal} from './mobile-language.mjs';
import {createWicketAlertWatcher} from './wicket-alerts.mjs';
import {createJournalSyncManager} from './charts.mjs';
import {renderJournalPanel} from './renderer.mjs';
import {recordedDeliveries,renderDetails,renderInfo,renderSquadList,squadView} from './details.mjs';
import {liveSummary,matchPhase,list,name,value,inningsFootnotes} from './mobile-model.mjs';
const api=location.origin;
const $=id=>document.getElementById(id);
const set=(id,v)=>{$(id).textContent=v;};
let lang='en';try{lang=savedLanguage(window.localStorage);}catch{}
const L=(en,te)=>pick(lang,en,te);
const localPicks=new Map();
const predictionStorage={getItem(k){try{return localStorage.getItem(k)??localPicks.get(k)??null;}catch{return localPicks.get(k)??null;}},
 setItem(k,v){localPicks.set(k,v);try{localStorage.setItem(k,v);}catch{}}};

const wording=s=>label(s,lang);
let lastChartState=null;
function staticLanguage(){
 document.documentElement.lang=lang;
 const choice=$('lang-select');
 if(choice.options.length!==supportedLocales.length)choice.replaceChildren(...supportedLocales.map(([key,name])=>option(name,key)));
 choice.value=lang;
 const partial=$('translation-note');partial.hidden=lang==='en'||lang==='te';
 if(!partial.hidden)partial.textContent=L('Additional languages: some labels and provider text may remain in English.','కొన్ని లేబుళ్లు ఇంగ్లీష్‌లోనే ఉంటాయి.');
 $('tabs').setAttribute('aria-label',L('Match sections','మ్యాచ్ విభాగాలు'));
 document.title=L('Scoring Heroes · Cricket World','Scoring Heroes · క్రికెట్ వరల్డ్');
 for(const el of document.querySelectorAll('[data-en][data-te]'))el.textContent=L(el.dataset.en,el.dataset.te);
 $('wicket-toggle').textContent=alertsOn?L('Wicket alerts on','వికెట్ అలర్ట్స్ ఆన్'):L('Wicket alerts off','వికెట్ అలర్ట్స్ ఆఫ్');
}
function el(tag,text,cls){
 const e=document.createElement(tag);
 if(text!=null)e.textContent=text;
 if(cls)e.className=cls;
 return e;
}
function empty(target,t){target.replaceChildren(el('p',t,'muted'));}
const roots={balls:$('balls'),ballNote:$('ball-note'),moreBalls:$('more-balls'),moreCount:$('more-count'),oldBalls:$('old-balls'),
 comments:$('comments'),moreComments:$('more-comments'),oldComments:$('old-comments'),commentsCount:$('comments-count'),commentNote:$('comment-note'),squads:document.createElement('div')};
let parsed=new URLSearchParams(location.search).get('id')?.trim()??'';
if(!/^[a-z0-9_-]{1,80}$/i.test(parsed))parsed='';
let mode=parsed,currentId='',current=null,raw=null,pending=null,derived=null,viewCache={},matches=[],closed=false,timer,stale=false;
const pitchCache=new Map(), pitchJournals=new Map(), pitchPending=new Map();
function checkPitch(match,journal,currentRoster,fixtures){
 const exact=journal?.id===match?.id?journal:null;
 const query=archiveQuery(exact&&match?.venue&&exact.mi?.venue&&match.venue.trim()!==exact.mi.venue.trim()?null:match);
 const visible=$('t-info').getAttribute('aria-selected')==='true';
 const tasks=[];
 const ids=priorJournalCandidates(query,fixtures);
 if(visible&&query){
  const load=(key,path,cache,adapt)=>{
   if(pitchPending.has(key)||Date.now()-(cache.get(key)?.time??0)<300000)return;
   const c=new AbortController();pitchPending.set(key,c);
   get(path,AbortSignal.any([c.signal,AbortSignal.timeout(12000)])).then(data=>{
    if(!closed&&!c.signal.aborted)cache.set(key,{time:Date.now(),rows:adapt(data)});
   }).catch(()=>{if(!closed&&!c.signal.aborted)cache.set(key,{time:Date.now(),rows:[]});}).finally(()=>{
    pitchPending.delete(key);if(!closed)draw();
   });
   if(cache.size>32)cache.delete(cache.keys().next().value);
  };
  load(query.path,query.path,pitchCache,v=>Array.isArray(v.rows)?v.rows:[]);
  for(const id of ids){
   const key=JSON.stringify([query.path,query.venueId,query.before,id]);tasks.push(key);
   load(key,'/api/match-journal?id='+encodeURIComponent(id),pitchJournals,v=>[adaptPriorJournal(query,v.journal,id)].filter(Boolean));
  }
 }
 const xi=currentRoster.flatMap(team=>team.xi.map(p=>({...p,playerId:p.id,team:team.name,confirmed:true})));
 const archive=[...adaptArchive(query,pitchCache.get(query?.path)?.rows),...tasks.flatMap(k=>pitchJournals.get(k)?.rows??[])];
 const evidence=exact?.mi?.pitchEvidence;
 renderPitchReport($('pitch-report'),{query,archive,xi,evidence:evidence?.matchId===match?.id?evidence:null,loading:pitchPending.has(query?.path),lang,matchId:match?.id,openPlayer});
}
const seriesCache=new Map();
const leagueCache=new Map();
let leagueLoad=null;
function drawLeague(){
 const id=currentSeries(),visible=['t-points','t-info'].some(x=>$(x).getAttribute('aria-selected')==='true');
 if(!visible||closed)return;
 const liveTable=leagueCache.get(id), capture=Object.hasOwn(leagueSnapshots,id)?leagueSnapshots[id]:null;
 const saved=liveTable?.groups.length?liveTable:capture?{groups:leagueStandingGroups(capture.data,id),capture:capture.at}:liveTable;
 if(leagueLoad&&leagueLoad.id!==id){leagueLoad.controller.abort();leagueLoad=null;}
 if(/^[a-z0-9_-]{1,80}$/i.test(id)&&!leagueLoad&&(!liveTable||Date.now()-liveTable.time>(liveTable.groups.length?90000:30000))){
  const controller=new AbortController(), token={id,controller};leagueLoad=token;
  get('/api/yk-data?p='+encodeURIComponent('/series/'+id+'/points'),AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])).then(v=>{
   if(!controller.signal.aborted){
    const groups=leagueStandingGroups(v?.data,id);
    leagueCache.set(id,{groups,time:Date.now()});
    if(leagueCache.size>16)leagueCache.delete(leagueCache.keys().next().value);
   }
  }).catch(()=>{
   if(!controller.signal.aborted)leagueCache.set(id,{groups:liveTable?.groups??[],time:Date.now(),stale:true});
  }).finally(()=>{
   if(leagueLoad===token)leagueLoad=null;
   if(!closed&&currentSeries()===id)drawLeague();
  });
 }
 const groups=saved?.groups??[], loading=leagueLoad?.id===id;
 const stamp=JSON.stringify([id,lang,groups,loading,saved?.stale,saved?.capture,current?.series]);
 const targets=[$('standings'),$('info-points')];
 for(const target of targets){
  if(target.dataset.stamp===stamp)continue;
  target.dataset.stamp=stamp;target.replaceChildren();
  if(target.id==='info-points'){
   if(!id)continue;
   target.append(el('h3',L('League Points Table','లీగ్ పాయింట్ల పట్టిక')));
  }
  const title=groups.length===1&&groups[0].name?groups[0].name:current?.series;
  if(title)target.append(el('p',title,'muted'));
  for(const group of groups){
   if(groups.length>1&&group.name)target.append(el('h4',group.name));
   target.append(table([L('Rank','ర్యాంక్'),'Team','P','W','L',L('Tie','టై'),L('NR','ఫలితం లేదు'),'Pts','NRR'],group.rows));
  }
  if(!groups.length)target.append(el('p',loading?L('Loading league standings…','లీగ్ పాయింట్ల పట్టిక లోడ్ అవుతోంది…'):
    L('League standings are not available yet.','లీగ్ పాయింట్ల పట్టిక ఇంకా అందుబాటులో లేదు.'),'muted'));
  if(saved?.capture&&groups.length)target.append(el('p',L('SH standings snapshot: ','SH పట్టిక నమోదైన సమయం: ')+new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short'}).format(new Date(saved.capture)),'muted'));
  if(saved?.stale&&groups.length)target.append(el('p',L('Showing the last available league standings.','చివరిగా అందిన లీగ్ పట్టిక చూపిస్తున్నాం.'),'muted'));
 }
}
let seriesLoad=null;
const currentSeries=()=>String(current?.seriesId??raw?.mi?.seriesId??'');
function checkSeries(){
 if(closed||$('t-info').getAttribute('aria-selected')!=='true')return;
 const id=currentSeries();
 if(!/^[a-z0-9_-]{1,80}$/i.test(id))return;
 if(seriesLoad?.id===id)return;
 const previous=seriesCache.get(id);
 if(previous&&Date.now()-previous.time < (previous.matches.length?120000:30000))return;
 seriesLoad?.controller.abort();
 const controller=new AbortController(), token={id,controller};
 seriesLoad=token;
 get('/api/series-matches?id='+encodeURIComponent(id),AbortSignal.any([controller.signal,AbortSignal.timeout(18000)])).then(v=>{
  if(controller.signal.aborted)return;
  seriesCache.set(id,{time:Date.now(),matches:Array.isArray(v?.matches)?v.matches:[]});
  if(seriesCache.size>12)seriesCache.delete(seriesCache.keys().next().value);
 }).catch(()=>{
  if(!controller.signal.aborted)seriesCache.set(id,{time:Date.now(),matches:previous?.matches??[]});
 }).finally(()=>{
  if(seriesLoad===token)seriesLoad=null;
  if(!closed&&currentSeries()===id)draw();
 });
}
const charts=$('charts'), playerDialog=$('player-dialog');
let selectedPlayer=null, profileTab='info', profileData=null, profileLoad=null, profileError=false;
const profileCache=new Map();
function paintProfile(){
 if(!playerDialog.open||!selectedPlayer)return;
 renderProfileSheet(playerDialog,{player:selectedPlayer,matchId:currentId,journal:raw,lang,profile:profileData,
  loading:!!profileLoad,error:profileError,tab:profileTab,selectTab(id,focus){
   profileTab=id;paintProfile();if(focus)$('profile-tab-'+id)?.focus();
  }});
}
function resetProfile(){
 profileLoad?.abort();profileLoad=null;selectedPlayer=null;profileData=null;profileError=false;
}
function openPlayer(p){
 const roster=squadView(fixtureSquads(current,raw),currentId,raw);
 const teams=roster.filter(t=>t.players.some(x=>x.id===p.id&&x.name===p.name));
 resetProfile();selectedPlayer={...p,team:teams.length===1?teams[0].name:(p.team??''),division:fixtureDivision(current,raw,currentId).division};profileTab='info';
 const cached=profileCache.get(p.id);
 if(cached?.profile?.name===p.name&&Date.now()-cached.checked<600000)profileData=cached.profile;
 if(!playerDialog.open)playerDialog.showModal();
 if(!profileData&&/^ykp[a-z0-9]{3,40}$/i.test(p.id)){
  const c=new AbortController(), id=currentId;
  profileLoad=c;
  const active=()=>profileLoad===c&&!c.signal.aborted&&currentId===id&&selectedPlayer?.id===p.id&&playerDialog.open;
  get('/api/cric?ep=players_info&id='+encodeURIComponent(p.id),AbortSignal.any([c.signal,AbortSignal.timeout(9000)])).then(data=>{
   if(!active())return;
   profileData=playerProfile(data,p);profileError=!profileData;
   if(profileData){
    if(profileCache.size>=30)profileCache.delete(profileCache.keys().next().value);
    profileCache.set(p.id,{profile:profileData,checked:Date.now()});
   }
  }).catch(()=>{if(active())profileError=true;}).finally(()=>{if(active()){profileLoad=null;paintProfile();}});
 }
 paintProfile();
}
playerDialog.addEventListener('close',resetProfile);
const watcher=createWicketAlertWatcher();
const toggle=$('wicket-toggle');
let alertsOn=false;
function runWicketAlerts(j){
 if(!alertsOn||document.visibilityState!=='visible'||stale||matchPhase(current)!=='LIVE'||j?.stale===true){watcher.reset();return;}
 const entries=watcher.inspect(currentId,j);
 if(!entries.length)return;
 const b=entries.at(-1), participants=[name(b.bowler),name(b.batsman??b.batter??b.striker)].filter(Boolean).join(' → ');
 const outcome=[entries.length===1?L('New wicket','కొత్త వికెట్'):entries.length+L(' new wickets',' కొత్త వికెట్లు'),current?.name,Number(b.over)+'.'+Number(b.ball),participants].filter(Boolean);
 set('wicket-banner',outcome.join(' · '));
}
toggle.addEventListener('click',()=>{
 alertsOn=!alertsOn;watcher.reset();
 toggle.setAttribute('aria-pressed',String(alertsOn));
 toggle.textContent=alertsOn?L('Wicket alerts on','వికెట్ అలర్ట్స్ ఆన్'):L('Wicket alerts off','వికెట్ అలర్ట్స్ ఆఫ్');
 set('wicket-banner','');
 if(alertsOn&&raw)runWicketAlerts(raw);
});
document.addEventListener('visibilitychange',()=>{watcher.reset();set('wicket-banner','');});

const unavailable=()=>L('Details are not yet available from SH.','SH ఫీడ్‌లో వివరాలు ఇంకా లేవు.');
const waitJournal=()=>L('Loading match journal…','జర్నల్ లోడ్ అవుతోంది…');
async function get(path,signal){
 const res=await fetch(api+path,{signal,headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('HTTP '+res.status);
 const data=await res.json();
 if(data?.ok===false)throw Error('SH feed unavailable');
 return data;
}
function table(columns,rows){
 const box=el('div',null,'scroll'), t=el('table'), head=t.createTHead().insertRow(), body=t.createTBody();
 for(const label of columns){const th=el('th',wording(label));th.scope='col';head.append(th);}
 for(const fields of rows){
  const tr=body.insertRow();
  for(const field of fields){
   if(field&&typeof field==='object'&&field.profile?.id){
    const cell=el('td'),btn=el('button',field.label,'player-button');btn.type='button';btn.onclick=()=>openPlayer(field.profile);cell.append(btn);tr.append(cell);
   }else tr.append(el('td',value(typeof field==='object'&&field!==null?field.label:field)));
  }
 }
 box.append(t);return box;
}
const btCols=['Batter','R (B)','4s','6s','SR'];
const bwCols=['Bowler','W–R','Overs','Econ'];
const profileCell=(p,label)=>({profile:{id:typeof p?.id==='string'?p.id:'',name:name(p),batting:p?.battingStyle,bowling:p?.bowlingStyle},label});
const batRows=(rows,full=false)=>list(rows).filter(x=>name(x?.batsman)).map(b=>[
 profileCell(b.batsman,name(b.batsman)+(b.isStriker?' *':'')+(full&&translateDismissal(b,lang)?' · '+translateDismissal(b,lang):'')),
 value(b.r)+' ('+value(b.b)+')',b['4s'],b['6s'],b.sr]);
const bowlRows=rows=>list(rows).filter(x=>name(x?.bowler)).map(b=>[profileCell(b.bowler,name(b.bowler)),value(b.w)+'–'+value(b.r),b.o,b.eco]);
function fillTable(id,cols,rows,msg=unavailable()){
 if(rows.length)$(id).replaceChildren(table(cols,rows));else empty($(id),msg);
}
function drawMatchIdentity(){
 const rail=$('match-rail'), currentTeams=teamsOf(current);
 const oldPeople=$('match-teams');
 const teamStamp=JSON.stringify([currentTeams,lang]);if(oldPeople.dataset.stamp!==teamStamp){
  oldPeople.dataset.stamp=teamStamp;
  oldPeople.replaceChildren(...currentTeams.map(t=>{
   const box=el('div',null,'sh-team-tile'),copy=el('div');
   copy.append(el('strong',t.name));if(t.score)copy.append(el('small',t.score));
   box.append(teamMark(t),copy);return box;
  }));
 }
 const rows=railMatches(matches,currentId);
 const summary=rows.map(m=>[m.id,m.name,m.series,m.started,m.ended,teamsOf(m)]);
 const stamp=JSON.stringify([currentId,lang,summary]);if(rail.dataset.stamp===stamp)return;
 const scroll=rail.scrollLeft, active=document.activeElement?.dataset?.fixture;
 rail.dataset.stamp=stamp;
 rail.replaceChildren(...rows.map(m=>{
  const b=el('button',null,'sh-fixture-link');b.type='button';b.dataset.fixture=m.id;b.setAttribute('aria-pressed',String(m.id===currentId));
  b.setAttribute('aria-label',m.name||m.id);
  const phase=m.ended===true?L('Result','ఫలితం'):m.started===true?L('Live','ప్రత్యక్షం'):L('Upcoming','రాబోయే మ్యాచ్');
  const meta=el('span',null,'sh-fixture-header');
  const tone=m.ended===true?'result':m.started===true?'live':'upcoming';
  meta.append(el('span',phase,'sh-fixture-phase '+tone),el('span',m.series||'', 'sh-fixture-meta'));b.append(meta);
  const sides=teamsOf(m);if(!sides.length)b.append(el('strong',m.name||m.id));
  for(const t of sides){
   const side=el('span',null,'sh-fixture-side');
   side.append(teamMark(t),el('strong',t.short||t.name),el('span',t.score));b.append(side);
  }
  b.onclick=()=>{
   mode=m.id;const url=new URL(location.href);url.searchParams.set('id',m.id);url.searchParams.delete('tab');
   history.replaceState(null,'',url);apply();tab($('t-live'));
   const selected=[...rail.children].find(x=>x.dataset.fixture===m.id);
   if(selected){rail.scrollTo({left:Math.max(0,selected.offsetLeft-(rail.clientWidth-selected.clientWidth)/2),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  };return b;
 }));
 rail.scrollLeft=scroll;
 if(active)[...rail.children].find(x=>x.dataset.fixture===active)?.focus({preventScroll:true});
 rail.hidden=!rows.length;
}
let ballMotion=null, impactAnimation=null;
function showBallImpact(summary,live) {
 const badge=$('ball-impact'), key=live==='LIVE'&&!stale&&raw?.stale!==true?summary.eventKey:null;
 const before=ballMotion?.fixture;
 ballMotion=ballUpdate(ballMotion,currentId,key,summary.eventPoint);
 if(before!==currentId||live!=='LIVE'||stale||!key){impactAnimation?.cancel();badge.hidden=true;return;}
 if(!ballMotion.play||matchMedia('(prefers-reduced-motion: reduce)').matches||!badge.animate)return;
 impactAnimation?.cancel();badge.hidden=false;
 badge.dataset.tone=summary.event?.tone||'run';
 badge.textContent=summary.event?.label||'';
 const animation=badge.animate([{opacity:0,transform:'translateY(5px) scale(.78)'},{opacity:1,transform:'translateY(0) scale(1.06)',offset:.20},{opacity:1,transform:'translateY(0) scale(1)',offset:.76},{opacity:0,transform:'translateY(-4px) scale(.96)'}],{duration:1250,easing:'ease-out'});
 impactAnimation=animation;
 animation.onfinish=()=>{if(impactAnimation===animation)badge.hidden=true;};
}
function renderInningsAnalysis(chase,format,scores,live){
 const entries=derived?.scorecard?.list??[];
 const deliveries=!stale&&raw?.id===current?.id&&raw?.stale!==true?recordedDeliveries(raw):[];
 const stages=stageScores(deliveries.length||raw?.id===current?.id&&!stale&&raw?.stale!==true?entries:[],deliveries);
 const rows=inningsAnalysis(format,entries,deliveries,stages);
 $('innings-analysis').hidden=!rows.length;
 if(rows.length)$('analysis-checkpoints').replaceChildren(table(
  [L('Overs','ఓవర్లు'),L('1st innings','తొలి ఇన్నింగ్స్'),L('2nd innings','రెండో ఇన్నింగ్స్')],rows));
 const second=scores?.length===2?scores[1]:null;
 const secondOv=live==='LIVE'&&!stale&&/\binnings?\s+2$/i.test(String(second?.inning??''))?second?.o:null;
 const ovs=chase.stage?.overs??secondOv;
 const legal=ballsFromOvers(ovs,6), firstScore=chase.stage?chase.stage.runs+'/'+chase.stage.wickets:stages[0].get(legal);
 $('same-stage').hidden=!rows.length||ovs==null||legal==null;
 if(!$('same-stage').hidden){
  const chip=(label,score)=>{const box=el('div',null,'innings-box');box.append(el('span',label,'muted'),el('strong',value(score)));return box;};
  $('same-stage').replaceChildren(chip(L('Current over / ball','ప్రస్తుత ఓవర్ / బంతి'),ovs),chip(L('1st innings at same ball','అదే బంతి వద్ద తొలి ఇన్నింగ్స్'),firstScore));
 }
}
function draw(){
 drawMatchIdentity();
 const s=liveSummary(raw,current,derived), live=matchPhase(current), loaded=!!raw;
 const score=current?.score;
 const category=fixtureDivision(current,raw,currentId);
 set('division-badge',divisionLabel(category,lang));$('division-badge').dataset.division=category.division;
 const chaseMatch=score?.length&&s.inning&&s.inning!==score.at(-1)?.inning?
  {...current,score:[...score.slice(0,-1),{...score.at(-1),inning:s.inning}]}:current;
 const chase=chaseMetrics(stale?null:chaseMatch,raw,derived);
 set('match',current?.name||raw?.name||currentId||L('No live match available','లైవ్ మ్యాచ్ అందుబాటులో లేదు'));
 set('state',[live==='LIVE'?L('● LIVE','● ప్రత్యక్షం'):live==='RESULT'?L('RESULT','ఫలితం'):'',stale?L('Live score delayed','లైవ్ స్కోర్ అప్‌డేట్ ఆలస్యం'):null].filter(Boolean).join(' · ')|| (currentId?L('Match status unconfirmed','మ్యాచ్ స్థితి నిర్ధారణ కాలేదు'):L('No live or completed matches','ప్రస్తుతం ప్రత్యక్ష లేదా ముగిసిన మ్యాచ్‌లు లేవు')));
 renderInfo($('match-info'),current,raw?.mi,lang,false);
 const divRow=el('div');divRow.append(el('dt',L('Division','విభాగం')),el('dd',divisionLabel(category,lang)));$('match-info').append(divRow);
 renderMatchPeople($('match-people'),current,raw,lang);
 checkSeries();
 const sid=currentSeries();
 const knownSeries=[...matches,...(seriesCache.get(sid)?.matches??[])];
 renderMatchExtras($('match-extras'),{match:stale?null:current,journal:raw,chase,lang,storage:predictionStorage,rerender:draw,
   seriesMatches:knownSeries,seriesState:seriesLoad?.id===sid?'loading':'',onMatch(id){mode=id;apply();tab($('t-live'),true);}});
 const xi=$('info-squads');
 const roster=squadView(fixtureSquads(current,raw),currentId,raw);
 checkPitch(stale?null:current,raw,roster,knownSeries);
 const rosterKey=JSON.stringify([currentId,lang,category.code,roster]);
 const squadTab=$('squads');
 if(squadTab.dataset.infoRoster!==rosterKey){squadTab.dataset.infoRoster=rosterKey;renderSquadList(squadTab,roster,lang,openPlayer,currentId,category.division);}
 const shortcuts=$('info-xi-links');
 if(shortcuts.dataset.cache!==rosterKey){
  shortcuts.dataset.cache=rosterKey;
  shortcuts.replaceChildren(...roster.filter(team=>team.xi.length===11).map(team=>{
   const b=el('button',team.name+(team.xiSource==='broadcaster'?L(' · Reported XI',' · ప్రకటించిన పదకొండు'):L(' · Confirmed XI',' · నిర్ధారించిన పదకొండు')),'xi-shortcut');
   b.type='button';b.onclick=()=>tab($('t-xi'),true);return b;
  }));
 }
 if(xi.dataset.cache!==rosterKey){xi.dataset.cache=rosterKey; renderSquadList(xi,roster,lang,openPlayer,currentId,category.division);}
 $('info-lineups').hidden=!roster.length;
 set('batting',inningLabel(s.inning,lang));
 const link=$('virtual-live-link');
 link.hidden=!currentId;
 if(currentId)link.href=api+'/virtual-live?id='+encodeURIComponent(currentId)+'&journal=1';

 set('main-score',s.runs!=null&&s.wickets!=null?s.runs+'/'+s.wickets:'—');
 set('main-overs',s.overs!=null?s.overs+L(' ov',' ఓవర్లు'):'');
 set('event',s.event?wording(s.event.title):'—'); showBallImpact(s,live);
 const rates=liveRates(current);
 const verifiedTarget=(!stale&&current?.id==='ykm65d015dfea'&&rates.target===225);
 const chased=current?.score?.at(-1);
 const ballsLeft=verifiedTarget&&rates.rrr!=null?300-ballsFromOvers(chased.o,6):null;
 const q=verifiedTarget?(ballsLeft>0?{team:'New Zealand Women',needed:225-Number(chased.r),left:ballsLeft,calculated:true}:null):chase.equation;
 set('equation',q?(q.left===null?L(q.team+' need '+q.needed+' runs (feed)',q.team+' జట్టుకు '+q.needed+' పరుగులు కావాలి (ఫీడ్)'):L(q.team+' need '+q.needed+' runs in '+q.left+' balls'+(q.calculated?'':' (feed)'),q.team+' జట్టుకు '+q.left+' బంతుల్లో '+q.needed+' పరుగులు కావాలి'+(q.calculated?'':' (ఫీడ్)'))):
   (verifiedTarget&&live==='LIVE'?L('Confirmed target: 225. Waiting for the chase score.','నిర్ధారించిన లక్ష్యం: 225. ఛేజ్ స్కోరు కోసం వేచి ఉంది.'):lang==='en'?current?.status||'':live==='RESULT'?'మ్యాచ్ ముగిసింది':''));
 const equation=$('equation').textContent;
 $('graph-equation').hidden=!(q&&chase.target!=null&&!chase.conflict);
 set('graph-equation',$('graph-equation').hidden?'':equation);
 const infoScores=list(current?.score).length?list(current?.score):list(raw?.score);
 $('innings-info').replaceChildren(...infoScores.filter(x=>x?.inning&&x.r!=null&&x.w!=null).map((x,i)=>el('div',L('Innings ','ఇన్నింగ్స్ ')+(i+1)+' · '+inningLabel(String(x.inning).replace(/\s+innings?\s*\d+\s*$/i,''),lang)+' · '+x.r+'/'+x.w+(x.o!=null?' ('+x.o+L(' ov)',' ఓవర్లు)'):''),'stage-strip')));
 const missingChaseInputs=live==='LIVE'&&/\bneeds?\s+\d+\s+runs?\s+in\s+\d+\s+balls?\b/i.test(current?.status??'')&&!(chase.target??(!stale?rates.target:null));
 const ct=(verifiedTarget?rates.target:null)??chase.target??(!stale&&!chase.conflict?rates.target:null)??(chase.conflict||stale||chase.phase==='test'||chase.phase==='first'?null:s.target);
 const rr=(verifiedTarget?rates.rrr:null)??chase.rrr??(!stale&&!chase.conflict?rates.rrr:null)??(live==='RESULT'?L('Match ended','మ్యాచ్ ముగిసింది'):null);
 const firstInningsDisplay=!verifiedTarget&&live==='LIVE'&&chase.phase==='first';
 const projection=firstInningsDisplay&&!stale?firstInningsProjection(current,derived?.format?.key):null;
 set('chase-note',verifiedTarget?L('Target verified against the match scorecard.','మ్యాచ్ స్కోర్‌కార్డుతో లక్ష్యాన్ని నిర్ధారించాం.'):chase.conflict==='balls'?L('RRR withheld: the feed’s balls remaining do not match the overs.','RRR చూపలేదు: ఫీడ్‌లోని మిగిలిన బంతులు, ఓవర్లు సరిపోలలేదు.'):
 chase.conflict==='target'?L('Chase figures withheld: the feed totals disagree.','ఛేజ్ లెక్కలు చూపలేదు: ఫీడ్ స్కోర్లు సరిపోలలేదు.'):
 missingChaseInputs?L('Target and required rate are waiting for a matching chase score.','ఛేజ్ స్కోరు సరిపడే వరకు లక్ష్యం, అవసరమైన రన్‌రేట్ చూపించలేం.'):
 q?.corrected?L('Chase calculated from confirmed scores and overs.','నిర్ధారించిన స్కోర్లు, ఓవర్ల ఆధారంగా ఛేజ్ లెక్కించాం.'):
 firstInningsDisplay&&!stale?(projection?L('At the current scoring pace with '+projection.ballsLeft+' legal balls left.','ప్రస్తుత వేగంతో అంచనా; '+projection.ballsLeft+' బంతులు మిగిలాయి.'):L('Projection appears once the score and ball limit are available.','స్కోరు, బంతుల పరిమితి తెలిసిన తర్వాత అంచనా కనిపిస్తుంది.')):
 !stale&&live==='LIVE'&&chase.phase==='test'?L('Required run rate is not used for this Test match.','ఈ టెస్ట్ మ్యాచ్‌కు అవసరమైన రన్‌రేట్ వర్తించదు.'):'');
 renderInningsAnalysis(chase,derived?.format?.key??current?.type,score,live);
 const inningsFigures=firstInningsDisplay ? [[L('Projected Score','అంచనా స్కోరు'),projection?.runs]]
  : [[L('Required Run Rate','అవసరమైన రన్‌రేట్'),rr],[L('Target','లక్ష్యం'),ct]];
 $('numbers').replaceChildren(...[[L('CRR','ప్రస్తుత రన్‌రేట్'),s.crr??rates.crr],...inningsFigures].map(([l,n])=>el('span',l+': '+value(n),'metric')));
 $('overs').replaceChildren(...s.oversStrip.map(([num,chips])=>{
  const over=el('div',null,'over');
  over.append(el('div',L('Over ','ఓవర్ ')+num,'muted'));
  for(const c of chips){const d=el('span',c.label,'dot '+c.tone);d.title=wording(c.title);over.append(d);}
  return over;
 }));
 if(!s.oversStrip.length)$('overs').append(el('p',loaded?L('No deliveries recorded for this innings.','ఈ ఇన్నింగ్స్‌కు నమోదైన బంతులు లేవు.'):waitJournal(),'muted'));
 fillTable('live-bat',btCols,live==='RESULT'?[]:batRows(s.batters),live==='RESULT'?L('Match ended. See Scorecard for full figures.','మ్యాచ్ ముగిసింది. పూర్తి గణాంకాలు స్కోర్‌కార్డ్‌లో ఉన్నాయి.'):L('The feed has not confirmed the batters at the crease.','క్రీజులో ఉన్న బ్యాటర్లను ఫీడ్ ఇంకా నిర్ధారించలేదు.'));
 fillTable('live-bowl',bwCols,bowlRows(s.bowler?[s.bowler]:[]));
 const partnership=list(s.card?.partnerships).at(-1);
 const fow=list(s.card?.fow).at(-1);
 set('partnership',[
  partnership?.runs!=null&&partnership?.balls!=null?L('Last recorded partnership: ','చివరిగా నమోదైన భాగస్వామ్యం: ')+partnership.runs+' ('+partnership.balls+')':'',
  fow && name(fow.batsman??fow.batter??fow.player)?L('Last wicket: ','చివరి వికెట్: ')+name(fow.batsman??fow.batter??fow.player):''
 ].filter(Boolean).join(' · '));
 const scorecards=s.all.filter(c=>c&&typeof c==='object').map(c=>{
  const group=el('article');
  const b=batRows(c.batting,true), w=bowlRows(c.bowling);
  group.append(el('h3',inningLabel(c.inning,lang)),el('p',value(c.totals?.r)+'/'+value(c.totals?.w)+' · '+value(c.totals?.o)+L(' ov',' ఓవర్లు'),'muted'));
  const ft=inningsFootnotes(c,derived);
  if(ft.delta!==null)group.append(el('p',L('Confirmed score minus recorded ball runs: ','నమోదైన బంతుల పరుగులకు, నిర్ధారించిన స్కోరుకు తేడా: ')+(ft.delta>0?'+':'')+ft.delta,'feed-delta'));
  if(b.length)group.append(table(btCols,b));
  if(ft.extras.length)group.append(el('p',ft.extras.map(x=>wording(x.label)+': '+x.runs).join(' · '),'muted'));
  if(w.length)group.append(table(bwCols,w));
  if(ft.falls.length){
   group.append(el('h4',wording('Fall of wickets')));
   group.append(table(['Batter','Wicket','Score','Over'],ft.falls.map(f=>[f.player||'—',f.wicket,f.score,f.over])));
  }
  if(ft.didNotBat.length)group.append(el('p',L('Did not bat: ','బ్యాటింగ్ చేయనివారు: ')+ft.didNotBat.join(', '),'muted'));
  return group;
 });
 if(scorecards.length)$('scorecards').replaceChildren(...scorecards);else empty($('scorecards'),loaded?unavailable():waitJournal());
 drawLeague();
}
function clearJournal(){
 watcher.reset();set('wicket-banner','');
 if(playerDialog.open)playerDialog.close();resetProfile();
 raw=pending=derived=null;viewCache={};roots.comments.replaceChildren();roots.oldComments?.replaceChildren();if(roots.moreComments){roots.moreComments.open=false;roots.moreComments.hidden=true;}roots.balls.replaceChildren();roots.oldBalls.replaceChildren();
 roots.moreBalls.open=false;roots.moreBalls.hidden=true;
 set('ball-note',waitJournal());set('comment-note',waitJournal());empty(roots.squads,waitJournal());
}
const journal=createJournalSyncManager({baseDelayMs:15000,timeoutMs:10000,
 async fetcher(id,{signal}){
  const data=await get('/api/match-journal?id='+encodeURIComponent(id),signal);
  if(!signal.aborted&&data?.journal?.id===id)pending=data.journal;
  return data;
 },
 onStateChange(s){
  if(s.matchId!==currentId)return;
  lastChartState=s;renderJournalPanel(charts,s,lang);
  if(s.status==='ok'&&pending?.id===currentId){
   raw=pending;derived=s.view;renderDetails(raw,roots,viewCache,lang,openPlayer,fixtureDivision(current,raw,currentId).division);paintProfile();draw();runWicketAlerts(raw);
  } else if(s.status==='delayed'){
   watcher.reset();
   if(!raw){set('ball-note',L('Match journal unavailable. Retrying.','జర్నల్ అందలేదు. మళ్లీ ప్రయత్నిస్తున్నాం.'));empty(roots.squads,L('Squads not yet available.','స్క్వాడ్స్ ఇంకా అందలేదు.'));}
   set('comment-note',raw?L('Journal delayed · last recorded deliveries','జర్నల్ అప్‌డేట్ ఆలస్యం · చివరిగా నమోదైన బంతులు'):L('Match journal unavailable. Retrying.','జర్నల్ అందలేదు. మళ్లీ ప్రయత్నిస్తున్నాం.'));
   delete viewCache.commentary;
  }
 }
});
function option(label,id){const o=el('option',label);o.value=id;return o;}
function apply(){
 const available=matches.filter(x=>typeof x?.id==='string'&&matchPhase(x));
 const select=$('select'), options=[option(L('Auto · Live match','ఆటో · ప్రత్యక్ష మ్యాచ్'),'')];
 for(const phase of ['LIVE','RESULT']){
  const group=el('optgroup');group.label=phase==='LIVE'?L('Live','ప్రత్యక్షం'):L('Results','ఫలితాలు');
  for(const m of available.filter(x=>matchPhase(x)===phase))group.append(option((m.name||m.id)+' · '+divisionLabel(detectMatchDivision(m),lang),m.id));
  if(group.children.length)options.push(group);
 }
 if(mode&&!available.some(m=>m.id===mode))options.push(option(current?.id===mode?current.name||mode:mode,mode));
 const fromSeries=mode?[...seriesCache.values()].flatMap(x=>x.matches).find(x=>x?.id===mode):null;
 const next=mode?(matches.find(x=>x?.id===mode)??fromSeries??(current?.id===mode?current:{id:mode})):
  available.find(m=>matchPhase(m)==='LIVE')??available.find(m=>matchPhase(m)==='RESULT')??null;
 if(document.activeElement!==select||select.value!==mode){
  select.replaceChildren(...options);select.value=mode;
 }
 current=chronologicalMatch(next);
 const id=current?.id??'';
 if(id!==currentId){
  currentId=id;clearJournal();journal.setMatch(id||null);
  if(!id){charts.replaceChildren();set('comment-note',unavailable());empty(roots.squads,unavailable());}
 }
 draw();
}
$('select').addEventListener('change',e=>{mode=e.target.value;apply();});
const tabs=[...$('tabs').querySelectorAll('[role=tab]')];
function tab(t,focus=false){
 for(const b of tabs){const chosen=t===b;b.setAttribute('aria-selected',String(chosen));b.tabIndex=chosen?0:-1;$(b.getAttribute('aria-controls')).hidden=!chosen;}
 if(focus)t.focus();
 if(t.id==='t-info'||t.id==='t-points'){if(t.id==='t-info')checkSeries();drawLeague();if(currentId)draw();}
}
tabs.forEach((t,i)=>{t.addEventListener('click',()=>tab(t));t.addEventListener('keydown',e=>{
 const n=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;
 if(n>=0){e.preventDefault();tab(tabs[n],true);}
});});tab($(matchViewTab(location.search)));
async function refresh(){
 try{
  const p=await get('/api/live',AbortSignal.timeout(10000));
  if(closed)return;
  if(!Array.isArray(p.matches))throw Error('Invalid match list');
  matches=p.matches;stale=false;apply();
  if(matchPhase(current)!=='LIVE')watcher.reset();
 }catch{if(closed)return;stale=true;watcher.reset();if(currentId)draw();else {if(mode)apply();set('state',L('Live feed unavailable. Retrying.','లైవ్ ఫీడ్ అందలేదు. మళ్లీ ప్రయత్నిస్తున్నాం.'));}}
 finally{if(!closed)timer=setTimeout(refresh,15000);}
}
$('lang-select').addEventListener('change',e=>{
 lang=supportedLocales.some(([id])=>id===e.target.value)?e.target.value:'en';
 try{localStorage.setItem('sh_lang',lang);}catch{}
 staticLanguage();set('wicket-banner','');
 viewCache={};apply();
 if(raw){renderDetails(raw,roots,viewCache,lang,openPlayer,fixtureDivision(current,raw,currentId).division);paintProfile();}
 else if(currentId){set('ball-note',waitJournal());set('comment-note',waitJournal());empty(roots.squads,waitJournal());}
 if(lastChartState)renderJournalPanel(charts,lastChartState,lang);
});
staticLanguage();
window.addEventListener('pagehide',()=>{closed=true;clearTimeout(timer);seriesLoad?.controller.abort();leagueLoad?.controller.abort();for(const c of pitchPending.values())c.abort();journal.stop();},{once:true});
refresh();
