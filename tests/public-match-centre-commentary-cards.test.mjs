import {strict as a} from 'node:assert';
import {test} from 'node:test';
import {deliveryCommentary} from '../public/sh-match-centre/details.mjs';
import {supportedLocales} from '../public/sh-match-centre/preview-locales.mjs';
const b=(n,extra={})=>({id:'i2-'+n,inning:2,over:0,ball:n,runs:0,legal:true,batter:'Batter Example',bowler:'Bowler Example',...extra});
const balls=[b(1),b(2),b(3,{score:'7/0',runsNeeded:25,ballsRemaining:13}),b(4,{runs:4,four:true}),b(5,{runs:6,six:true}),b(6,{wicket:true,kind:'run out',score:'17/1'})];
test('headline, attached score and verified chase facts are separate lines across languages',()=>{
 for(const [lang] of supportedLocales){
  const c=deliveryCommentary({type:'t20',balls},lang).find(v=>v.ball==='0.3');
  a.equal(c.lines.length,4);
  a.match(c.lines[0],/Bowler Example.*Batter Example/);
  a.match(c.lines[1],/7\/0/);
  a.match(c.lines[2],/3/);
  a.match(c.lines[3],/25/);
  a.match(c.lines[3],/13/);
 }
});
test('highlight tones require recorded outcome and end card stays on final legal delivery',()=>{
 const last=deliveryCommentary({type:'t20',balls},'en');
 a.deepEqual(last.slice(0,3).map(x=>[x.badge,x.tone]),[['W','w'],['6','six'],['4','four']]);
 a.equal(last[0].summary.score,'17/1');
 a.ok(last.slice(1).every(x=>x.summary==null));
 const partial=deliveryCommentary({type:'t20',balls:[b(1,{runs:4})]},'en')[0];
 a.equal(partial.tone,'');a.equal(partial.lines.length,1);
 a.doesNotMatch(partial.lines[0],/FOUR|boundary|dive|gap/i);
});
