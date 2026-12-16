import { createEventFeed } from './feed.mjs';
import { createDirector } from './director.mjs';
import { planTake } from './take.mjs';
import { mappedDelivery, messageForFixture, rehearsalDeliveries } from './session.mjs';

const colors={fg:'#f9fafb',dark:'#0e172a'};
function badge(name,style) {
  const box=document.createElement('div');box.id=name;box.style.cssText=
    `position:fixed;z-index:12;pointer-events:none;font:700 13px system-ui;color:${colors.fg};background:${colors.dark};border:1px solid #ffffff42;border-radius:6px;padding:6px 9px;`+style;
  document.body.append(box);return box;
}

// Original synthesized rehearsal-only sound; never sourced from the reference.
function reviewAudio() {
  let ctx=null, enabled=false;
  const tone=(f,d,g=.12,type='triangle')=>{
    if(!enabled||ctx?.state!=='running')return;
    const o=ctx.createOscillator(),a=ctx.createGain(),t=ctx.currentTime;
    o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*.55,t+d);
    a.gain.setValueAtTime(g,t);a.gain.exponentialRampToValueAtTime(.001,t+d);
    o.connect(a).connect(ctx.destination);o.start(t);o.stop(t+d);
  };
  function crowd() {
    if(!enabled||ctx?.state!=='running')return;
    const seconds=.65,len=Math.round(seconds*ctx.sampleRate);
    const b=ctx.createBuffer(1,len,ctx.sampleRate), samples=b.getChannelData(0);
    for(let i=0;i<len;i++)samples[i]=(Math.random()*2-1)*.3;
    const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime;
    src.buffer=b;f.type='bandpass';f.frequency.value=490;f.Q.value=.55;
    g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.21,t+.13);g.gain.exponentialRampToValueAtTime(.001,t+seconds);
    src.connect(f).connect(g).connect(ctx.destination);src.start();
  }
  return { async enable(on){enabled=!!on;if(!enabled){ctx?.suspend().catch(()=>{});return false;}
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return false;
    try{ctx??=new Audio();await ctx.resume();return ctx.state==='running';}catch{return false;}
  }, cue(c){if(c.audio==='bat-contact')tone(195,.065,.19,'square');else if(c.audio==='release')tone(140,.035,.09);else if(c.phase==='boundary')crowd();} };
}

export function mountHumanMode(CRK, q=new URLSearchParams(location.search)) {
  const review=q.get('rehearsal')==='1', fixture=q.get('fixture'), origin=location.origin;
  const embedded=parent!==window;
  document.body.classList.add('bc','embed','sh-human');
  CRK.replay.auto=false;
  CRK.setVoice?.(false);
  const badgeEl=badge('sh-human-coverage','top:10px;left:10px;letter-spacing:.045em');
  const result=badge('sh-human-result','bottom:12px;left:50%;transform:translateX(-50%);text-align:center;min-width:115px');
  badgeEl.textContent=review?'SH HUMAN MODE • REHEARSAL':'SH HUMAN MODE • SCORE ONLY';
  result.textContent=review?'Awaiting rehearsal':'Awaiting confirmed score';
  const sound=reviewAudio(), seen=new Map(), activeFeeds=new Map();
  let liveInning=null,queue=[],take=null,t0=0,provenance=[],running=false,next=null,shownTime=0,previousFrame=null;
  let lastTake=null,replaying=false,voiceEnabled=false,assetsSettled=!review;
  const adapter=()=>window.SH_HUMAN_ADAPTER;
  const notify=(type,extra={})=>{if(embedded)parent.postMessage({shHuman:type,version:1,...extra},origin);};
  const director=createDirector({
    onCue(cue){
      const sampleRig=review&&['release','pickup','throw','receive','grounding'].includes(cue.phase);
      if(sampleRig)adapter()?.pose(take,cue.atMs);
      provenance.push({...cue,eventId:take?.event.eventId,...(sampleRig?{rig:adapter()?.read()}: {})});
      // Drop old diagnostic trace entries, not feed or score data.
      if(provenance.length>260)provenance.splice(0,30);
      adapter()?.cue(cue);if(review)sound.cue(cue);
      if(cue.action==='show-score'&&!replaying){
        const e=take.event, score=e.scoreAfter;
        result.textContent=score?`${score.runs}/${score.wickets} · ${Math.floor(score.legalBalls/6)}.${score.legalBalls%6} OV · ${e.label}`:e.label;
        if(embedded)notify('result',{label:e.label});
        if(review&&voiceEnabled&&window.SpeechSynthesisUtterance&&window.speechSynthesis){
          const phrase=new SpeechSynthesisUtterance(e.label.replaceAll(' · ','. '));phrase.lang='en-IN';
          window.speechSynthesis.cancel();window.speechSynthesis.speak(phrase);
        }
      }
    },
    onDone(finished){
      adapter()?.reset();take=null;
      if(replaying){
        replaying=false;badgeEl.textContent='SH HUMAN MODE • REHEARSAL';notify('replay-complete');return;
      }
      if(finished.mode==='REHEARSAL'){lastTake=finished;next=performance.now()+730;notify('ball-complete',{eventId:finished.event.eventId});}
    },
  });
  function dispatch(event,now,mode) {
    const t=planTake(mappedDelivery(event,{review:mode==='REHEARSAL'}),{mode});
    if(t.coverage!=='score-only'&&!adapter()?.begin(t)){
      result.textContent='3D rig unavailable';notify('error',{code:'rig-unavailable'});queue=[];running=false;return;
    }
    take=t;t0=now;shownTime=0;previousFrame=now;
    director.start(t,now);
  }
  function cycle(now) {
    if(take){
      const elapsed=review ? shownTime=Math.min(take.durationMs,shownTime+Math.min(115,Math.max(0,now-(previousFrame??now))))
        : Math.max(0,Math.min(now-t0,take.durationMs));
      previousFrame=now;
      director.advance(t0+elapsed);
      if(take)adapter()?.pose(take,elapsed);
    }
    if(review&&running&&!take&&now>=(next??0)){
      const e=queue.shift();
      if(e)dispatch(e,now,'REHEARSAL');
      else {running=false;next=null;notify('rehearsal-complete');}
    }
    requestAnimationFrame(cycle);
  }
  requestAnimationFrame(cycle);

  function acceptLive(e){
    if(e.inningsId!==liveInning){
      // A newly seen inning can supersede current; reject returns to prior inning.
      if(activeFeeds.has(e.inningsId))return;
      liveInning=e.inningsId;
      activeFeeds.set(liveInning,e.sequence?createEventFeed({matchId:fixture,inningsId:e.inningsId,nextSequence:e.sequence}):null);
      director.stop();adapter()?.reset();
    }
    const id=JSON.stringify([e.matchId,e.inningsId,e.eventId]), rev=seen.get(id);
    if(rev!=null&&rev>=e.revision)return;
    seen.set(id,e.revision);
    if(seen.size>2500)seen.delete(seen.keys().next().value);
    let feed=activeFeeds.get(liveInning);
    if(!feed&&e.sequence){
      feed=createEventFeed({matchId:fixture,inningsId:e.inningsId,nextSequence:e.sequence});
      activeFeeds.set(liveInning,feed);
    }
    const state=feed?.ingest(e);
    if(state?.status==='gap') {
      badgeEl.textContent='SH HUMAN MODE • FEED GAP • SCORE ONLY';
      notify('gap');return;
    }
    if(state?.status==='invalid'||state?.status==='duplicate')return;
    badgeEl.textContent='SH HUMAN MODE • SCORE ONLY';
    // This path never starts a reconstruction. Verified telemetry is not wired.
    if(state?.ready?.length) state.ready.forEach(ball=>dispatch(ball,performance.now(),'LIVE'));
    else if(rev!=null||!e.sequence||state?.status==='unordered')
      dispatch(e,performance.now(),'LIVE');
  }
  function start(scenario) {
    if(!review||!assetsSettled||!adapter()||!['reference','variations'].includes(scenario))return false;
    director.stop();adapter().reset();take=null;queue=[...rehearsalDeliveries(scenario)];
    next=null;running=true;provenance=[];lastTake=null;replaying=false;badgeEl.textContent='SH HUMAN MODE • REHEARSAL';
    result.textContent='0/0 · 0.0 OV';return true;
  }
  function replay(){
    if(!review||running||take||!lastTake)return false;
    const saved=lastTake;
    const rp=Object.freeze({...saved,cues:Object.freeze(saved.cues.map(c=>Object.freeze({...c,
      camera:c.phase==='release'?'square':c.phase==='contact'?'batter':c.camera,
    })))});
    if(!adapter()?.begin(rp))return false;
    take=rp;t0=performance.now();shownTime=0;previousFrame=t0;replaying=true;badgeEl.textContent='SH HUMAN MODE • REHEARSAL REPLAY';
    director.start(rp,t0);return true;
  }
  addEventListener('message',async e=>{
    if(!embedded||e.source!==parent||e.origin!==origin)return;
    const d=e.data;
    if(review){
      if(d?.version!==1)return;
      if(d.shHuman==='rehearse'&&!start(d.scenario))notify('error',{code:'rig-unavailable'});
      else if(d.shHuman==='audio')notify('audio',{enabled:await sound.enable(d.enabled===true)});
      else if(d.shHuman==='replay'&&replay())notify('replaying');
      else if(d.shHuman==='voice'){
        voiceEnabled=d.enabled===true&&!!window.speechSynthesis;
        if(!voiceEnabled)window.speechSynthesis?.cancel();
        notify('voice',{enabled:voiceEnabled});
      }
      return;
    }
    const delivery=messageForFixture(e,{parent,origin,matchId:fixture});
    if(delivery){acceptLive(delivery);return;}
    if(d?.version===1&&d.shHuman==='idle-score'&&d.fixture===fixture)badgeEl.textContent='SH HUMAN MODE • SCORE ONLY';
  });

  if(review)window.__shHumanReview=Object.freeze({start,replay,state:()=>({
    phase:director.phase,running,replaying,trace:provenance.slice(),rig:adapter()?.read(),score:{...CRK.score},
  })});
  if(review){
    Promise.resolve().then(()=>CRK.realPlayers?.({base:'/vendor/'})).then(()=>{
      assetsSettled=true;
      const kitted=!!(CRK.batterRig?.()?.kitted&&CRK.bowler?.rig?.kitted);
      notify('ready',{kitted});
      if(!kitted)notify('asset-fallback');
    },()=>{
      assetsSettled=true;notify('ready',{kitted:false});notify('asset-fallback');
    });
  }else if(embedded){
    notify('ready');parent.postMessage({shb3d:'ready'},origin);
  }
}
