import { strict as a } from 'node:assert';
import { test } from 'node:test';
import * as P from '../public/sh-match-centre/player-profile.mjs';
const cell=(matchtype,competition,runs)=>({fn:'batting',matchtype,competition,runs});
test('career formats stay distinct and missing entries never become zero',()=>{
 a.equal(typeof P.profileStatMatrix,'function');
 const m=P.profileStatMatrix([
  cell('Test','International',6229),cell('ODI','International',1500),cell('ODI','ODI World Cup',220),
  cell('T20I','International',0),cell('T20','Big Bash',160),cell('T20','IPL',50)
 ],'batting');
 a.deepEqual(m.main.map(c=>[c.label,c.stats?.runs??null]),[['Test',6229],['ODI',1500],['T20I',0],['SH',null]]);
 a.deepEqual(m.other.map(c=>[c.label,c.stats.runs]),[['ODI · ODI World Cup',220],['T20 · Big Bash',160],['T20 · IPL',50]]);
});
test('colliding purported International rows do not pick arbitrary numbers',()=>{
 const m=P.profileStatMatrix([cell('T20I','International',42),cell('T20I','International',45),cell('T20','SH League',10)],'batting');
 a.equal(m.main[2].stats,null);
 a.equal(m.main[3].stats.runs,10);
});
test('unverified residence, family, tracking links and arbitrary measurements never go into model',()=>{
 const p=P.playerProfile({data:{id:'p1',name:'A Player',role:'Batter',currentCity:'Secret City',coach:'TBD',school:'https://example.org',mother:'A Parent',measurements:'42 inches'}},{id:'p1',name:'A Player'});
 a.equal(p.role,'Batter');
 for(const field of ['currentCity','coach','school','mother','measurements'])a.equal(p[field],undefined);
});

import {supportedLocales,localizedLabel,translateDelivery} from '../public/sh-match-centre/preview-locales.mjs';
test('each additional locale renders verified delivery outcomes without inventing a boundary',()=>{
 for(const [lang] of supportedLocales.slice(2)){
  a.notEqual(localizedLabel(lang,'Commentary'),'Commentary');
  const b={runs:4,bowler:'A Player',batter:'B Player'};
  a.notEqual(translateDelivery(lang,b),translateDelivery(lang,{...b,four:true}));
  a.match(translateDelivery(lang,b),/4/);
 }
 a.equal(supportedLocales.length,8);
});
test('Shai Hope enrichment requires exact provider ID, identity and verified date',()=>{
 const identity={id:'ykp909b88cf2a',name:'Shai Hope'};
 const p=P.playerProfile({data:{...identity,dateOfBirth:'1993-11-10'}},identity);
 a.equal(p.clubSeason,'Hobart Hurricanes · BBL16');
 const mismatched=P.playerProfile({data:{...identity,dateOfBirth:'1994-11-10'}},identity);
 a.equal(mismatched.clubSeason,undefined);
});

test('player biography strips citation markers without changing measurements',()=>{
 const identity={id:'ykp0061365035',name:'Glenn Maxwell'};
 const p=P.playerProfile({...identity,height:'182 cm (6 ft 0 in)[3]',placeOfBirth:'Kew, Melbourne, Victoria [1][2]'},identity);
 a.equal(p.height,'182 cm (6 ft 0 in)');
 a.equal(p.placeOfBirth,'Kew, Melbourne, Victoria');
});
