import {bucketFixtures,istDay,uniqueFixtures} from './fixtures-data.mjs';
import {detectMatchDivision,divisionLabel} from './sh-gender-division.mjs';
const api='https://scoring-heroes-api.onrender.com';
const $=id=>document.getElementById(id);
const labels={today:"Today's matches",live:'Live',schedule:'Schedule',upcoming:'Upcoming',result:'Results',series:'Series'};
const when=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short',hour12:true});
let list=[],view='today',selected='',seriesState=null,healthy=false,loaded=false,loading=false,serial=0;
const nowDay=()=>istDay(new Date());
$('day').value=nowDay();
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x;};
const phases={scheduled:'Scheduled',live:'Live',result:'Result'};
function displayScore(m){
 return Array.isArray(m.score)?m.score.filter(s=>s.r!=null&&s.w!=null).map(s=>[s.inning?.replace(/\s+innings?\s*\d+$/i,''),s.r+'/'+s.w,s.o!=null?'('+s.o+' ov)':''].filter(Boolean).join(' ')).join(' · '):'';
}
function matchCard(m){
 const card=el('article',null,'card'), meta=el('div',null,'meta'), a=el('a',m.name);
 a.href='./sh-apk-live-view.html?id='+encodeURIComponent(m.id);
 meta.append(el('span',phases[m.phase],'badge '+m.phase));
 const div=divisionLabel(detectMatchDivision(m),'en'); if(div)meta.append(el('span',div,'badge'));
 const h=el('h3');h.append(a);card.append(meta,h);
 card.append(el('p',[m.series,m.venue].filter(Boolean).join(' · '),'muted'));
 if(m.time!==null)card.append(el('p',when.format(new Date(m.time))+' IST','muted'));
 const score=displayScore(m);if(score)card.append(el('p',score));
 if(m.phase!=='scheduled'&&m.status)card.append(el('p',m.status));
 return card;
}
function seriesCards(matches){
 if(!selected){
  const all=new Map();
  for(const m of matches){if(typeof m.seriesId!=='string'||!m.seriesId||!m.series)continue;
   if(!all.has(m.seriesId))all.set(m.seriesId,{name:m.series,rows:[]});all.get(m.seriesId).rows.push(m);}
  return [...all].map(([id,{name,rows}])=>{
   const c=el('article',null,'card'), b=el('button',name);b.type='button';b.onclick=()=>openSeries(id,name,rows);c.append(b,el('p',rows.length+' listed matches','muted'));return c;
  });
 }
 const header=el('div',null,'card'), back=el('button','All series');back.type='button';back.onclick=()=>{selected='';seriesState=null;serial++;draw();};header.append(back,el('h3',seriesState.name));
 const ref=seriesState.rows.find(m=>m.phase!=='scheduled')??seriesState.rows[0];
 if(ref){const a=el('a','Match Centre · Points Table');a.href='./sh-apk-live-view.html?id='+encodeURIComponent(ref.id)+'&tab=points';header.append(a);}
 if(seriesState.pending)header.append(el('p','Loading fixtures for this series…','muted'));
 if(seriesState.failed)header.append(el('p','Full series list unavailable. Showing only fixtures from the match feed.','muted'));
 const local=seriesState.feed.length?seriesState.feed:seriesState.rows;
 return [header,...local.map(matchCard)];
}
async function openSeries(id,name,rows){
 const token=++serial;selected=id;seriesState={name,rows,pending:true,failed:false,feed:[]};draw();
 try{
  const r=await fetch(api+'/api/series-matches?id='+encodeURIComponent(id),{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();
  const j=await r.json();if(!Array.isArray(j.matches))throw Error();
  if(token===serial)seriesState.feed=uniqueFixtures(j.matches.filter(m=>!m?.seriesId||String(m.seriesId)===id)).sort((a,b)=>(a.time??Infinity)-(b.time??Infinity));
 }catch{if(token===serial)seriesState.failed=true;}
 finally{if(token===serial){seriesState.pending=false;draw();}}
}
function draw(){
 const buckets=bucketFixtures(list,$('day').value||nowDay()),today=bucketFixtures(list,nowDay());
 $('counts').replaceChildren(...(loaded?[['Live',today.live.length],['Today',today.today.length],['Upcoming',today.upcoming.length]].map(([k,n])=>el('span',k+': '+n)):[]));
 $('date-row').hidden=view!=='schedule';
 $('list-title').textContent=labels[view];
 $('feed-note').textContent=healthy?'Matches in the Scoring Heroes feed. Times shown in IST.':loaded?'Feed delayed. Showing the last received matches.':loading?'Loading Scoring Heroes feed…':'Feed unavailable. Retrying.';
 $('views').replaceChildren(...Object.entries(labels).map(([key,name])=>{
  const b=el('button',name);b.type='button';b.setAttribute('aria-pressed',String(view===key));
  b.onclick=()=>{view=key;draw();};return b;
 }));
 const rows=view==='series'?seriesCards(buckets.all):((view==='today'?today:buckets)[view]??[]).map(matchCard);
 $('cards').replaceChildren(...(rows.length?rows:[el('p',loaded?'No matches reported for this view.':loading?'Loading…':'No verified match data is available.','muted')]));
}
async function refresh(){
 loading=true;if(!loaded)draw();
 try{
  const r=await fetch(api+'/api/live',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();
  const j=await r.json();if(!Array.isArray(j.matches))throw Error();
  list=j.matches;loaded=true;healthy=true;
 }catch{healthy=false;}
 finally{loading=false;draw();setTimeout(refresh,30000);}
}
$('day').addEventListener('change',draw);refresh();
