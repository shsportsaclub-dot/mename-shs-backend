import {translateDelivery,translateDeliveryContext} from './preview-locales.mjs';
import {ballWords,completeOvers,deliveryContext} from './ball-commentary.mjs';
import {resolveFormatProfile} from './charts.mjs';
import {pick,inningLabel,callTelugu,playerRole,playerStyle,evidenceLabel} from './mobile-language.mjs';
import {deliveryEvidence} from './sh-commentary-avatar.mjs';
import {reviewPortrait} from './review-profile-assets.mjs';
const asList = v => Array.isArray(v) ? v : [];
const clean = v => typeof v === 'string' ? v.trim() : '';
const person = v => clean(v) || clean(v?.name);
const pos = v => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v.trim())) ? Number(v) : NaN;

export function recordedDeliveries(j) {
  if (j?.derived === true) return [];
  const unique = new Map();
  for (const b of asList(j?.balls)) {
    if (!b || !String(b.id ?? '').trim() || b.inning == null ||
        !Number.isSafeInteger(pos(b.over)) || +b.over < 0 ||
        !Number.isSafeInteger(pos(b.ball)) || +b.ball < 1 ||
        /derived|score[ _-]?(update|observation)/i.test(String(b.sourceType ?? b.type ?? '')) || /new innings observed|since the previous update/i.test(String(b.event ?? '')+' '+String(b.commentary ?? ''))) continue;
    const key = JSON.stringify([b.stage ?? b.phase ?? '', b.superOverRound ?? '', b.inning, b.id]);
    unique.set(key,b);
  }
  return [...unique.values()].reverse();
}

export function deliveryLine(b) {
  const labels = [];
  if (b.wide === true) labels.push('Wide');
  if (b.noball === true || b.noBall === true) labels.push('No ball');
  if (b.wicket === true) labels.push('Wicket');
  if (b.four === true) labels.push('FOUR');
  if (b.six === true) labels.push('SIX');
  const runs = pos(b.runs);
  if (Number.isSafeInteger(runs) && runs >= 0) labels.push(runs === 0 ? 'No run' : runs + (runs === 1 ? ' run' : ' runs'));
  const pair = [clean(b.bowler),clean(b.batsman)].filter(Boolean).join(' to ');
  return [pair, labels.join(' · ')].filter(Boolean).join(' · ') || 'Delivery recorded';
}

export function scoreUpdates(j) {
  return asList(j?.commentary).filter(c => c?.source === 'SH score-update commentary' && clean(c.text)).slice().sort((a,b)=>(+b.at||0)-(+a.at||0));
}

export function deliveryCommentary(j,lang=null) {
  const deliveries=recordedDeliveries(j);
  const type=clean(j?.mi?.matchType??j?.type);
  const bpo=/(?:test|first.class|odi|one.day|list.a|t20|t10|hundred|90.ball|super.6)/i.test(type)
   ?resolveFormatProfile(type).ballsPerOver:null;
  const ordered=[...deliveries].reverse();
 const summary=completeOvers(ordered,bpo), context=deliveryContext(ordered);
  return deliveries.map(b=>{
    const kind=clean(b.stage??b.phase).toLowerCase();
    const superOver=/super[\s_-]*over/i.test(kind+' '+String(b.inning))||Number(b.superOverRound??b.soRound)>0;
    const n=/^(?:innings?\s*)?(\d+)$/i.exec(String(b.inning).trim())||/\binnings?\s*(\d+)$/i.exec(String(b.inning).trim());
    const inning=superOver?'Super Over '+(Number(b.superOverRound??b.soRound)||1)+(n?' · Innings '+n[1]:''):n?'Innings '+n[1]:'Innings not specified';
    const words=ballWords(b);
    const evidence=deliveryEvidence(b,{fielderAlreadyUsed:words.credit});
    const score=/^\s*\d{1,5}\s*[-/]\s*\d{1,2}\s*$/.test(clean(b.score))?clean(b.score):'';
    const extra=context.get(b);
     const end=summary.get(b), contextEn=extra?' '+extra.en:'', contextTe=extra?' '+extra.te:'';
     const spell=score&&!end?' Score after the ball: '+score+'.':'', spellTe=score&&!end?' ఈ బంతి తర్వాత స్కోరు: '+score+'.':'';
     const local=lang&&lang!=='en'&&lang!=='te'?[translateDelivery(lang,b,words),translateDeliveryContext(lang,extra,score&&!end?score:'')].filter(Boolean).join(' · '):'';
     const lines=[
       translateDelivery(lang, b, words),
       score&&!end?translateDeliveryContext(lang,null,score):'',
       extra?.dotStreak?translateDeliveryContext(lang,{dotStreak:extra.dotStreak}):'',
       extra?.chase?translateDeliveryContext(lang,{chase:extra.chase}):''
     ].filter(Boolean);
     return {id:b.id,ball:Number(b.over)+'.'+Number(b.ball),inning,text:words.en+contextEn+spell,te:words.te+contextTe+spellTe,local,score,lines,
      badge:words.badge,tone:words.tone,evidence,summary:superOver?null:summary.get(b)??null};
  });
}

function overSummaryParts(a,lang){
  const tr=(en,te)=>pick(lang,en,te);
  const count=(n,one,other,teOne,teOther)=>n+' '+tr(n===1?one:other,n===1?teOne:teOther).toLowerCase();
  return [tr('End of over','ఓవర్ ముగింపు')+' '+a.over,count(a.runs,'Run','Runs','పరుగు','పరుగులు'),
    count(a.wickets,'Wicket','Wickets','వికెట్','వికెట్లు'),a.score?tr('Score','స్కోరు')+' '+a.score:'']
    .filter(Boolean);
}

export function formatOverSummary(a,lang){return overSummaryParts(a,lang).join(' · ');}

// Exact fixture crosswalk: ILT20 Season 5 Eliminator (official match 55505, 17 December 2026).
// Source: https://www.ilt20.ae/match-center/season5/55505/mi-emirates-vs-dubai-capitals
// The official scorecard supplies 11 starters; do not infer starters from scorecard activity.
const miEliminator=[
 ['ykpb4a6eec11a','KS Bharat','Wicketkeeper · Batter'],['ykp9ff1f7398f','Muhammad Waseem'],
 ['ykp9b4c1cd4a1','Nicholas Pooran'],['ykp60ee38ee2d','Zain Ul Abidin'],['ykp1dabf98a5a','Kieron Pollard','Captain · All-rounder'],
 ['ykp52eeed833a','Sherfane Rutherford'],['ykp418a333bf8','Rashid Khan'],['ykp7511288070','Romario Shepherd'],
 ['ykp6555c28103','Chris Jordan'],['ykpd2239a0436','Allah Mohammad Ghazanfar'],['ykp19d7df3594','Fazalhaq Farooqi']
];
const dcEliminator=[
 ['ykp2b4fd4b41f','Philip Salt'],['ykp106b1c8659','Faf du Plessis','Captain · Batter'],
 ['ykpe56c5185a6','Rehan Ahmed'],['ykp2fd780b6bd','Tom Moores','Wicketkeeper · Batter'],
 ['ykp1b839ac2f6','Hassan Khan'],['ykpcbbda0becd','Rovman Powell'],['ykp45056a2a6f','Karim Janat'],
 ['ykpc80ea4631b','Noor Ahmad'],['ykp559d0f8446','Muhammad Arfan'],['ykp5ca426894a','Zuhaib Zubair'],
 ['ykpab020b420c','Mustafizur Rahman']
];
const exactTeams=new Map([['MI Emirates',miEliminator],['Dubai Capitals',dcEliminator]]);
function verifiedFixtureXI(players,id,team){
 if(id!=='ykm1c1728abac'||!exactTeams.has(team))return [];
 const xi=exactTeams.get(team).map(([id,name,role])=>{
  const byId=players.filter(p=>p.id===id);
  return byId.length===1&&byId[0].name===name?{...byId[0],role:role??byId[0].role,playing:true}:null;
 });
 return xi.every(Boolean)?xi:[];
}
export function squadView(squads,matchId,journal) {
 const appeared=new Set();
 if(journal?.id===matchId&&matchId==='ykm1c1728abac'){
  for(const i of asList(journal?.sc?.scorecard)){
   for(const b of asList(i?.batting))if(b?.batsman?.id&&[b.b,b.r].some(v=>pos(v)>0))appeared.add(b.batsman.id);
   for(const b of asList(i?.bowling))if(b?.bowler?.id&&[b.o,b.w,b.r].some(v=>pos(v)>0))appeared.add(b.bowler.id);
  }
 }

  return asList(squads).filter(s => clean(s?.teamName) || Array.isArray(s?.players)).map(s => {
    const players = asList(s.players).filter(p => clean(p?.name)).map(p => ({
      id: clean(p.id), name: clean(p.name), role: clean(p.role), batting: clean(p.battingStyle),
      bowling: clean(p.bowlingStyle), playing: p.playing === true
    }));
    const picked = players.filter(p => p.playing);
    const feed = s.playingXiKnown === true && picked.length === 11 && picked.every(p => p.id) && new Set(picked.map(p => p.id)).size === 11 ? picked : [];
    const exact=verifiedFixtureXI(players,matchId,clean(s.teamName));
    const reported=asList(s.reportedXI).map(n=>players.find(p=>p.name===n));
    const broadcaster=reported.length===11&&new Set(reported).size===11&&reported.every(Boolean)?reported:[];
    const xi=exact.length?exact:feed.length?feed:broadcaster;
    const xiSource=exact.length?'official-scorecard':feed.length?'sh':broadcaster.length?'broadcaster':null;
    const benchIds=new Set(asList(s.bench).map(x=>clean(x?.id??x)).filter(Boolean));
    const activeIds=new Set(xi.map(x=>x.id));
    const additional=exact.length?players.filter(x=>x.playing&&!activeIds.has(x.id)&&appeared.has(x.id)):[];
    const extraIds=new Set(additional.map(p=>p.id));
    const bench=xi.length?players.filter(x=>benchIds.has(x.id)&&!activeIds.has(x.id)&&!extraIds.has(x.id)):[];
    const staff=asList(s.supportStaff).filter(p=>clean(p?.name)).map(p=>({name:clean(p.name),role:clean(p.role)}));
    return {name: clean(s.teamName), players, xi,xiSource,additional,bench,staff,announced:s.announced===true};
  });
}

function node(tag, value='', cls='') {
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  el.textContent=value;
  return el;
}
function row(tag, ...items) {const el=node(tag);el.append(...items);return el;}
function dateLabel(value,lang) {
  if (!value) return '';
  const v=String(value);
  const d=new Date(/^\d{4}-\d{2}-\d{2}T\d\d:\d\d(?::\d\d)?$/.test(v)?v+'Z':v);
  return Number.isNaN(+d)?'':d.toLocaleString(lang==='te'?'te-IN':'en-IN',{dateStyle:'medium',timeStyle:'short'});
}
function playerCard(p,lang,onPlayer,matchId) {
  const tr=(en,te)=>pick(lang,en,te);
  const initials=p.name.split(/\s+/).slice(0,2).map(v=>Array.from(v)[0]).join('');
  const avatar=node('span',initials,'avatar');avatar.setAttribute('aria-hidden','true');
  const details=node('div');
  if(p.name&&onPlayer){const b=node('button',p.name,'player-button');b.type='button';b.onclick=()=>onPlayer(p);details.append(b);}
  else details.append(node('strong',p.name));
  const approved=reviewPortrait(p,matchId);
  if(approved){
   const img=node('img','','avatar-photo');img.alt='';img.loading='eager';
   img.addEventListener('error',()=>{avatar.textContent=initials;},{once:true});
   avatar.replaceChildren(img);img.src=approved;
  }else{avatar.title=tr('Player portrait not available','ఆటగాడి చిత్రం ఇంకా అందుబాటులో లేదు');}
  if(p.role)details.append(node('div',playerRole(p.role,lang),'muted'));
  const el=row('li',avatar,details);el.className='player';return el;
}

export function renderInfo(root, match, meta,lang='te',includeToss=true) {
  const tr=(en,te)=>pick(lang,en,te);
  const items=[[tr('Venue','గ్రౌండ్'),meta?.venue || match?.venue],[tr('Competition','పోటీ'),meta?.series || match?.series],
    [tr('Format','ఫార్మాట్'),String(meta?.matchType || match?.type || '').toUpperCase()],
    [tr('Local time','స్థానిక సమయం'),dateLabel(meta?.dateTimeGMT || match?.dateTimeGMT,lang)],
    [tr('Toss','టాస్'),includeToss&&[meta?.tossWinner,lang==='te'?({bat:'బ్యాటింగ్',bowl:'బౌలింగ్',field:'ఫీల్డింగ్'})[meta?.tossChoice]:meta?.tossChoice].filter(Boolean).join(' · ')]].filter(([,v])=>v);
  root.replaceChildren(...items.map(([label,value])=>row('div',node('dt',label),node('dd',String(value)))));
}

export function renderDetails(journal, roots, cache,lang=null,onPlayer=null,division=null) {
  const tr=(en,te)=>pick(lang??'te',en,te);
  const balls=recordedDeliveries(journal), comments=deliveryCommentary(journal,lang), squads=squadView(journal.squads,journal.id,journal);
  const same=(key,value)=>{const next=JSON.stringify(value);if(cache[key]===next)return true;cache[key]=next;return false;};
  const makeBall=b=>{
    const phase=(b.superOverRound?'Super Over '+b.superOverRound+' · ':'')+(clean(b.team)||'Innings '+b.inning);
    return row('li',node('strong',inningLabel(phase,lang)+' · '+b.over+'.'+b.ball,'muted'),node('div',lang==='te'?callTelugu(deliveryLine(b).replace(' · ',', ')):deliveryLine(b)),...(clean(b.score)?[node('span',clean(b.score),'muted')]:[]));
  };
  if(!same('balls',balls)){
    roots.ballNote.textContent=balls.length ? balls.length+tr(' recorded deliveries · newest first',' నమోదైన డెలివరీలు · తాజావి ముందు') : tr('No ball-by-ball data recorded yet.','ఈ మ్యాచ్‌కు నమోదైన బాల్-బై-బాల్ డేటా ఇంకా లేదు.');
    roots.balls.replaceChildren(...balls.slice(0,20).map(makeBall));
    roots.moreBalls.hidden=balls.length<=20;
    roots.moreCount.textContent=tr('More deliveries (','మిగతా డెలివరీలు (')+Math.max(0,balls.length-20)+')';
    if(roots.moreBalls.open) roots.oldBalls.replaceChildren(...balls.slice(20).map(makeBall));
    roots.moreBalls.ontoggle=()=>{if(roots.moreBalls.open) roots.oldBalls.replaceChildren(...balls.slice(20).map(makeBall));else roots.oldBalls.replaceChildren();};
  }
  if(!same('commentary',comments)){
    roots.commentNote.textContent=comments.length?tr('From recorded SH deliveries · newest first','SH ఫీడ్‌లో నమోదైన బంతుల ఆధారంగా · తాజావి ముందు'):tr('No recorded deliveries for commentary yet.','కామెంటరీకి నమోదైన బంతులు ఇంకా లేవు.');
    const makeComment=c=>{
      const badge=node('span',c.badge,'comment-badge '+c.tone);
      badge.setAttribute('aria-hidden','true');
      const head=node('strong',inningLabel(c.inning,lang)+' · '+c.ball,'comment-ball');
      const underneath=row('div',head,...c.lines.map((line,i)=>node('p',line,i?'comment-context':'comment-call')));
      underneath.className='comment-text';
      if(c.evidence.length)underneath.append(node('p',c.evidence.map(x=>evidenceLabel(x,lang)).join(' · '),'comment-evidence'));
      if(c.summary){
        const [title,...facts]=overSummaryParts(c.summary,lang);
        const card=row('div',node('strong',title,'comment-summary-title'),
          row('div',...facts.map(fact=>node('span',fact,'comment-over-stat'))));
        card.className='comment-summary';
        underneath.append(card);
      }
      const item=row('li',badge,underneath);item.className='comment-record';return item;
    };
    roots.comments.replaceChildren(...comments.slice(0,18).map(makeComment));
    if(roots.moreComments&&roots.oldComments&&roots.commentsCount){
      roots.moreComments.hidden=comments.length<=18;
      roots.commentsCount.textContent=tr('More commentary (','మిగతా కామెంటరీ (')+Math.max(0,comments.length-18)+')';
      const fill=()=>roots.oldComments.replaceChildren(...(roots.moreComments.open?comments.slice(18).map(makeComment):[]));
      roots.moreComments.ontoggle=fill;fill();
    }
  }
  if(!same('squads',[squads,division]))renderSquadList(roots.squads,squads,lang,onPlayer,journal.id,division);
}
export function renderSquadList(root,squads,lang,onPlayer,matchId,division=null) {
    const tr=(en,te)=>pick(lang??'te',en,te);
    const opened=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.team));
    root.replaceChildren();root.classList.toggle('squad-columns',squads.length===2);
    if(!squads.length){root.append(node('p',tr('Squads are not available yet.','స్క్వాడ్ వివరాలు ఇంకా అందలేదు.'),'muted'));return;}
    for(const [i,team] of squads.entries()){
      const section=node('section');
      section.append(node('h3',team.name));
      section.append(node('h4',team.xi.length?(team.xiSource==='official-scorecard'?tr('Playing XI · official scorecard','తుది పదకొండు · అధికారిక స్కోర్‌కార్డ్'):team.xiSource==='broadcaster'?tr('Playing XI · broadcaster report','తుది పదకొండు · ప్రసారకర్త సమాచారం'):tr('Playing XI · confirmed by SH','తుది పదకొండు · SH ఫీడ్ నిర్ధారించింది')):tr('Playing XI not confirmed','తుది పదకొండు ఇంకా నిర్ధారణ కాలేదు')));
      if(team.xi.length){const list=node('ul','','players');list.append(...team.xi.map(p=>playerCard({...p,team:team.name,division},lang,onPlayer,matchId)));section.append(list);}
      if(team.additional?.length){
        section.append(node('h4',tr('Also played','తర్వాత ఆడినవారు')));
        const extra=node('ul','','players');
        extra.append(...team.additional.map(p=>playerCard({...p,team:team.name,division},lang,onPlayer,matchId)));
        section.append(extra);
      }
      const all=node('details');
      all.dataset.team=team.name||String(i);all.open=opened.has(all.dataset.team)||(!team.xi.length&&team.announced);
      all.append(node('summary',(team.announced?tr('Announced match squad (','ప్రకటించిన మ్యాచ్ స్క్వాడ్ ('):tr('Full squad (','పూర్తి స్క్వాడ్ ('))+team.players.length+')'));
      const list=node('ul','','players');list.append(...team.players.map(p=>playerCard({...p,team:team.name,division},lang,onPlayer,matchId)));all.append(list);
      section.append(all);
      for(const [heading,people] of [[tr('Bench','బెంచ్'),team.bench],[tr('Support staff','సహాయక సిబ్బంది'),team.staff]]){
       if(!people?.length)continue;
       section.append(node('h4',heading));
       const list=node('ul','','players');list.append(...people.map(p=>playerCard(p,lang,onPlayer,matchId)));section.append(list);
      }
      root.append(section);
    }
}
