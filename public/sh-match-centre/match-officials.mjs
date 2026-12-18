import {fixtureMatchDetails} from './fixture-match-details.mjs';
import {pick} from './mobile-language.mjs';
const list=x=>Array.isArray(x)?x:[];
const tname=x=>typeof x==='string'?x:x?.name??x?.teamName;
const clean=v=>typeof v==='string'&&!/(?:https?:\/\/|www\.|<|>)/i.test(v)?v.trim().slice(0,120):'';
const norm=v=>clean(v).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const person=v=>clean(tname(v))||null;
const role=v=>norm(v?.role??v?.type??v?.position);
const uniqueNames=xs=>[...new Set(xs.map(person).filter(Boolean))];
const verifiedFixtures=[{
 matchId:'ykm286e879c9c',seriesId:'s31fcb5c493',date:'2026-12-17',
 officials:{onField:['Michael Graham-Smith','Troy Penman'],referee:'David Johnston'},
 staff:[{team:'Brisbane Heat',headCoach:'James Hopes'}]
}];
export function matchPersonInfo(m,j,registry=verifiedFixtures){
 const id=clean(m?.id), mi=id&&j?.id===id&&(!j?.mi?.id||j.mi.id===id)?j.mi??null:null;
 const date=clean(m?.date??mi?.date),seriesId=clean(m?.seriesId??mi?.seriesId);
 const teams=list(m?.teams).filter(x=>person(x)).map(t=>({name:person(t),short:clean(t?.short??t?.shortname)}));
 const dedup=teams.filter((t,i)=>teams.findIndex(x=>norm(x.name)===norm(t.name))===i);
 const fixed=fixtureMatchDetails(m);
 const saved=fixed??registry.find(r=>id&&seriesId&&date&&r.matchId===id&&r.seriesId===seriesId&&r.date===date);
 const findTeam=raw=>{
  const k=norm(person(raw));
  const x=dedup.filter(t=>k&&(norm(t.name)===k||norm(t.short)===k));
  return x.length===1?x[0].name:null;
 };
 const choice=v=>({bat:'bat',batting:'bat',bowl:'field',bowling:'field',field:'field',fielding:'field'})[norm(v)];
 const tossInfo=(team,decision)=>{
  const winner=findTeam(team), c=choice(decision);return winner&&c?{winner,choice:c}:null;
 };
 const explicit=tossInfo(mi?.tossWinner,mi?.tossChoice), aggregate=tossInfo(m?.tossWinner,m?.tossChoice);
 const phrase=/^(.+?)\s+(?:won the (?:toss|bat flip) and (?:will |elected to |opted to )|opts? to |elected to )(bat|bowl|field)[.!]?$/i;
 const fromStatus=phrase.exec(clean(m?.status));const reported=fromStatus?tossInfo(fromStatus[1],fromStatus[2]):null;
 const decisions=[explicit,aggregate,reported,fixed?.toss].filter(Boolean);
 const toss=decisions.length&&decisions.every(x=>x.winner===decisions[0].winner&&x.choice===decisions[0].choice)?decisions[0]:null;
 const o=mi?.officials??m?.officials??{}, officialsList=Array.isArray(o)?o:list(o.umpires??mi?.umpires??m?.umpires);
 const field=officialsList.filter(v=>typeof v==='string'||!role(v)||/on field|^umpire$|field umpire/.test(role(v)));
 const onField=uniqueNames([...list(o.onField),o.umpire1,o.umpire2,mi?.umpire1,mi?.umpire2,...field]);
 const findRole=re=>officialsList.find(v=>re.test(role(v)));
 const officials={
  onField:onField.length?onField.slice(0,2):uniqueNames(list(saved?.officials?.onField)).slice(0,2),
  tv:person(o.tvUmpire??o.thirdUmpire??mi?.tvUmpire??mi?.thirdUmpire??findRole(/\btv\b|third umpire|3rd umpire/))??person(saved?.officials?.tv),
  referee:person(o.referee??o.matchReferee??mi?.referee??findRole(/referee/))??person(saved?.officials?.referee)
 };
 const staff=dedup.map(t=>{
  const squads=mi?list(j?.squads).filter(s=>norm(s?.teamName)===norm(t.name)):[];
  const entries=list(squads.length===1?squads[0].supportStaff:null);
  const fields=entries.filter(p=>role(p)==='head coach'), managers=entries.filter(p=>role(p)==='team manager');
  const exact=list(saved?.staff).find(s=>norm(s?.team)===norm(t.name));
  return {team:t.name,headCoach:person(fields.length===1?fields[0]:null)??person(exact?.headCoach),
   manager:person(managers.length===1?managers[0]:null)??person(exact?.manager)};
 });
 return {toss,officials,staff,broadcast:fixed?.broadcast,conflict:decisions.length>1&&!toss};
}
export function renderMatchPeople(root,m,j,lang){
 const t=(a,b)=>pick(lang,a,b), model=matchPersonInfo(m,j);
 const next=JSON.stringify([m?.id,lang,model]);if(root.dataset.cache===next)return;
 root.dataset.cache=next;
 const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const card=(title,rows)=>{const s=node('section'),dl=node('dl');s.className='info-extra-card';s.append(node('h3',title));
  for(const [label,value] of rows){const row=node('div');row.append(node('dt',label),node('dd',value??t('Not confirmed','నిర్ధారణ కాలేదు')));dl.append(row);}
  s.append(dl);return s;
 };
 const {toss,officials:o,staff,broadcast}=model;
 const tossCard=card(t('Toss','టాస్'),[[t('Winner','టాస్ గెలిచిన జట్టు'),toss?.winner],
  [t('Decision','నిర్ణయం'),toss?.choice==='bat'?t('Bat first','మొదట బ్యాటింగ్'):toss?.choice==='field'?t('Field first','మొదట ఫీల్డింగ్'):null]]);
 if(model.conflict)tossCard.append(node('p',t('SH toss records disagree.','SH టాస్ రికార్డులు సరిపోలలేదు.')));
 root.replaceChildren(tossCard,card(t('Match officials','మ్యాచ్ అధికారులు'),[
  [t('On-field umpires','మైదాన అంపైర్లు'),o.onField.join(', ')||null],[t('TV umpire','టీవీ అంపైర్'),o.tv],[t('Match referee','మ్యాచ్ రిఫరీ'),o.referee]
 ]), ...(broadcast?[card(t('Broadcast guide','ప్రసార వివరాలు'),[
  [t('India · TV','భారత్ · టీవీ'),broadcast.indiaTV],[t('India · Streaming','భారత్ · ఆన్‌లైన్'),broadcast.indiaStreaming],
  [t('Australia · TV','ఆస్ట్రేలియా · టీవీ'),broadcast.australiaTV],[t('Australia · Streaming','ఆస్ట్రేలియా · ఆన్‌లైన్'),broadcast.australiaStreaming]
 ])]:[]), ...staff.map(s=>card(s.team,[[t('Head coach','హెడ్ కోచ్'),s.headCoach],[t('Team manager','జట్టు మేనేజర్'),s.manager]])));
}
