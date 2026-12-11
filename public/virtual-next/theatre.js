import {createStage} from './stage.js';
import {createDirector} from './director.js';
import {createMatchAudio,commentaryLine} from './audio.js';
import {createMatchFeed,findMatch} from './feed.js';
import {reviewMatch,reviewEvents} from './sequence.js';

const $=id=>document.getElementById(id);
let generation=0,stage=null,feed=null,match=null,pendingMatch=null,review=false,playing=false,paused=false,sound=false;
let director=createDirector(),audio=createMatchAudio();
let jobs=[],painted=new Set();
const query=new URLSearchParams(location.search);
const FIXTURE=/^[A-Za-z0-9:_-]{2,90}$/;
const kits={
 'india':['#1a55ad','#203958','#dd7331','country-india'],
 'south africa':['#176347','#1a5844','#debb34','country-south-africa'],
 'australia':['#e9b92b','#135942','#db9a23','country-australia'],
 'new zealand':['#212a31','#203e67','#bcc4c6','country-new-zealand'],
 'england':['#255987','#243b52','#aa3145','country-england'],
 'pakistan':['#167454','#0e493a','#d5b869','country-pakistan'],
};
function colours(m){
 const format=String(m.format??'').toLowerCase();
 const norm=x=>String(x??'').trim().toLowerCase();
 const batting=m.batting===1||norm(m.teams[1]?.name)===norm(m.batting)?1:0;
 return {...m,format,batting,teams:m.teams.slice(0,2).map((t,i)=>{
  const q=kits[String(t.name??'').trim().toLowerCase().replace(/\s+(?:women|men)$/,'')];
  const isT20=format==='t20';
  const pick=q?.[isT20?1:0]??['#263b69','#6b263b'][i];
  return {...t,color:t.color??pick,pants:t.pants??pick,accent:t.accent??q?.[2],crest:t.crest??(q?'/emblems/'+q[3]+'.webp':undefined)};
 })};
}
function score(e={}){
 if(e.score!==''&&e.score!==undefined&&e.score!==null)$('score').textContent=String(e.score);
 if(e.over!==''&&e.over!==undefined&&e.over!==null)$('over').textContent=String(e.over)+' OV';
}
function meta(m){
 $('teamA').textContent=m.teams[0]?.name??'Side A';$('teamB').textContent=m.teams[1]?.name??'Side B';
 $('scorebug').hidden=false;
 score(m);
}
function status(msg){$('status').textContent=msg;}
function badge(t){$('badge').textContent=t;}
function venueLine(env){
 const row=$('venue-light'),phase=env?.phase;
 if(review||(!env?.weather&&(!phase||phase==='unknown'))){row.hidden=true;row.textContent='';return;}
 const names={day:'Daylight',dusk:'Dusk',night:'Night'};
 const label=names[phase];
 row.textContent=[label ? 'Venue light: '+label+(env?.source==='venue-clock-estimate'?' (estimated)':'') : '',env?.weather?'Reported weather: '+env.weather:''].filter(Boolean).join(' · ');
 row.hidden=!row.textContent;
}
function setSound(next){
 sound=next;
 $('sound').setAttribute('aria-pressed',String(sound));
 $('sound').textContent=sound?'Sound on':'Sound off';
}
function moment(e) {
 const line=audio.announce(e)||commentaryLine(e);
 $('line').textContent=line||'';
 score(e);
 window.dispatchEvent(new CustomEvent('sh-theatre-moment',{detail:{id:e.id,phase:e.phase,kind:e.kind,score:e.score}}));
}
async function drain(){
 if(!stage||playing||paused||document.hidden||!jobs.length)return;
 const gen=generation,e=jobs.shift(),current=stage;
 playing=true;
 if(e.phase==='delivery')$('inspect').disabled=true;
 try {
  if(pendingMatch){match=pendingMatch;pendingMatch=null;meta({...match,score:null,over:null});await current.setMatch(match);}
  if(gen!==generation)return;
  if(e.phase!=='delivery'){moment(e);badge(review?'REVIEW · NOT LIVE':(e.phase==='result'?'MATCH RESULT':'PLAY STATUS'));return;}
  badge(review?'TEST REVIEW · NOT LIVE':match.format==='test'?'TEST · VIRTUAL':'VIRTUAL · FEED');
  painted.add(e.id);
  const result=await current.play(e);
  if(!result.shown&&gen===generation)moment(e);
 } catch {if(gen===generation)status('A 3D sequence could not be played. Score and commentary remain available.');}
 finally{if(gen===generation){playing=false;$('inspect').disabled=!stage;queueMicrotask(drain);}}
}
function queue(raw) {
 const e=director.accept(raw);
 if(!e)return;
 if(e.phase==='delivery'&&painted.has(e.id)){
  score(e);$('line').textContent='Score correction. '+(commentaryLine(e)||'');return;
 }
 const existing=jobs.findIndex(j=>j.id===e.id);
 if(existing>=0)jobs[existing]=e;else jobs.push(e);
 if(!review&&jobs.length>8)jobs=jobs.filter((x,i)=>x.phase!=='delivery'||i>=jobs.length-6);
 drain();
}
function reset(isReview){
 generation++;playing=false;paused=false;review=isReview;pendingMatch=null;match=null;
 feed?.stop();feed=null;stage?.dispose();stage=null;
 director=createDirector();jobs=[];painted=new Set();audio.dispose();audio=createMatchAudio();setSound(false);
 $('sound').disabled=true;$('inspect').disabled=true;$('inspect').setAttribute('aria-pressed','false');$('pause').hidden=true;$('pause').textContent='Pause';$('line').textContent='';
 venueLine(null);$('scorebug').hidden=true;$('welcome').hidden=false;$('camera-label').textContent='Bowler’s end';
 return generation;
}
async function load(m,gen) {
 match=colours(m);meta(match);badge(review?'TEST REVIEW · NOT LIVE':'CONNECTING');
 status('Loading fitted 3D players and cricket actions…');
 const next=await createStage($('scene'),match,{
  onCamera:label=>{if(gen===generation){$('camera-label').textContent=label;$('inspect').setAttribute('aria-pressed',String(label==='Player close-up'));}},
  onMoment:e=>{if(gen===generation)moment(e);},
  onVenue:env=>{if(gen===generation)venueLine(env);},
  onLost:()=>{status('This device lost its 3D context. Reconnect to restart the view.');feed?.stop();},
 });
 if(gen!==generation){next.dispose();return false;}
 stage=next;$('welcome').hidden=true;$('sound').disabled=false;$('inspect').disabled=false;return true;
}
$('inspect').addEventListener('click',()=>{
 if(!stage)return;
 if(!stage.playerView($('inspect').getAttribute('aria-pressed')!=='true'))status('Player close-up is available between deliveries.');
});
$('sound').addEventListener('click',async()=>{
 if(sound){audio.stop();setSound(false);}
 else{const current=audio;try{await current.start();if(audio===current)setSound(true);}catch{status('Browser audio is unavailable. Commentary remains visible.');}}
});
$('pause').addEventListener('click',()=>{
 if(!feed)return;
 paused=!paused;$('pause').textContent=paused?'Resume':'Pause';
 if(paused){feed.stop();status('Live polling is paused.');badge('PAUSED');}
 else{feed.start();drain();}
});
async function connect(id) {
 if(!FIXTURE.test(id)){status('Enter a valid Scoring Heroes fixture ID.');return;}
 const gen=reset(false);
 status('Looking up the fixture…');badge('CONNECTING');
 try{
  const confirmed=await findMatch(id);
  if(gen!==generation)return;
  if(!confirmed){status('This fixture has no confirmed feed. No match is being simulated.');badge('NO DATA');return;}
  // Only an authoritative format may choose Test whites or a limited-overs kit.
  if(!confirmed.format){status('No confirmed match format. The 3D view is waiting for match info.');badge('NO FORMAT');return;}
  if(!await load(confirmed,gen))return;
  feed=createMatchFeed(id,{
   onMatch(next){if(gen===generation&&next?.format){pendingMatch=colours(next);if(!playing&&!jobs.length){match=pendingMatch;pendingMatch=null;meta({...match,score:null,over:null});stage.setMatch(match).catch(()=>{});}}},
   onEvent(e){if(gen===generation)queue(e);},
   onStatus(s){if(gen!==generation||paused)return;
    if(s?.message)status(s.message);
    if(s?.state==='ready'&&!playing)badge(match.format==='test'?'TEST · VIRTUAL':'VIRTUAL · FEED');
    else if(['no-data','offline','unsupported'].includes(s?.state))badge('FEED UNAVAILABLE');
   }
  });
  $('pause').hidden=false;feed.start();
 }catch(err){if(gen===generation){status('The 3D view could not start. '+(err instanceof Error?err.message:'Check the fixture and try again.'));badge('NOT LIVE');}}
}
$('fixture').addEventListener('submit',event=>{event.preventDefault();connect($('fixture-id').value.trim());});
$('review').addEventListener('click',async()=>{
 const gen=reset(true);
 try{
  if(!await load(reviewMatch,gen))return;
  status('Review only: three scripted deliveries. Not live match data.');
  for(const event of reviewEvents)queue({...event,revision:1});
 }catch(err){if(gen===generation){status('Could not start the 3D review. '+(err instanceof Error?err.message:''));badge('NOT LIVE');}}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)drain();});
window.addEventListener('pagehide',()=>{reset(false);});
const id=query.get('id');
if(id&&FIXTURE.test(id)){$('fixture-id').value=id;connect(id);}
