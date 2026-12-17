import { strict as a } from 'node:assert';
import { test } from 'node:test';
import * as info from '../public/sh-match-centre/match-information.mjs';
import { deliveryCommentary } from '../public/sh-match-centre/details.mjs';

const teams=[{name:'Brisbane Heat',short:'BRH'},{name:'Hobart Hurricanes',short:'HBH'}];
const current={id:'current',seriesId:'s1',teams,dateTimeGMT:'2026-12-17T08:15:00'};
const fixture=(id,n,extra={})=>({id,seriesId:'s1',name:id,teams,dateTimeGMT:'2026-12-'+n+'T08:15:00',...extra});
test('exact-series fixtures are ordered, history is deduplicated and no result is invented',()=>{
 a.equal(typeof info.seriesInsights,'function');
 const data=info.seriesInsights(current,[
  fixture('next','19',{started:false,ended:false}),
  fixture('past','11',{ended:true,status:'BRH Won by 5 wickets'}),
  fixture('past','11',{ended:true,status:'BRH Won by 5 wickets'}),
  fixture('tie','15',{ended:true,status:'Match tied'}),
  fixture('ambiguous','14',{ended:true,status:'Live'}),
  fixture('not-ours','12',{seriesId:'s9',ended:true,status:'HBH Won by 5 wickets'}),
  {...current,ended:true,status:'HBH Won by 5 wickets'},
 ]);
 a.deepEqual(data.upcoming.map(x=>x.id),['next']);
 a.deepEqual(data.recent.map(x=>x.id),['tie','ambiguous','past']);
 a.deepEqual(data.headToHead,{wins:[1,0],ties:1,noResult:0,sample:2});
 a.deepEqual(data.form.map(x=>x.results),[['T','W'],['T','L']]);
 a.equal(info.seriesInsights(current,[]).headToHead,null);
});
const delivery=(id,ball,extra={})=>({id,over:3,ball,inning:2,runs:0,wide:false,noball:false,batsman:'Max Bryant',bowler:'Peter Hatzoglou',...extra});
test('dot streak needs contiguous legal balls; a gap or wide prevents attaching it',()=>{
 const out=deliveryCommentary({type:'t20',balls:[delivery('a',1),delivery('b',2),delivery('c',3),delivery('d',5),delivery('e',6,{wide:true,runs:1})]});
 a.match(out.find(x=>x.id==='c').text,/3 consecutive dot balls/);
 a.match(out.find(x=>x.id==='c').te,/3 వరుస డాట్ బంతులు/);
 a.doesNotMatch(out.find(x=>x.id==='d').text,/consecutive dot balls/);
 a.doesNotMatch(out.find(x=>x.id==='e').text,/consecutive dot balls/);
});
test('commentary may add an equation explicitly attached to that delivery, never the latest score snapshot',()=>{
 const [latest,old]=deliveryCommentary({type:'t20',mi:{status:'99 needed from 8'},balls:[delivery('old',1),delivery('now',2,{runsNeeded:20,ballsRemaining:12})]});
 a.match(latest.text,/20 needed from 12 balls/);
 a.doesNotMatch(old.text,/99|20 needed/);
});
test('unknown delivery movement is not embellished when changing boundary wording',()=>{
 const rows=deliveryCommentary({type:'t20',balls:[delivery('hit',1,{runs:4,four:true}),delivery('run',2,{runs:0,wicket:true,kind:'run out'})]});
 a.match(rows[1].text,/FOUR!/);
 a.doesNotMatch(rows.map(x=>x.text).join(' '),/dive|direct hit|inches|cover drive|defended|stands/i);
});
