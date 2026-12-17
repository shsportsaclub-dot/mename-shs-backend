import {pick} from './mobile-language.mjs';
const list=v=>Array.isArray(v)?v:[];
const name=v=>typeof v==='string'?v.trim():typeof v?.name==='string'?v.name.trim():'';
const safe=v=>typeof v==='string'&&!/(?:https?:\/\/|www\.|<|>)/i.test(v)?v.trim().slice(0,160):typeof v==='number'&&Number.isFinite(v)?String(v):'';
const labels=(lang,en,te)=>pick(lang,en,te);
const normalized=v=>name(v).normalize('NFKC').toLowerCase();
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

export function renderMatchExtras(root,{match,journal,chase,lang,storage,rerender}){
 const t=(en,te)=>labels(lang,en,te);
 const listOf=(tag,txt='',cls='')=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;};
 const mi=journal?.id===match?.id?journal?.mi:null;
 const groups=infoGroups(mi,lang), qs=pollQuestions(match,chase);
 const cacheKey=JSON.stringify([lang,match?.id,groups,qs,qs.map(q=>devicePick(storage,q))]);
 if(root.dataset.cache===cacheKey)return;
 root.dataset.cache=cacheKey;root.replaceChildren();
 for(const [title,pairs] of groups){
  const section=listOf('section','','info-extra-card'), dl=listOf('dl');
  for(const [k,v] of pairs){const row=listOf('div');row.append(listOf('dt',k),listOf('dd',v));dl.append(row);}
  section.append(listOf('h3',title),dl);root.append(section);
 }
 if(!groups.length)root.append(listOf('p',t('Weather, venue trends and team form are not yet available from SH.','వాతావరణం, వేదిక గణాంకాలు, జట్టు ఫామ్ వివరాలు ఇంకా అందలేదు.'),'muted'));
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
