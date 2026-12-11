import {test} from 'node:test';
import assert from 'node:assert/strict';
const seq=await import('../public/virtual-next/sequence.js').catch(e=>{if(e.code==='ERR_MODULE_NOT_FOUND')return {};throw e});
test('pace and spin have genuinely different approaches; unknown style is neutral',()=>{
 assert.equal(typeof seq.deliveryBeats,'function');
 const pace=seq.deliveryBeats({bowlClip:'Bowling_Pace_Delivery'});
 const spin=seq.deliveryBeats({bowlClip:'Bowling_Off_Spin'});
 const leg=seq.deliveryBeats({bowlClip:'Bowling_Leg_Spin'});
 assert.ok(pace.startZ<spin.startZ && pace.approach>spin.approach);
 assert.notEqual(spin.bowlClip,leg.bowlClip);
 assert.equal(seq.deliveryBeats({}).release,null);
});
test('marker sync and camera follow are tied to known events',()=>{
 assert.equal(typeof seq.deliveryBeats,'function');
 const caught=seq.deliveryBeats({bowlClip:'Bowling_Pace_Delivery',batClip:'Batting_Cover_Drive',keeperClip:'Keeper_Regulation_Take'});
 assert.ok(Math.abs(caught.release-caught.approach-17/30)<1e-9);
 assert.equal(caught.camera,'pitch');
 assert.ok(Math.abs(caught.contact-caught.batStart-.635)<1e-9);
 assert.ok(Math.abs(caught.receive-caught.keeperStart-.36)<1e-9);
 assert.equal(seq.deliveryBeats({shotZone:'cover',telemetry:{authorized:false}}).camera,'pitch');
 assert.equal(seq.deliveryBeats({shotZone:'cover',telemetry:{authorized:true}}).camera,'tracked-outfield');
});
