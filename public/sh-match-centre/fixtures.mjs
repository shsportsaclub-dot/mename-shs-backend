import {teamsOf,teamMark} from './match-identity.mjs';
import {bucketFixtures,istDay,uniqueFixtures,fixtureDays,scheduleGroups,fixtureRoute,teamDirectory,mobileSection,groupFixtureSeries,cricketHomeSections} from './fixtures-data.mjs';
import {detectMatchDivision,divisionLabel} from './sh-gender-division.mjs';
const api='https://scoring-heroes-api.onrender.com';
const $=id=>document.getElementById(id);
const labels={today:'Fixtures',live:'Live',result:'Recent',upcoming:'Upcoming',schedule:'Schedule',series:'Series',teams:'Teams',archives:'Series Archive',home:'Featured matches',news:'News',videos:'Videos',more:'Browse cricket'};
const when=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short',hour12:true});
let list=[],view=fixtureRoute(location.search),selected='',selectedTeam='',seriesState=null,healthy=false,loaded=false,loading=false,serial=0;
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
 const teams=teamsOf(m),teamRows=el('div',null,'sh-card-teams');
 for(const team of teams){
  const row=el('div',null,'sh-card-team');
  row.append(teamMark(team),el('span',team.name,'sh-card-team-name'));
  if(team.score)row.append(el('strong',team.score,'sh-card-team-score'));
  teamRows.append(row);
 }
 if(teams.length)card.append(teamRows);
 card.append(el('p',[m.matchNumber||m.matchNum,m.venue].filter(Boolean).join(' · '),'muted'));
 if(m.phase==='scheduled'&&m.time!==null)card.append(el('p',when.format(new Date(m.time))+' IST','sh-card-status'));
 else if(m.status)card.append(el('p',m.status,'sh-card-status'));
 else if(m.time!==null)card.append(el('p',when.format(new Date(m.time))+' IST','muted'));
 if(!teams.some(t=>t.score)){const score=displayScore(m);if(score)card.append(el('p',score));}
 return card;
}
function seriesCards(matches){
 if(!selected){
  const all=new Map();
  for(const m of matches){if(typeof m.seriesId!=='string'||!m.seriesId||!m.series)continue;
   if(!all.has(m.seriesId))all.set(m.seriesId,{name:m.series,rows:[]});all.get(m.seriesId).rows.push(m);}
  return [...all].map(([id,{name,rows}])=>{
   const c=el('article',null,'card'), b=el('button',name);b.type='button';b.onclick=()=>{if(view==='archives'){selected=id;seriesState={name,rows,pending:false,failed:false,feed:[]};draw();}else openSeries(id,name,rows);};c.append(b,el('p',rows.length+' listed matches','muted'));return c;
  });
 }
 const header=el('div',null,'card'), back=el('button','All series');back.type='button';back.onclick=()=>{selected='';seriesState=null;serial++;draw();};header.append(back,el('h3',seriesState.name));
 const ref=seriesState.rows.find(m=>m.phase!=='scheduled')??seriesState.rows[0];
 if(ref){const a=el('a','Cricket World · Points Table');a.href='./sh-apk-live-view.html?id='+encodeURIComponent(ref.id)+'&tab=points';header.append(a);}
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
function teamCards(matches){
 const teams=teamDirectory(matches);
 if(selectedTeam&&teams.has(selectedTeam)){
  const h=el('div',null,'card'),back=el('button','All teams');
  back.type='button';back.onclick=()=>{selectedTeam='';draw();};h.append(back,el('h3',selectedTeam));
  return [h,...teams.get(selectedTeam).map(matchCard)];
 }
 return [...teams].map(([name,rows])=>{
  const c=el('article',null,'card'),b=el('button',name);
  b.type='button';b.onclick=()=>{selectedTeam=name;draw();};
  c.append(b,el('p',rows.length+' listed matches','muted'));return c;
 });
}
function matchSeriesCards(matches){
 return groupFixtureSeries(matches).map(({name,rows})=>{
  const group=el('section',null,'group sh-series-group');
  group.append(el('h3',name),...rows.map(matchCard));
  return group;
 });
}
function quickLinks(links){
 const panel=el('div',null,'sh-quick-links');
 for(const [key,label] of links){const link=el('a',label);link.href='./fixtures.html?view='+key;panel.append(link);}
 return panel;
}
function homeCards(buckets){
 return cricketHomeSections(buckets).map(({key,rows})=>{
  const block=el('section',null,'sh-home-section');
  block.setAttribute('aria-label',labels[key]);
  const heading=el('div',null,'sh-home-section-title');
  const to=el('a','View all');to.href='./fixtures.html?view='+key;to.setAttribute('aria-label','View all '+labels[key].toLowerCase()+' matches');
  heading.append(el('h3',key==='live'?'Live now':key==='result'?'Recent results':'Upcoming'),to);
  const rail=el('div',null,'sh-home-rail');rail.tabIndex=0;rail.setAttribute('aria-label',labels[key]+' match cards');
  rail.append(...rows.map(matchCard));
  block.append(heading,rows.length?rail:el('p',loaded?'No matches reported here.':loading?'Loading matches…':'Match feed unavailable.','muted'));
  return block;
 });
}
function groupedCards(day){
 return scheduleGroups(list,day).filter(g=>g.rows.length).map(({phase,rows})=>{
  const group=el('section',null,'group');
  group.append(el('h3',({live:'Live',scheduled:'Upcoming / Scheduled',result:'Results'})[phase]+' · '+rows.length),...rows.map(matchCard));
  return group;
 });
}
function drawDays(day,visible){
 const root=$('days');root.hidden=!visible;
 if(!visible)return;
 const base=nowDay(), days=fixtureDays(base);
 root.replaceChildren(...(days.some(d=>d.id===day)?days:fixtureDays(day)).map(d=>{
  const b=el('button',null);b.type='button';b.setAttribute('aria-pressed',String(day===d.id));
  b.append(el('span',d.id===base?'Today · '+d.weekday:d.weekday),el('strong',d.caption));
  b.onclick=()=>{$('day').value=d.id;draw();};return b;
 }));
}
function draw(){
 const section=mobileSection(view), home=view==='home';
 document.body.classList.toggle('sh-home',home);
 $('screen-title').textContent=home?'Cricket Home':labels[view]+' · Cricket';
 document.title='Scoring Heroes · '+(home?'Cricket Home':labels[view]);
 $('home-shortcuts').hidden=!home;
 $('fixture-footer').hidden=home;
 const browseOnly=view==='more'||view==='news'||view==='videos';
 for(const link of document.querySelectorAll('[data-mobile]')){
  if(link.dataset.mobile===section)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
 }
 document.querySelector('.sh-nav').hidden=section!=='more'||view==='more';
 $('counts').hidden=browseOnly;
 $('feed-note').hidden=browseOnly;
 const navGroup=['today','live','result','upcoming'].includes(view)?'live':view;
 for(const link of document.querySelectorAll('[data-nav]')){
  if(link.dataset.nav===navGroup)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');
 }
 const day=$('day').value||nowDay(), buckets=bucketFixtures(list,day),today=bucketFixtures(list,nowDay()),grouped=view==='today'||view==='schedule';
 $('counts').replaceChildren(...(loaded?[['Live',today.live.length],['Today',today.today.length],['Upcoming',today.upcoming.length]].map(([k,n])=>el('span',k+': '+n)):[]));
 $('date-row').hidden=!grouped;drawDays(day,grouped);
 $('list-title').textContent=labels[view]+(grouped?' · '+new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'full'}).format(new Date(day+'T12:00:00Z')):'');
 $('feed-note').textContent=healthy?'Matches in the Scoring Heroes feed. Times shown in IST.':loaded?'Feed delayed. Showing the last received matches.':loading?'Loading Scoring Heroes feed…':'Feed unavailable. Retrying.';
 const sub=section==='matches'?['live','upcoming','result']:[];
 $('views').hidden=!sub.length;
 $('views').replaceChildren(...sub.map(key=>{
  const b=el('a',labels[key]);b.href='./fixtures.html?view='+key;
  if(view===key)b.setAttribute('aria-current','page');
  return b;
 }));
 const rows=home?homeCards(today)
 :view==='more'?[quickLinks([['schedule','Schedule'],['series','Browse Series'],['teams','Browse Teams'],['archives','Archives']])]
 :browseOnly?[el('p',labels[view]+' are not connected in this review.','muted')]
 :view==='series'?seriesCards(buckets.all):view==='archives'?seriesCards(buckets.result):view==='teams'?teamCards(buckets.all):grouped?groupedCards(day):matchSeriesCards(buckets[view]??[]);
 const railPositions=home?[...$('cards').querySelectorAll('.sh-home-rail')].map(x=>[x.getAttribute('aria-label'),x.scrollLeft]):[];
 if(home&&loaded&&document.activeElement?.closest('.sh-home-rail'))return;
 $('cards').replaceChildren(...(rows.length?rows:[el('p',loaded?'No matches reported for this view.':loading?'Loading…':'No verified match data is available.','muted')]));
 if(home){for(const rail of $('cards').querySelectorAll('.sh-home-rail'))rail.scrollLeft=railPositions.find(([k])=>k===rail.getAttribute('aria-label'))?.[1]??0;}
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
$('day').addEventListener('change',draw);
if(['more','news','videos'].includes(view))draw();else refresh();
