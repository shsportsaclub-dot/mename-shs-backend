import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
let api={};
try {
 const source=await readFile(new URL('../public/virtual-next/audio.js',import.meta.url),'utf8');
 api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
} catch(error){if(error.code!=='ENOENT')throw error;}
const {commentaryLine,createMatchAudio}=api;
test('keeps named participants and distinguishes supported outcomes without guessing',()=>{
 assert.equal(typeof commentaryLine,'function','expected audio.js to export commentaryLine');
 assert.match(commentaryLine({phase:'delivery',kind:'four',runs:4,batter:'Gill',bowler:'Rabada'}),/Gill.*four/i);
 assert.match(commentaryLine({phase:'delivery',kind:'wicket',batter:'Gill'}),/Gill.*out/i);
 assert.doesNotMatch(commentaryLine({phase:'delivery',kind:'wicket',batter:'Gill',fielder:'Asha'}),/caught|bowled|Asha/i);
 assert.match(commentaryLine({phase:'delivery',kind:'wicket',batter:'Gill',dismissal:'stumped',keeper:'Asha'}),/stumped.*Asha/i);
 assert.match(commentaryLine({phase:'delivery',kind:'wicket',dismissal:'caught',fielder:'Asha'}),/caught.*Asha/i);
 assert.match(commentaryLine({phase:'delivery',kind:'no-ball',runs:4}),/no.ball/i);
 assert.doesNotMatch(commentaryLine({phase:'delivery',runs:4}),/boundary/i);
});
test('separately announces verified pauses, resume and result; unknown state is silent',()=>{
 assert.equal(typeof commentaryLine,'function');
 for(const [phase,label] of [['tea','Tea'],['lunch','Lunch'],['innings-break','Innings break'],['stumps','Stumps'],['resumed','Play resumes'],['result','Match complete']]){
  assert.match(commentaryLine({phase}),new RegExp(label,'i'));
 }
 assert.equal(commentaryLine({phase:'unknown',status:'won the toss'}),'');
 assert.doesNotMatch(commentaryLine({phase:'result',status:'xxx commentary'}),/xxx/i);
});
test('speech is opt-in, local English only, bounded, and deduplicates corrections',async()=>{
 assert.equal(typeof createMatchAudio,'function','expected audio.js to export createMatchAudio');
 const lines=[];
 let canceled=0;
 const speech={getVoices:()=>[{lang:'en-IN',localService:true},{lang:'en-US',localService:false}],speak:(u)=>lines.push(u),cancel:()=>canceled++};
 const audio=createMatchAudio({speech, SpeechUtterance:class{constructor(text){this.text=text;}}});
 const ball={id:'game:5.2',revision:0,phase:'delivery',kind:'run',runs:1};
 assert.match(audio.announce(ball),/one run/i);
 assert.equal(lines.length,0);
 await audio.start();
 audio.announce(ball);
 assert.equal(lines.length,0,'do not replay previously received muted events');
 audio.announce({...ball,revision:1,runs:2});
 assert.match(lines[0].text,/Correction:.*two runs/i);
 assert.equal(lines[0].lang,'en-IN');
 audio.announce({...ball,revision:2,runs:2});
 audio.announce({...ball,revision:0,runs:1});
 assert.equal(lines.length,1);
 audio.announce({id:'status:1',phase:'tea'});
 audio.announce({id:'status:2',phase:'tea'});
 assert.equal(lines.length,2);
 audio.announce({id:'status:3',phase:'resumed'});
 assert.equal(lines.length,3);
 audio.stop();
 audio.announce({id:'status:4',phase:'stumps'});
 assert.equal(lines.length,3);
 assert.ok(canceled>0);
 audio.dispose();
 assert.equal(await audio.start(),false);
});
test('without a local voice gives display text without submitting speech',async()=>{
 let called=false;
 const audio=createMatchAudio({speech:{getVoices:()=>[{lang:'en',localService:false}], speak:()=>called=true}, SpeechUtterance:class{}});
 await audio.start();
 assert.match(audio.announce({id:'one',phase:'delivery',kind:'six',runs:6}),/six/i);
 assert.equal(called,false);
});


test('crowd only runs after opt-in, has distinct reactions, and releases on mute',async()=>{
 const contexts=[];
 class FakeAudioContext {
  sampleRate=200;
  state='suspended';
  currentTime=10;
  destination={};
  constructor(){this.gains=[];contexts.push(this);}
  createBuffer(_c,n){return {getChannelData:()=>new Float32Array(n)};}
  node(){return {connect(){}};}
  createBufferSource(){
   return {...this.node(),start:()=>this.playing=true,stop:()=>this.playing=false};
  }
  createGain(){
   const calls=[];
   this.gains.push(calls);
   return {...this.node(),gain:{value:0,cancelScheduledValues(){},setTargetAtTime:(...a)=>calls.push(a)}};
  }
  createBiquadFilter(){return {...this.node(),frequency:{},Q:{}};}
  async resume(){this.state='running';}
  async close(){this.state='closed';}
 }
 const audio=createMatchAudio({AudioContext:FakeAudioContext});
 audio.announce({id:1,phase:'delivery',kind:'six'});
 assert.equal(contexts.length,0);
 await audio.start();
 const [ctx]=contexts;
 assert.equal(ctx.state,'running');
 assert.ok(ctx.playing);
 audio.announce({id:2,phase:'delivery',kind:'four'});
 const maxFour=ctx.gains[1].at(-2)[0];
 audio.announce({id:3,phase:'delivery',kind:'six'});
 assert.ok(ctx.gains[1].at(-2)[0]>maxFour);
 audio.announce({id:4,phase:'tea'});
 assert.equal(ctx.gains[1].at(-1)[0],0);
 audio.announce({id:5,phase:'delivery',kind:'wicket'});
 assert.equal(ctx.gains[1].at(-1)[0],0);
 audio.announce({id:6,phase:'resumed'});
 audio.announce({id:7,phase:'delivery',kind:'wicket'});
 assert.ok(ctx.gains[1].at(-2)[0]>0);
 audio.stop();
 assert.equal(ctx.state,'closed');
 assert.equal(ctx.playing,false);
});


test('caught behind names the confirmed keeper, and rain is an explicit stop',()=>{
 assert.equal(commentaryLine({phase:'delivery',kind:'wicket',dismissal:'caught behind',batter:'Batter One',keeper:'Keeper Two'}),'Batter One is out, caught behind by Keeper Two.');
 assert.equal(commentaryLine({phase:'rain',kind:'dot',runs:0}),'Rain delay.');
});
