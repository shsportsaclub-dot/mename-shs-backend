import {localizedLabel,supportedLocales} from './preview-locales.mjs';
export const pick=localizedLabel;
export function savedLanguage(storage){try{const v=storage.getItem('sh_lang');return supportedLocales.some(([id])=>id===v)?v:'en';}catch{return 'en';}}
export const inningLabel=(s,lang)=>lang==='te'?String(s??'').replace(/\binnings?\b/ig,'ఇన్నింగ్స్').replace(/\bsuper over\b/ig,'సూపర్ ఓవర్'):String(s??'').replace(/\binnings?\b/ig,localizedLabel(lang,'Innings'));
const labels={
 'Batter':'బ్యాటర్','R (B)':'పరుగులు (బంతులు)','4s':'ఫోర్లు','6s':'సిక్సర్లు','SR':'స్ట్రైక్ రేట్','Bowler':'బౌలర్','W–R':'వికెట్లు–పరుగులు','Overs':'ఓవర్లు','Econ':'ఎకానమీ',
 'Fall of wickets':'వికెట్ల పతనం','Wicket':'వికెట్','Score':'స్కోరు','Over':'ఓవర్','Extras':'అదనపు పరుగులు','Byes':'బైలు','Leg byes':'లెగ్ బైలు','Wides':'వైడ్లు','No-balls':'నోబాల్స్','Penalty':'పెనాల్టీ','Team':'జట్టు','P':'ఆడినవి','W':'గెలిచినవి','L':'ఓడినవి','Pts':'పాయింట్లు','NRR':'నెట్ రన్‌రేట్',
 'Batter role':'బ్యాటర్','All-rounder':'ఆల్‌రౌండర్','Wicketkeeper':'వికెట్‌కీపర్','Captain':'కెప్టెన్','Right handed':'కుడిచేతి బ్యాటింగ్','Left handed':'ఎడమచేతి బ్యాటింగ్',
 'Dot ball':'పరుగుల్లేని బంతి','Wicket recorded':'వికెట్ నమోదైంది','Wide':'వైడ్','No-ball':'నోబాల్','FOUR':'ఫోర్','SIX':'సిక్స్','Outcome unavailable':'ఫలితం అందలేదు'
};
export function label(s,lang){
 if(lang!=='te')return localizedLabel(lang,s);
 if(s==='Batter')return 'బ్యాటర్';
 const a=/^(\d+) R$/.exec(s);
 return a?a[1]+' పరుగులు':labels[s]??s;
}
export function playerRole(s,lang){
 if(lang!=='te')return s;
 return String(s).split(' · ').map(x=>labels[x]??'').filter(Boolean).join(' · ');
}
export function playerStyle(s,lang){
 if(lang!=='te')return s;
 const t=String(s).toLowerCase();
 if(t==='right handed')return 'కుడిచేతి బ్యాటింగ్';
 if(t==='left handed')return 'ఎడమచేతి బ్యాటింగ్';
 const m=/^(right|left)[ -]arm\s+(.+)$/.exec(t);
 if(!m)return '';
 const k={'fast':'వేగం','medium':'మీడియం','medium fast':'మీడియం ఫాస్ట్','fast-medium':'ఫాస్ట్ మీడియం','offbreak':'ఆఫ్ బ్రేక్','off-spin':'ఆఫ్ స్పిన్','legbreak googly':'లెగ్ బ్రేక్ గూగ్లీ','slow orthodox':'స్లో ఆర్థడాక్స్'};
 return (m[1]==='right'?'కుడిచేతి':'ఎడమచేతి')+(k[m[2]]?' '+k[m[2]]:' బౌలింగ్');
}
export function callTelugu(s){
 const m=/^(.*?), (.*)$/.exec(s);
 if(!m)return 'బంతి నమోదైంది';
 let [_,who,res]=m;
 who=who==='Delivery'?'డెలివరీ':who.replace(' to ',' → ');
 const fixed=[[/^OUT! Bowled/i,'ఔట్! బౌల్డ్'],[/^OUT! Caught and bowled/i,'ఔట్! కాట్ అండ్ బౌల్డ్'],[/^OUT! Caught/i,'ఔట్! క్యాచ్'],[/^OUT! LBW/i,'ఔట్! ఎల్బీడబ్ల్యూ'],[/^OUT! Run out/i,'ఔట్! రన్ అవుట్'],[/^OUT! Stumped/i,'ఔట్! స్టంప్డ్'],[/^OUT!/,'వికెట్'],[/^FOUR!/,'ఫోర్!'],[/^SIX!/,'సిక్స్!'],[/^no run/i,'పరుగుల్లేవు'],[/^wide/i,'వైడ్'],[/^no-ball/i,'నోబాల్']];
 let result=fixed.find(([rx])=>rx.test(res))?.[1];
 if(!result){
  const n=/^(\d+)\s+(runs?|wides?|leg byes?|byes?)/i.exec(res);
  if(n)result=n[1]+' '+(/^wide/.test(n[2])?'వైడ్లు':/^leg/.test(n[2])?'లెగ్ బైలు':/^bye/.test(n[2])?'బైలు':'పరుగులు');
 }
 const fielder=/\(([^)]+)\)\.$/.exec(res)?.[1];
 return who+' · '+(result||'ఫలితం అందలేదు')+(fielder?' ('+fielder+')':'');
}
export function translateDismissal(b,lang){
 if(lang!=='te')return b['dismissal-text']||'';
 if(/^not out$/i.test(b['dismissal-text']??''))return 'నాటౌట్';
 const key=String(b.dismissal??'').toLowerCase();
 return ({bowled:'బౌల్డ్',caught:'క్యాచ్',lbw:'ఎల్బీడబ్ల్యూ','run out':'రన్ అవుట్',stumped:'స్టంప్డ్','hit wicket':'హిట్ వికెట్'})[key]||(b['dismissal-text']?'ఔట్':'');
}
export function evidenceLabel(text,lang){
 if(lang!=='te')return text;
 const [k,...parts]=String(text).split(': ');
 const v=parts.join(': ');
 const terms={'cover drive':'కవర్ డ్రైవ్','cut':'కట్','cut shot':'కట్ షాట్','pull':'పుల్','pull shot':'పుల్ షాట్','sweep':'స్వీప్','reverse sweep':'రివర్స్ స్వీప్','straight drive':'స్ట్రెయిట్ డ్రైవ్','point':'పాయింట్','deep extra cover':'డీప్ ఎక్స్‌ట్రా కవర్','deep mid-wicket':'డీప్ మిడ్‌వికెట్','direct hit':'డైరెక్ట్ హిట్','mid-off':'మిడ్ ఆఫ్','long-on':'లాంగ్ ఆన్','long-off':'లాంగ్ ఆఫ్','fine leg':'ఫైన్ లెగ్'};
 const known=s=>terms[s.toLowerCase()]||s;
 if(k==='Shot')return 'షాట్: '+known(v);
 if(k==='Field position')return 'ఫీల్డింగ్ స్థానం: '+known(v);
 if(k==='Fielder')return 'ఫీల్డర్: '+v;
 if(k==='Throw')return 'త్రో: '+v.split(' · ').map(known).join(' · ');
 if(text.startsWith('Fielded by '))return 'ఫీల్డర్: '+text.slice(11);
 return text;
}
