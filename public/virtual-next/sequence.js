// Seconds, aligned to the authored Cricket 2027 markers where supplied.
// Spin release is illustrative timing, not a measurement from the match feed.
const bowling=Object.freeze({
 Bowling_Pace_Delivery:{approach:1.9,startZ:-25.9,release:17/30,run:'Batter_Run'},
 Bowling_Off_Spin:{approach:1.15,startZ:-22.2,release:.55,run:'Fielder_Walk_In'},
 Bowling_Leg_Spin:{approach:1.30,startZ:-22.9,release:.58,run:'Fielder_Walk_In'},
});
const contactAt=Object.freeze({Batting_Front_Foot_Defence:.527,Batting_Cover_Drive:.635});
const takeAt=Object.freeze({Keeper_Regulation_Take:.36,Keeper_Stumping:.52});
const zones=new Set(['slip','gully','third-man','fine-leg','point','cover','extra-cover','mid-off','mid-on','mid-wicket','square-leg','deep-cover','long-on','long-off','straight','behind']);
export function deliveryBeats(event={}){
 const profile=bowling[event.bowlClip];
 const approach=profile?.approach??.5,release=profile?approach+profile.release:null;
 const contact=release===null?null:release+.60,receive=contact===null?null:contact+.24;
 const zone=String(event.shotZone??'').toLowerCase().trim().replace(/\s+/g,'-');
 const tracked=zones.has(zone)&&event.telemetry?.authorized===true;
 return {
  startZ:profile?.startZ??-20.5,approach,release,contact,receive,
  run:profile?.run??null,bowlClip:profile?event.bowlClip:null,
  batStart:contact===null||!event.batClip?null:contact-(contactAt[event.batClip]??.46),
  keeperStart:receive===null||!event.keeperClip?null:receive-(takeAt[event.keeperClip]??.38),
  reaction:receive??1.1,camera:tracked?'tracked-outfield':'pitch',zone:tracked?zone:null,
 };
}
export const reviewMatch=Object.freeze({id:'theatre-review',format:'test',women:true,
 teams:[{name:'India Women',color:'#1b50a3',crest:'/emblems/country-india.webp'},{name:'South Africa Women',color:'#146347',crest:'/emblems/country-south-africa.webp'}],
 batting:0,venue:'SH Match Theatre',score:'78/2',over:'17.0'});
// Fictional review data. Never loaded or represented as live fixtures.
export const reviewEvents=[
 {id:'review-dot',phase:'delivery',kind:'dot',runs:0,score:'78/2',over:'17.1',bowlingStyle:'pace'},
 {id:'review-run',phase:'delivery',kind:'runs',runs:1,score:'79/2',over:'17.2',bowlingStyle:'offspin'},
 {id:'review-catch',phase:'delivery',kind:'wicket',runs:0,dismissal:'caught behind',batter:'Test batter',keeper:'Test wicketkeeper',score:'79/3',over:'17.3',bowlingStyle:'legspin'},
];
