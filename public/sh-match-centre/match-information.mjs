import {pick} from './mobile-language.mjs';
import {standingRows} from './extra-tabs.mjs';
const list=v=>Array.isArray(v)?v:[];
const name=v=>typeof v==='string'?v.trim():typeof v?.name==='string'?v.name.trim():'';
const safe=v=>typeof v==='string'&&!/(?:https?:\/\/|www\.|<|>)/i.test(v)?v.trim().slice(0,160):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const labels=(lang,en,te)=>pick(lang,en,te);
const normalized=v=>name(v).normalize('NFKC').toLowerCase();
const shId=v=>typeof v==='string'&&/^[a-z0-9_-]{1,80}$/i.test(v);
function fixtureTime(v){
 const text=safe(v?.dateTimeGMT);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(text))return null;
 const ms=Date.parse(/[zZ]$|[+-]\d{2}:\d{2}$/.test(text)?text:text+'Z');
 return Number.isFinite(ms)?ms:null;
}
function outcome(m,teams){
 const t=teams.map(x=>[normalized(x),safe(x?.short).toLowerCase()].filter(Boolean));
 const selected=(v)=>{const k=safe(name(v)).toLowerCase();const match=t.map(x=>!!k&&x.includes(k));return match.filter(Boolean).length===1?match.indexOf(true):-1;};
 const w=selected(m.matchWinner??m.winner);
 if(w>=0)return w;
 const status=safe(m.status);
 const prefix=/^(.+?)\s+(?:won by|won the super over)\b/i.exec(status)?.[1];
 const byStatus=selected(prefix);
 if(byStatus>=0)return byStatus;
 if(/^(?:match tied|tied|tie)\.?$/i.test(status))return 'T';
 if(/^(?:no result|match abandoned(?: without (?:a ball bowled|toss))?)\.?$/i.test(status))return 'NR';
 return null;
}
export function seriesInsights(match,fixtures){
 const blank={upcoming:[],recent:[],form:[],headToHead:null};
 if(!shId(match?.id)||!shId(match?.seriesId))return blank;
 const teamNames=list(match.teams).map(name).filter(Boolean);
 const before=fixtureTime(match);
 const validated=new Map();
 for(const m of list(fixtures)){
  if(!shId(m?.id)||m.id===match.id||m.seriesId!==match.seriesId)continue;
  const time=fixtureTime(m),title=safe(m.name);
  if(time==null||!title)continue;
  validated.set(m.id,{m,time,title});
 }
 const rows=[...validated.values()];
 const brief=({m,time,title})=>({id:m.id,time,title,status:safe(m.status),scores:list(m.score).filter(x=>
  safe(x?.inning)&&Number.isInteger(x.r)&&x.r>=0&&Number.isInteger(x.w)&&x.w>=0&&x.w<=10)
  .map(x=>({name:safe(x.inning).replace(/\s+innings?\s*\d+$/i,''),r:x.r,w:x.w,o:safe(x.o)}))});
 const recentRows=rows.filter(x=>x.m.ended===true).sort((a,b)=>b.time-a.time);
 const eligible=before==null?[]:recentRows.filter(x=>x.time<before).map(({m})=>{
  const teams=list(m.teams);
  return teams.length===2?{teams:teams.map(normalized),result:outcome(m,teams)}:null;
 }).filter(x=>x&&x.result!==null&&x.teams.every(Boolean)&&x.teams[0]!==x.teams[1]);
 const form=teamNames.map(team=>({team,results:eligible.filter(x=>x.teams.includes(normalized(team))).slice(0,5).map(x=>
  typeof x.result==='number'?(x.teams[x.result]===normalized(team)?'W':'L'):x.result)}));
 const both=eligible.filter(x=>teamNames.length===2&&teamNames.every(n=>x.teams.includes(normalized(n))));
 const h2h=both.length?{wins:teamNames.map(n=>both.filter(x=>typeof x.result==='number'&&x.teams[x.result]===normalized(n)).length),
   ties:both.filter(x=>x.result==='T').length,noResult:both.filter(x=>x.result==='NR').length,sample:both.length}:null;
 return {upcoming:rows.filter(x=>x.m.started===false&&x.m.ended===false).sort((a,b)=>a.time-b.time).slice(0,4).map(brief),
   recent:recentRows.slice(0,4).map(brief),form,headToHead:h2h};
}

export function pollQuestions(match,chase){
 const id=match?.id;
 if(typeof id!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(id)||match.ended!==false)return [];
 const teams=list(match.teams).map(name);
 if(teams.length!==2||!teams.every(n=>safe(n))||normalized(teams[0])===normalized(teams[1]))return [];
 const q=[{type:'winner',key:JSON.stringify([id,'winner',...teams.map(normalized).sort()]),choices:teams.map(n=>({id:normalized(n),name:n}))}];
 const eq=chase?.equation;
 if(match.started===true&&chase?.phase==='chase'&&!chase.conflict&&Number.isSafeInteger(chase.target)&&chase.target>0&&eq?.needed>0&&teams.some(n=>normalized(n)===normalized(eq.team))){
  q.push({type:'chase',key:JSON.stringify([id,'chase',normalized(eq.team),chase.target]),team:eq.team,target:chase.target,choices:[{id:'yes'},{id:'no'}]});
 }
 return q;
}
export function devicePick(storage,question,choice){
 const k='sh:local-prediction:'+question.key;
 if(choice!==undefined){
  if(!question.choices.some(c=>c.id===choice))return null;
  storage.setItem(k,choice);
 }
 const v=storage.getItem(k);
 return question.choices.some(c=>c.id===v)?v:null;
}
export function infoGroups(mi,lang){
 const t=(en,te)=>labels(lang,en,te);
 const v=mi?.venueStats??{}, w=mi?.weather??{}, g=mi?.venueGuide??{}, o=mi?.officials??{}, b=mi?.broadcast??{};
 const officialNames=value=>Array.isArray(value)?value.map(name).filter(Boolean).join(', '):name(value);
 const pct=value=>{const n=typeof value==='number'||typeof value==='string'&&/^\d+(\.\d+)?$/.test(value)?Number(value):NaN;return n>=0&&n<=100?n+'%':'';};
 const forms=Object.entries(mi?.teamForm??{}).filter(([k,x])=>safe(k)&&Array.isArray(x)).map(([k,x])=>[k,x.slice(0,5).map(y=>{
  return ({W:t('W','గెలుపు'),L:t('L','ఓటమి'),T:t('Tie','టై'),NR:t('No result','ఫలితం లేదు')})[String(y).toUpperCase()]??'';
 }).filter(Boolean).join(' · ')]);
 const groups=[
  [t('Weather','వాతావరణం'),[[t('Location','ప్రదేశం'),w.location],[t('Conditions','పరిస్థితులు'),w.condition],[t('Temperature','ఉష్ణోగ్రత'),w.temp??w.temperature],[t('Humidity','తేమ'),pct(w.humidity)],[t('Rain chance','వర్ష అవకాశం'),pct(w.rainChance)]]],
  [t('Venue guide','వేదిక వివరాలు'),[[t('Stadium','స్టేడియం'),g.stadium??mi?.stadium],[t('City','నగరం'),g.city??mi?.city],[t('Capacity','సామర్థ్యం'),g.capacity??mi?.capacity],[t('Bowling ends','బౌలింగ్ ఎండ్స్'),officialNames(g.ends??mi?.ends)]]],
  [t('Officials','మ్యాచ్ అధికారులు'),[[t('Umpires','అంపైర్లు'),officialNames(o.umpires??mi?.umpires)],[t('Third umpire','మూడో అంపైర్'),officialNames(o.thirdUmpire??mi?.thirdUmpire)],[t('Referee','రిఫరీ'),officialNames(o.referee??mi?.referee)]]],
  [t('Broadcast guide','ప్రసార సమాచారం'),[[t('TV availability','టీవీ ప్రసారం'),typeof b.tvAvailable==='boolean'?(b.tvAvailable?t('Available','అందుబాటులో ఉంది'):t('Not available','అందుబాటులో లేదు')):''],[t('Streaming availability','ఆన్‌లైన్ ప్రసారం'),typeof b.streamingAvailable==='boolean'?(b.streamingAvailable?t('Available','అందుబాటులో ఉంది'):t('Not available','అందుబాటులో లేదు')):'']]],
  [t('Venue statistics','వేదిక గణాంకాలు'),[[t('Matches in sample','నమూనా మ్యాచ్‌లు'),v.sampleSize],[t('Batting first wins','మొదట బ్యాటింగ్ గెలుపులు'),pct(v.winBatFirstPct)],[t('Bowling first wins','మొదట బౌలింగ్ గెలుపులు'),pct(v.winBowlFirstPct)],[t('Avg first innings','మొదటి ఇన్నింగ్స్ సగటు'),v.avg1st],[t('Avg second innings','రెండో ఇన్నింగ్స్ సగటు'),v.avg2nd],[t('Highest total','అత్యధిక స్కోరు'),v.highestTotal],[t('Lowest total','అత్యల్ప స్కోరు'),v.lowestTotal],[t('Highest successful chase','అత్యధిక విజయవంతమైన ఛేజ్'),v.highestChased],[t('Lowest defended total','కాపాడిన అత్యల్ప స్కోరు'),v.lowestDefended],[t('Pace wickets share','పేస్ వికెట్ల శాతం'),pct(v.pacePct)],[t('Spin wickets share','స్పిన్ వికెట్ల శాతం'),pct(v.spinPct)]]],
  [t('Team form · last five','జట్టు ఫామ్ · గత ఐదు'),forms],
  [t('Head to head','ముఖాముఖి'),list(mi?.headToHead?.teams).map(x=>[name(x?.team??x),x?.wins])]
 ];
 return groups.map(([heading,rows])=>[heading,rows.map(([k,x])=>[safe(k),safe(x)]).filter(([k,x])=>k&&x)]).filter(([,rows])=>rows.length);
}

export function renderMatchExtras(root,{match,journal,chase,lang,storage,rerender,seriesMatches=[],seriesState='',onMatch}){
 const t=(en,te)=>labels(lang,en,te);
 const listOf=(tag,txt='',cls='')=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;};
 const mi=journal?.id===match?.id?journal?.mi:null;
 const groups=infoGroups(mi,lang), qs=pollQuestions(match,chase);
 const seriesId=match?.seriesId??mi?.seriesId;
 const selection={...match,seriesId};
 const table=standingRows(mi?.pointsTable);
 const history=seriesInsights(selection,seriesMatches);
 const cacheKey=JSON.stringify([lang,match?.id,groups,qs,qs.map(q=>devicePick(storage,q)),table,history,seriesState]);
 if(root.dataset.cache===cacheKey)return;
 root.dataset.cache=cacheKey;root.replaceChildren();
 for(const [title,pairs] of groups){
  const section=listOf('section','','info-extra-card'), dl=listOf('dl');
  for(const [k,v] of pairs){const row=listOf('div');row.append(listOf('dt',k),listOf('dd',v));dl.append(row);}
  section.append(listOf('h3',title),dl);root.append(section);
 }
 if(!groups.length)root.append(listOf('p',t('Weather, venue trends and team form are not yet available from SH.','వాతావరణం, వేదిక గణాంకాలు, జట్టు ఫామ్ వివరాలు ఇంకా అందలేదు.'),'muted'));
 if(match?.id){
  const card=(title)=>{const sec=listOf('section','','info-extra-card');sec.append(listOf('h3',title));root.append(sec);return sec;};
  const note=(into,en,te)=>into.append(listOf('p',t(en,te),'muted'));
  const tiles=card(t('Series timeline','సిరీస్ షెడ్యూల్, ఫలితాలు'));
  const when=new Intl.DateTimeFormat(lang==='te'?'te-IN':'en-IN',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const addFixtures=(label,rows,upcoming)=>{
   const section=listOf('div','','series-fixtures');section.append(listOf('h4',label));
   if(!rows.length)note(section,seriesState==='loading'?'Loading series fixtures…':'No confirmed entries from SH.',seriesState==='loading'?'సిరీస్ మ్యాచ్‌లు లోడ్ అవుతున్నాయి…':'SH ఫీడ్‌లో నిర్ధారించిన వివరాలు లేవు.');
   for(const f of rows){
    const b=listOf('button','','series-fixture');b.type='button';b.append(listOf('strong',f.title));
    b.append(listOf('span',upcoming?when.format(f.time):f.status,'muted'));
    if(f.scores.length)b.append(listOf('span',f.scores.map(x=>x.name+' '+x.r+'/'+x.w+(x.o?' ('+x.o+')':'')).join(' · '),'fixture-figures'));
    b.onclick=()=>onMatch?.(f.id);section.append(b);
   }
   tiles.append(section);
  };
  addFixtures(t('Upcoming fixtures','రాబోయే మ్యాచ్‌లు'),history.upcoming,true);
  addFixtures(t('Recent results','ఇటీవలి ఫలితాలు'),history.recent,false);

  const form=history.form.filter(x=>x.results.length);
  if(form.length){
   const sec=card(t('Team form · prior matches in this series','జట్ల ఫామ్ · ఈ సిరీస్‌లో ముందరి మ్యాచ్‌లు'));
   const defs={W:t('Win','గెలుపు'),L:t('Loss','ఓటమి'),T:t('Tie','టై'),NR:t('No result','ఫలితం లేదు')};
   for(const item of form){
    const line=listOf('div','','form-line');line.append(listOf('strong',item.team));
    for(const outcome of item.results){const b=listOf('span',lang==='te'?defs[outcome]:outcome,'form-'+outcome);b.title=defs[outcome];b.setAttribute('aria-label',defs[outcome]);line.append(b);}
    sec.append(line);
   }
  }
  if(history.headToHead){
   const sec=card(t('Head to head · recorded prior series meetings','ముఖాముఖి · ఈ సిరీస్‌లో ముందరి మ్యాచ్‌లు'));
   const h=history.headToHead, [left,right]=history.form.map(x=>x.team);
   sec.append(listOf('p',left+' '+h.wins[0]+' – '+h.wins[1]+' '+right,'head-to-head'));
   const counts=[t('Matches in sample: ','నమోదైన మ్యాచ్‌లు: ')+h.sample];
   if(h.ties)counts.push(t('Ties: ','టైలు: ')+h.ties);
   if(h.noResult)counts.push(t('No result: ','ఫలితం లేనివి: ')+h.noResult);
   sec.append(listOf('p',counts.join(' · '),'muted'));
  }

  if(table.length){
   const sec=card(t('Series points table','సిరీస్ పాయింట్ల పట్టిక'));
   const wrap=listOf('div','','scroll'), grid=listOf('table'), head=grid.createTHead().insertRow();
   const indices=[0,1,2,3,4,6,8,7];
   const columns=['#',t('Team','జట్టు'),t('Played','ఆడినవి'),t('Won','గెలిచినవి'),t('Lost','ఓడినవి'),t('NR','ఫలితం లేదు'),t('NRR','నికర రన్‌రేట్'),t('Pts','పాయింట్లు')];
   for(const title of columns){const th=listOf('th',title);th.scope='col';head.append(th);}
   const body=grid.createTBody();
   for(const values of table){const tr=body.insertRow();for(const n of indices)tr.append(listOf('td',safe(values[n])||'—'));}
   wrap.append(grid);sec.append(wrap);
   note(sec,'Standings are shown as supplied by SH; not all teams may be listed.','SH ఫీడ్ అందించిన పట్టిక ఇది. అన్ని జట్లు ఉండకపోవచ్చు.');
  }
 }
 if(!qs.length)return;
 const section=listOf('section','','info-extra-card prediction');
 section.append(listOf('h3',t('Fan prediction','అభిమానుల అంచనా')),listOf('p',t('Your pick is saved on this device only. No shared vote totals.','మీ ఎంపిక ఈ పరికరంలో మాత్రమే ఉంటుంది. మొత్తం ఓట్ల లెక్క లేదు.'),'muted'));
 for(const q of qs){
  const selected=devicePick(storage,q);
  const field=listOf('fieldset'), legend=q.type==='winner'?t('Who will win?','ఎవరు గెలుస్తారు?'):t('Can '+q.team+' chase '+q.target+'? ',q.team+' '+q.target+' పరుగుల లక్ష్యాన్ని ఛేదిస్తుందా?');
  field.append(listOf('legend',legend));
  for(const c of q.choices){
   const b=listOf('button',c.name??(c.id==='yes'?t('Yes','అవును'):t('No','కాదు')),'prediction-pick');b.type='button';b.dataset.choice=c.id;b.setAttribute('aria-pressed',String(selected===c.id));
   b.onclick=()=>{devicePick(storage,q,c.id);rerender();[...root.querySelectorAll('.prediction-pick')].find(b=>b.dataset.choice===c.id)?.focus();};
   field.append(b);
  }
  section.append(field);
 }
 root.append(section);
}
