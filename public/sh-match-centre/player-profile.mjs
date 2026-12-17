import {avatarPath} from './player-avatar.mjs';
import {pick,inningLabel,playerRole,playerStyle} from './mobile-language.mjs';
import {playerMatchFacts} from './extra-tabs.mjs';
const text=v=>typeof v==='string'?v.trim().slice(0,150):'';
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
  const v=text(p[k]);if(v&&v!=='—'&&v!=='-')o[k]=v;
 }
 // Exact SH/club crosswalk; validated DOB prevents a mismatched upstream record.
 // Keep provider match and career figures untouched.
 if(o.id==='ykpeed0d6454a'&&key(o.name)==='usman khawaja'&&o.dateOfBirth==='1986-12-18'){
  o.country='Australia';o.role='Batter';o.battingStyle='Left-handed';o.bowlingStyle='Right-arm pace';
 }
 return o;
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
 if(tab==='info'){
  const initials=player.name.trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]??'').join('');
  const icon=make('span',initials,'profile-initials');icon.setAttribute('aria-hidden','true');
  const image=make('img','','profile-initials');image.src=avatarPath(player.id,matchId);image.alt='';
  image.addEventListener('error',()=>image.replaceWith(icon),{once:true});
  body.append(group('div',[image,make('p',t('SH studio illustration','SH స్టూడియో ఇలస్ట్రేషన్'))],'profile-summary'));
  const career={'active':t('Active','ప్రస్తుతం ఆడుతున్నారు'),'retired':t('Retired','రిటైర్ అయ్యారు')};
  body.append(stats([
   [t('Country','దేశం'),p.country],[t('Date of birth','పుట్టిన తేదీ'),p.dateOfBirth],
   [t('Place of birth','జన్మస్థలం'),p.placeOfBirth],[t('Height','ఎత్తు'),p.height],
   [t('Role','పాత్ర'),playerRole(p.role||player.role,lang)],
   [t('Batting style','బ్యాటింగ్ శైలి'),playerStyle(p.battingStyle||player.batting,lang)],
   [t('Bowling style','బౌలింగ్ శైలి'),playerStyle(p.bowlingStyle||player.bowling,lang)],
   [t('Career status','కెరీర్ స్థితి'),career[key(p.careerStatus)]]
  ]));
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
  const data=lists(p.stats).filter(r=>r.fn===tab);
  for(const x of data){
   const comp=x.competition==='International'?t('International','అంతర్జాతీయ'):x.competition==='Domestic'?t('Domestic','దేశవాళీ'):x.competition;
   const common=[[t('Matches','మ్యాచ్‌లు'),x.matches],[t('Innings','ఇన్నింగ్స్'),x.innings]];
   const rows=batting?[[t('Runs','పరుగులు'),x.runs],[t('Highest','అత్యధికం'),x.hs],[t('Average','సగటు'),x.avg],[t('Strike rate','స్ట్రైక్ రేట్'),x.sr],['100s',x.hundreds],['50s',x.fifties],['4s',x.fours],['6s',x.sixes]]:
    [[t('Wickets','వికెట్లు'),x.wickets],[t('Overs','ఓవర్లు'),x.overs],[t('Runs conceded','ఇచ్చిన పరుగులు'),x.runsConceded??x.runs],[t('Economy','ఎకానమీ'),x.econ??x.eco],
    [t('Average','సగటు'),x.avg],[t('Best figures','అత్యుత్తమ గణాంకాలు'),x.bbi??x.best]];
   body.append(group('section',[make('h4',[x.matchtype,comp].filter(Boolean).join(' · ')),stats([...common,...rows])],'profile-format'));
  }
  if(!data.length&&!loading&&!error)body.append(make('p',t('No career figures supplied for this section.','ఈ విభాగంలో కెరీర్ గణాంకాలు అందలేదు.'),'muted'));
 }
 if(tab!=='news'&&(loading||error))body.append(make('p',loading?t('Loading SH career profile…','SH కెరీర్ ప్రొఫైల్ లోడ్ అవుతోంది…'):t('Career profile not available from SH.','SH ఫీడ్‌లో కెరీర్ ప్రొఫైల్ అందుబాటులో లేదు.'),'muted'));
}
