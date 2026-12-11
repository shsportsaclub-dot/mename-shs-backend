import {test} from 'node:test';
import assert from 'node:assert/strict';
const d=await import('../public/virtual-next/director.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('one stable ID/revision drives the ball, while a break and result never cause a delivery',()=>{
 assert.equal(typeof d.createDirector,'function');
 const t=d.createDirector(), ball={id:'b:1',revision:1,kind:'dot',runs:0};
 assert.equal(t.accept(ball).kind,'dot');assert.equal(t.accept(ball),null);
 assert.equal(t.accept({...ball,kind:'four',runs:4,revision:2}).umpireClip,'Umpire_Four');
 assert.equal(t.accept(ball),null);
 assert.equal(t.accept({id:'h',phase:'tea'}).bowlClip,null);
 assert.equal(t.accept({id:'z',phase:'result',verified:false}),null);
});
test('leg-spin, off-spin and pace activate distinct actual clips; caught behind does not mean bowled',()=>{
 assert.equal(typeof d.planDelivery,'function');
 const e={id:'b:2',kind:'wicket',dismissal:'caught behind',keeper:'Player K'};
 assert.equal(d.planDelivery({...e,bowlingStyle:'leg spin'}).bowlClip,'Bowling_Leg_Spin');
 assert.equal(d.planDelivery({...e,bowlingStyle:'off spin'}).bowlClip,'Bowling_Off_Spin');
 assert.equal(d.planDelivery({...e,bowlingStyle:'right arm medium'}).bowlClip,'Bowling_Pace_Delivery');
 assert.equal(d.planDelivery(e).keeperClip,'Keeper_Regulation_Take');
 assert.equal(d.planDelivery({...e,keeper:''}).keeperClip,null);
 assert.equal(d.planDelivery({...e,dismissal:''}).umpireClip,null);
});
test('verified direction and shot type only, with separate running and boundary actions',()=>{
 const e={id:'b:3',kind:'four',runs:4,commentary:'through cover',telemetry:{zone:'cover',shotType:'cover drive'}};
 assert.equal(d.planDelivery(e).shotZone,null);
 assert.equal(d.planDelivery({...e,telemetry:{...e.telemetry,authorized:true}}).batClip,'Batting_Cover_Drive');
 assert.equal(d.planDelivery({...e,kind:'runs',runs:2}).runnerClip,'Batter_Run');
 assert.equal(d.planDelivery({...e,kind:'six',runs:6}).umpireClip,'Umpire_Six');
});
