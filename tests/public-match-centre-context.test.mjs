import { strict as a } from 'node:assert';
import { test } from 'node:test';
import { deliveryCommentary, formatOverSummary } from '../public/sh-match-centre/details.mjs';
import { localizedLabel, supportedLocales } from '../public/sh-match-centre/preview-locales.mjs';
const b=(ball,patch={})=>({id:'delivery-'+ball,inning:2,over:2,ball,runs:0,legal:true,...patch});
test('localizes the per-delivery score, contiguous dot streak and own chase for added languages',()=>{
 const j={type:'t20',mi:{status:'999 needed from 888'},balls:[b(1),b(2),b(3,{score:'41/0',runsNeeded:29,ballsRemaining:7})]};
 for(const [code] of supportedLocales.slice(2)){
  const [last,...earlier]=deliveryCommentary(j,code);
  for(const number of [3,29,7]) a.match(last.local,new RegExp('\\b'+number+'\\b'));
  a.match(last.local,/41\/0/);
  a.doesNotMatch(last.local,/999|888|consecutive dot balls|needed from|Score after the ball/);
  for(const row of earlier) a.doesNotMatch(row.local,/29|41\/0/);
 }
});
test('an over summary labels each count in the chosen language and omits an absent score',()=>{
 for(const [code] of supportedLocales.slice(2)){
  for(const key of ['Run','Wicket']) a.notEqual(localizedLabel(code,key),key);
  const text=formatOverSummary({over:3,runs:1,wickets:1,score:'37/1'},code);
  a.match(text,/37\/1/);a.doesNotMatch(text,/end of over|\brun\b|\bwicket\b|score/i);
 }
 a.equal(formatOverSummary({over:3,runs:1,wickets:1},'en'),'End of over 3 · 1 run · 1 wicket');
});
test('a completed over is associated with its own delivery, not a reused ID in another innings',()=>{
 const balls=[1,2,3,4,5,6].map(ball=>b(ball,{inning:1}));
 balls.push(b(1,{id:'delivery-6',score:'1/0'}));
 const [firstSecondInnings,lastFirstInnings]=deliveryCommentary({type:'t20',balls});
 a.equal(firstSecondInnings.summary,null);
 a.match(firstSecondInnings.text,/Score after the ball: 1\/0/);
 a.equal(lastFirstInnings.summary.over,3);
});
