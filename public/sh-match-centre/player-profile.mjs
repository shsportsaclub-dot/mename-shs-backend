import {reviewPortrait} from './review-profile-assets.mjs';
import {pick,inningLabel,playerRole,playerStyle} from './mobile-language.mjs';
import {playerMatchFacts} from './extra-tabs.mjs';
const text=v=>typeof v==='string'&&!/(?:https?:|www\.|[<>])/i.test(v)?v.trim().slice(0,150):'';
const key=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const lists=v=>Array.isArray(v)?v:[];
const fields=['country','placeOfBirth','dateOfBirth','height','role','battingStyle','bowlingStyle','careerStatus'];
const statKeys=['matches','innings','runs','balls','hs','avg','sr','hundreds','fifties','fours','sixes','overs','wickets','econ','eco','best','bbi','runsConceded','ballsBowled'];
const scalar=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:typeof v==='string'&&/^\d{1,9}(?:\.\d{1,4})?\*?$/.test(v.trim())?v.trim():null;
export function playerProfile(payload,identity){
 const p=payload?.data??payload;
 if(!identity?.id||!key(identity.name)||p?.id!==identity.id||key(p.name)!==key(identity.name))return null;
 const stats=lists(p.stats).slice(0,80).filter(r=>['batting','bowling'].includes(r?.fn)&&text(r.matchtype)).map(r=>{
  const row={fn:r.fn,matchtype:text(r.matchtype)};
  if(text(r.competition))row.competition=text(r.competition);
  for(const k of statKeys){
   const n=scalar(r[k]);
   if(n!==null)row[k]=n;
   else if(['bbi','best'].includes(k)&&/^\d{1,3}[/-]\d{1,5}$/.test(text(r[k])))row[k]=text(r[k]);
  }
  return row;
 });
 const teams=[...new Set(lists(p.teams).map(x=>text(typeof x==='string'?x:x?.name)).filter(x=>x&&!/(?:https?:|www\.)/i.test(x)))].slice(0,30);
 const o={id:p.id,name:p.name,stats,teams};
 for(const k of fields){
  const v=text(p[k]).replace(/(?:\s*\[\d+\])+\s*$/, '').trim();if(v&&v!=='—'&&v!=='-')o[k]=v;
 }
 // Exact SH/club crosswalk; validated DOB prevents a mismatched upstream record.
 // Keep provider match and career figures untouched.
 if(o.id==='ykpeed0d6454a'&&key(o.name)==='usman khawaja'&&o.dateOfBirth==='1986-12-18'){
  o.country='Australia';o.role='Batter';o.battingStyle='Left-handed';o.bowlingStyle='Right-arm pace';
 }
 // Exact SH/Cricket Australia crosswalk; these are sporting facts, not residence or family data.
 if(o.id==='ykp909b88cf2a'&&key(o.name)==='shai hope'&&o.dateOfBirth==='1993-11-10'){
  o.role='Wicketkeeper · Batter';o.battingStyle='Right handed';o.clubSeason='Hobart Hurricanes · BBL16';
 }
 return o;
}

const normalizedFormat=s=>key(s).replace(/[\s-]+/g,'');
const primaryColumns=['Test','ODI','T20I','SH'];
export function profileStatMatrix(rows,kind){
 const data=lists(rows).filter(x=>x?.fn===kind&&text(x.matchtype));
 const column=(row)=>{
  const f=normalizedFormat(row.matchtype), c=key(row.competition);
  if(c==='sh'||c==='sh league'||c==='scoring heroes')return 'SH';
  if(c==='international')return f==='test'?'Test':f==='odi'?'ODI':f==='t20i'?'T20I':'';
  return '';
 };
 // A conflicting duplicate isn't a defensible career total. Never sum overlapping formats.
 const unique=(xs)=>{
  if(!xs.length)return null;
  const payload=o=>JSON.stringify(statKeys.map(k=>o[k]??null));
  return xs.every(x=>payload(x)===payload(xs[0]))?xs[0]:null;
 };
 const main=primaryColumns.map(label=>({label,stats:unique(data.filter(row=>column(row)===label))}));
 const otherGroups=new Map();
 for(const r of data.filter(x=>!column(x))){
  const comp=text(r.competition),format=text(r.matchtype);
  const label=[format,key(format)===key(comp)?'':comp].filter(Boolean).join(' · ');
  if(label)otherGroups.set(label,[...(otherGroups.get(label)??[]),r]);
 }
 const other=[...otherGroups].map(([label,xs])=>({label,stats:unique(xs)}));
 return {main,other};
}
function matrixTable(columns, metrics,make,t){
 const wrap=make('div','','profile-matrix-scroll');
 const table=make('table','','profile-matrix');
 const caption=make('caption',t('Career format comparison','ఫార్మాట్ల వారీ కెరీర్ పోలిక'),'sr');table.append(caption);
 const header=table.createTHead().insertRow();
 const stat=make('th',t('Statistic','గణాంకం'));stat.scope='col';header.append(stat);
 for(const c of columns){const cell=make('th',c.label);cell.scope='col';header.append(cell);}
 const tbody=table.createTBody();
 for(const [label,select] of metrics){
  const tr=tbody.insertRow(),th=make('th',label);th.scope='row';tr.append(th);
  for(const c of columns){const v=c.stats?select(c.stats):null;tr.append(make('td',v==null?'—':String(v)));}
 }
 wrap.append(table);return wrap;
}

const elements=(lang)=>{
 const t=(en,te)=>pick(lang,en,te);
 const make=(tag,label='',cls='')=>{const e=document.createElement(tag);e.textContent=label;if(cls)e.className=cls;return e;};
 const group=(tag,items,cls='')=>{const e=make(tag,'',cls);e.append(...items);return e;};
 const stats=items=>group('dl',items.filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>group('div',[make('dt',k),make('dd',String(v))])),'profile-stats');
 return {t,make,group,stats};
};
export function renderProfileSheet(dialog,{player,matchId,journal,lang,profile,loading,error,tab,selectTab}){
 const {t,make,group,stats}=elements(lang);
 dialog.querySelector('h2').textContent=player.name;
 dialog.querySelector('form button').textContent=t('Close','మూసివేయండి');
 const tabs=dialog.querySelector('[role=tablist]');tabs.setAttribute('aria-label',t('Player profile sections','ఆటగాడి ప్రొఫైల్ విభాగాలు'));
 const defs=[['info',t('Info','సమాచారం')],['batting',t('Batting','బ్యాటింగ్')],['bowling',t('Bowling','బౌలింగ్')],['career',t('Career','కెరీర్')],['news',t('News','వార్తలు')]];
 const buttons=defs.map(([id,label],i)=>{
  const b=make('button',label,'profile-tab');b.type='button';b.id='profile-tab-'+id;b.setAttribute('role','tab');
  b.setAttribute('aria-controls','profile-section');b.setAttribute('aria-selected',String(tab===id));b.tabIndex=tab===id?0:-1;
  b.onclick=()=>selectTab(id,true);
  b.onkeydown=e=>{
   const n=e.key==='ArrowRight'?(i+1)%defs.length:e.key==='ArrowLeft'?(i+defs.length-1)%defs.length:e.key==='Home'?0:e.key==='End'?defs.length-1:-1;
   if(n>=0){e.preventDefault();selectTab(defs[n][0],true);}
  };
  return b;
 });
 // Do not replace keyboard focus during ordinary score refreshes.
 if(tabs.dataset.state!==lang+':'+tab){tabs.replaceChildren(...buttons);tabs.dataset.state=lang+':'+tab;}
 const body=dialog.querySelector('#profile-section');body.setAttribute('aria-labelledby','profile-tab-'+tab);body.replaceChildren();
 const p=profile??{};
 const portrait=dialog.querySelector('#profile-picture');
 const asset=reviewPortrait(player,matchId), art=!!asset;
 const pictureKey=JSON.stringify([matchId,player.id,player.name,player.team,player.division,lang,p.country,art]);
 if(portrait.dataset.pictureKey!==pictureKey){
  portrait.dataset.pictureKey=pictureKey;
  const initials=player.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]??'').join('');
  const image=art?make('img','','profile-initials'):make('span',initials,'profile-initials');
  if(art){image.alt='';image.src=asset;}
  const state=make('p',art?t('Stylized from the player’s face reference','ఆటగాడి అసలు ముఖం ఆధారంగా రూపొందించిన చిత్రం'):
     t('Face-based avatar not available yet','ఆటగాడి ముఖంతో అవతార్ ఇంకా అందుబాటులో లేదు'),'muted');
  const heading=make('h3',art?t('SH Studio Avatar','SH స్టూడియో అవతార్'):t('Player portrait','ఆటగాడి చిత్రం'));
  image.addEventListener('error',()=>{
   if(portrait.dataset.pictureKey!==pictureKey)return;
   const initials=player.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]??'').join('');
   image.replaceWith(make('span',initials,'profile-initials'));
   heading.textContent=t('Player portrait','ఆటగాడి చిత్రం');
   state.textContent=t('Face-based avatar not available yet','ఆటగాడి ముఖంతో అవతార్ ఇంకా అందుబాటులో లేదు');
  },{once:true});
  portrait.replaceChildren(group('div',[image,group('div',[heading,state,...(p.country?[make('p',p.country,'profile-country')]:[])])],'profile-summary'));
 }
 if(tab==='info'){
  body.append(make('h3',t('Player biography','ఆటగాడి వివరాలు')));
  const career={'active':t('Active','ప్రస్తుతం ఆడుతున్నారు'),'retired':t('Retired','రిటైర్ అయ్యారు')};
  body.append(stats([
   [t('Country','దేశం'),p.country],[t('Date of birth','పుట్టిన తేదీ'),p.dateOfBirth],
   [t('Place of birth','జన్మస్థలం'),p.placeOfBirth],[t('Height · SH feed','ఎత్తు · SH ఫీడ్'),p.height],
   [t('Club this season','ఈ సీజన్ జట్టు'),p.clubSeason],
   [t('Role','పాత్ర'),playerRole(p.role||player.role,lang)],
   [t('Batting style','బ్యాటింగ్ శైలి'),playerStyle(p.battingStyle||player.batting,lang)],
   [t('Bowling style','బౌలింగ్ శైలి'),playerStyle(p.bowlingStyle||player.bowling,lang)],
   [t('Career status','కెరీర్ స్థితి'),career[key(p.careerStatus)]]
  ]));
  body.append(make('p',t('SH has not supplied verified education, coach, or other biography details for this profile.','ఈ ప్రొఫైల్‌కు చదువు, కోచ్ లేదా ఇతర జీవిత వివరాలు SH ఫీడ్‌లో నిర్ధారణ కాలేదు.'),'muted'));
 }else if(tab==='career'){
  const formats=[...new Set(lists(p.stats).map(x=>x.matchtype).filter(Boolean))];
  if(formats.length)body.append(make('h3',t('Formats recorded by SH','SH నమోదు చేసిన ఫార్మాట్లు')),make('p',formats.join(' · ')));
  if(lists(p.teams).length)body.append(make('h3',t('Teams played for','ఆడిన జట్లు')),make('p',p.teams.join(' · ')));
  body.append(make('p',t('Debut dates and last-played records are not supplied for this profile.','ఈ ప్రొఫైల్‌కు అరంగేట్రం, చివరి మ్యాచ్ వివరాలు అందలేదు.'),'muted'));
 }else if(tab==='news'){
  body.append(make('p',t('No SH news linked to this player yet.','ఈ ఆటగాడికి సంబంధించిన SH వార్తలు ఇంకా లేవు.'),'muted'));
 }else{
  const batting=tab==='batting';
  const match=playerMatchFacts(journal,matchId,player.id).filter(x=>x.kind===(batting?'bat':'bowl'));
  body.append(make('h3',t('This match','ఈ మ్యాచ్')));
  for(const x of match){
   body.append(make('h4',inningLabel(x.inning,lang)),stats(batting?[[t('Runs','పరుగులు'),x.r],[t('Balls','బంతులు'),x.b],['4s',x.fours],['6s',x.sixes]]:
    [[t('Overs','ఓవర్లు'),x.o],[t('Runs conceded','ఇచ్చిన పరుగులు'),x.r],[t('Wickets','వికెట్లు'),x.w],[t('Economy','ఎకానమీ'),x.eco]]));
  }
  if(!match.length)body.append(make('p',t('No figures recorded for this match.','ఈ మ్యాచ్‌కు గణాంకాలు నమోదు కాలేదు.'),'muted'));
  body.append(make('h3',t('Career figures from SH','SH ఫీడ్‌లో కెరీర్ గణాంకాలు')));
  const m=profileStatMatrix(p.stats,tab);
  const common=[[t('Matches','మ్యాచ్‌లు'),x=>x.matches],[t('Innings','ఇన్నింగ్స్'),x=>x.innings]];
  const metrics=batting?[
   ...common,[t('Runs','పరుగులు'),x=>x.runs],[t('Highest','అత్యధికం'),x=>x.hs],
   [t('Average','సగటు'),x=>x.avg],[t('Strike rate','స్ట్రైక్ రేట్'),x=>x.sr],
   ['100s',x=>x.hundreds],['50s',x=>x.fifties],['4s',x=>x.fours],['6s',x=>x.sixes]
  ]:[...common,
   [t('Wickets','వికెట్లు'),x=>x.wickets],[t('Best figures','అత్యుత్తమ గణాంకాలు'),x=>x.bbi??x.best],
   [t('Average','సగటు'),x=>x.avg],[t('Economy','ఎకానమీ'),x=>x.econ??x.eco],
   [t('Overs','ఓవర్లు'),x=>x.overs],[t('Runs conceded','ఇచ్చిన పరుగులు'),x=>x.runsConceded??x.runs]
  ];
  if(m.main.some(c=>c.stats)||m.other.length){
   body.append(matrixTable(m.main,metrics,make,t),make('p',t('— means not supplied. T20 internationals and league figures are kept separate.','— అంటే వివరాలు లేవు. అంతర్జాతీయ T20, లీగ్ గణాంకాలు వేర్వేరుగా ఉన్నాయి.'),'muted'));
   if(m.other.length){
    body.append(make('h3',t('League and other competition figures','లీగ్, ఇతర పోటీల గణాంకాలు')));
    for(let i=0;i<m.other.length;i+=4)body.append(matrixTable(m.other.slice(i,i+4),metrics,make,t));
   }
  }else if(!loading&&!error)body.append(make('p',t('No career figures supplied for this section.','ఈ విభాగంలో కెరీర్ గణాంకాలు అందలేదు.'),'muted'));
 }
 if(tab!=='news'&&(loading||error))body.append(make('p',loading?t('Loading SH career profile…','SH కెరీర్ ప్రొఫైల్ లోడ్ అవుతోంది…'):t('Career profile not available from SH.','SH ఫీడ్‌లో కెరీర్ ప్రొఫైల్ అందుబాటులో లేదు.'),'muted'));
}
