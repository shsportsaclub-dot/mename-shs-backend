import {pick} from './mobile-language.mjs';
import {avatarPath} from './player-avatar.mjs';
import {buildPitchImpact,IMPACT_RULES} from './pitch-impact.mjs';
export function renderPitchReport(root,{query,archive,xi,evidence,loading,lang,matchId,openPlayer}){
 const p=buildPitchImpact({...query,archive,confirmedXI:xi,pitchEvidence:evidence??{}});
 const cache=JSON.stringify([matchId,query?.venue,p,loading,lang]);
 if(root.dataset.cache===cache)return;
 root.dataset.cache=cache;
 const tr=(en,te)=>pick(lang,en,te);
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;};
 const slots=[root.querySelector('#impact-batters'),root.querySelector('#impact-bowlers')];
 for(const [i,results] of [p.impactBatters,p.impactBowlers].entries()){
  const box=slots[i];
  box.replaceChildren(el('h4',i?tr('Top 3 Impact Bowlers','ముగ్గురు ప్రభావవంతమైన బౌలర్లు'):tr('Top 3 Impact Batters','ముగ్గురు ప్రభావవంతమైన బ్యాటర్లు')));
  if(!results.length)box.append(el('p',p.sample.confirmedXI?tr('Not enough verified form data','నిర్ధారించిన ఫామ్ డేటా సరిపోలేదు'):tr('Playing XI not confirmed','తుది పదకొండు నిర్ధారణ కాలేదు'),'muted'));
  for(const r of results){
   const src=xi.find(x=>x.playerId===r.playerId),b=el('button',null,'pitch-player');b.type='button';
   const img=el('img');img.src=avatarPath(r.playerId,matchId,r);img.alt='';img.loading='lazy';
   const detail=el('span');detail.append(el('strong',r.rank+'. '+r.name),el('small',r.perMatch.toFixed(1)+(i?tr(' wickets/match',' వికెట్లు/మ్యాచ్'):tr(' runs/match',' పరుగులు/మ్యాచ్'))));
   b.append(img,detail);b.onclick=()=>openPlayer({...src,id:r.playerId,name:r.name});box.append(b);
  }
 }
 const facts=root.querySelector('#pitch-facts');
 const badges=el('dl',null,'pitch-badges');
 const values={'Red Soil':tr('Red Soil','ఎర్రమట్టి'),'Black Soil':tr('Black Soil','నల్లమట్టి'),'Mixed Soil':tr('Mixed Soil','మిశ్రమ మట్టి'),
  Grassy:tr('Grassy','గడ్డి ఉంది'),Wet:tr('Wet','తడి'),Dry:tr('Dry','పొడి'),Balanced:tr('Balanced','సమతుల్యం'),
  'Natural Turf':tr('Natural Turf','సహజపు గడ్డి'),'Artificial Turf':tr('Artificial Turf','కృత్రిమ గడ్డి')};
 for(const [k,heading] of [['surface',tr('Surface','ఉపరితలం')],['soil',tr('Soil','మట్టి')],['turf',tr('Turf','గడ్డి రకం')]]){
  const item=el('div');item.append(el('dt',heading),el('dd',values[p.pitch[k]?.value]||tr('Not verified','నిర్ధారణ కాలేదు')));badges.append(item);
 }
 const records=el('dl',null,'pitch-records');
 for(const [label,value] of [[tr('Avg first innings','మొదటి ఇన్నింగ్స్ సగటు'),p.records.averageFirstInnings],
 [tr('Lowest defended','కాపాడిన అత్యల్ప స్కోరు'),p.records.lowestDefended],[tr('Highest total','అత్యధిక స్కోరు'),p.records.highestTotal],
 [tr('Highest successful chase','అత్యధిక విజయవంతమైన ఛేజ్'),p.records.highestChase]]){
  const item=el('div');item.append(el('dt',label),el('dd',value==null?'—':new Intl.NumberFormat(lang,{maximumFractionDigits:1}).format(value)));records.append(item);
 }
 const sample=p.sample.completed;
 const info=sample?[query.venue,p.format,sample+' '+tr('prior completed matches in the SH archive','SH ఆర్కైవ్‌లో గత మ్యాచ్‌లు')].join(' · '):
  loading?tr('Loading verified venue history…','వేదిక రికార్డులు లోడ్ అవుతున్నాయి…'):tr('No verified sample for this venue and format.','ఈ వేదిక, ఫార్మాట్‌కు నిర్ధారించిన రికార్డులు లేవు.');
 facts.replaceChildren(badges,records,el('p',info,'muted'),el('p',tr('Impact ranks need exact player IDs and at least '+IMPACT_RULES.minMatches+' prior matches and '+IMPACT_RULES.minBalls+' balls at this venue in this format.','ప్రభావ ర్యాంకులకు ఖచ్చితమైన ప్లేయర్ IDలు, ఇదే వేదిక మరియు ఫార్మాట్‌లో కనీసం మూడు మ్యాచ్‌లు, 30 బంతులు కావాలి.'),'muted'));
}
