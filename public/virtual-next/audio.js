
const phaseLabels = new Map([
  ['tea','Tea break.'], ['lunch','Lunch break.'], ['drinks','Drinks break.'],
  ['innings-break','Innings break.'], ['stumps','Stumps. Play has ended for the day.'],
  ['day-close','Stumps. Play has ended for the day.'], ['resumed','Play resumes.'],
  ['play-resumes','Play resumes.'], ['resume','Play resumes.'], ['rain-delay','Rain delay.'], ['rain','Rain delay.'],
  ['bad-light','Play is suspended due to bad light.'], ['delay','Play is delayed.'],
  ['result','Match complete.'], ['finished','Match complete.'], ['complete','Match complete.'],
  ['abandoned','Match abandoned.'], ['no-result','No result.'], ['draw','The match is drawn.'],
  ['tie','The match is tied.'],
]);
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_]+/g,'-') : '';
const name = value => typeof value === 'string' ? value.replace(/[^\p{L}\p{M}\p{N} .’'-]/gu,'').replace(/\s+/g,' ').trim().slice(0,72) : '';
const word = n => ['zero','one','two','three','four','five','six','seven','eight','nine','ten'][n] ?? String(n);
const runsText = n => word(n)+(n===1 ? ' run' : ' runs');
const runCount = value => {
  if (!(typeof value === 'number' || (typeof value === 'string' && /^\d{1,2}$/.test(value)))) return null;
  const n = Number(value);
  return Number.isSafeInteger(n)&&n>=0&&n<=30 ? n : null;
};
function kindOf(event) {
  const k = normalize(event.kind);
  return ({'4':'four','boundary-four':'four','6':'six','boundary-six':'six','out':'wicket',
    'wd':'wide','wides':'wide','nb':'no-ball','noball':'no-ball','no-balls':'no-ball',
    'dot-ball':'dot','bye':'byes','leg-bye':'leg-byes','legbye':'leg-byes'})[k] || k;
}
export function commentaryLine(event={}) {
  if (!event || typeof event !== 'object') return '';
  const phase=normalize(event.phase);
  if (phaseLabels.has(phase)) return phaseLabels.get(phase);
  if (phase && phase!=='delivery' && phase!=='ball') return '';
  const b=name(event.batter), bowler=name(event.bowler), keeper=name(event.keeper), fielder=name(event.fielder);
  const k=kindOf(event), n=runCount(event.runs);
  if (k==='wicket') {
    const who=b || 'The batter';
    switch(normalize(event.dismissal)) {
      case 'caught': return who+' is out, caught'+(fielder?' by '+fielder:'')+'.';
      case 'caught-behind': return who+' is out, caught behind'+(keeper?' by '+keeper:'')+'.';
      case 'caught-and-bowled': return who+' is out, caught and bowled'+(bowler?' by '+bowler:'')+'.';
      case 'stumped': return who+' is out, stumped'+(keeper?' by '+keeper:'')+'.';
      case 'bowled': return who+' is out, bowled'+(bowler?' by '+bowler:'')+'.';
      case 'lbw': return who+' is out, leg before wicket.';
      case 'run-out': case 'runout': return who+' is run out.';
      case 'hit-wicket': return who+' is out, hit wicket.';
      default: return who+' is out.';
    }
  }
  if (k==='four' || k==='six') return (b ? b+' scores ' : '')+(k==='four' ? 'four' : 'six')+(b || k==='six' ? '.' : ' runs.');
  if (k==='wide') return 'Wide ball.';
  if (k==='no-ball') return 'No ball.';
  if (k==='byes') return (n ? word(n)+' ' : '')+(n===1?'bye.':'byes.');
  if (k==='leg-byes') return (n ? word(n)+' ' : '')+(n===1?'leg bye.':'leg byes.');
  if (k==='dot' || n===0) return bowler && b ? bowler+' to '+b+'. No run.' : 'No run.';
  if (n!==null) return word(n).replace(/^./, c=>c.toUpperCase())+runsText(n).slice(word(n).length)+(b?' to '+b:'')+'.';
  return '';
}

// Procedural stadium murmur: a seamless noise loop, filtered and gently modulated.
// Draws no animation frames and fetches no audio.
function makeCrowd(Ctx,level) {
  const ctx=new Ctx();
  try {
    const sampleRate=ctx.sampleRate;
    const buf=ctx.createBuffer(1,sampleRate*3,sampleRate), wave=buf.getChannelData(0);
    let smooth=0;
    for(let i=0;i<wave.length;i++){
      smooth=.82*smooth+.18*(Math.random()*2-1);
      const t=i/sampleRate;
      const envelope=.64+.22*Math.sin(t*Math.PI*2/3)+.08*Math.sin(t*Math.PI*4/3);
      const edge=Math.min(1,i/200,(wave.length-i-1)/200);
      wave[i]=smooth*envelope*edge;
    }
    const source=ctx.createBufferSource(); source.buffer=buf; source.loop=true;
    const body=ctx.createBiquadFilter(); body.type='bandpass'; body.frequency.value=610; body.Q.value=.48;
    const cheer=ctx.createBiquadFilter(); cheer.type='bandpass'; cheer.frequency.value=1030; cheer.Q.value=.67;
    const ambient=ctx.createGain(); ambient.gain.value=.11;
    const reaction=ctx.createGain(); reaction.gain.value=0;
    const output=ctx.createGain(); output.gain.value=level;
    source.connect(body); body.connect(ambient); ambient.connect(output);
    source.connect(cheer); cheer.connect(reaction); reaction.connect(output);
    output.connect(ctx.destination); source.start();
    return {ctx,source,ambient:ambient.gain,reaction:reaction.gain};
  } catch(error) {
    try {Promise.resolve(ctx.close()).catch(()=>{});} catch {}
    throw error;
  }
}
function gainTo(param,value,t,time=.16) {
  param.cancelScheduledValues(t);
  param.setTargetAtTime(value,t,time);
}

export function createMatchAudio(options={}) {
  const speech=options.speech ?? globalThis.speechSynthesis;
  const U=options.SpeechUtterance ?? globalThis.SpeechSynthesisUtterance;
  const Ctx=options.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const level=Number.isFinite(options.volume) ? Math.max(0,Math.min(.7,options.volume)) : .37;
  const seen=new Map();
  let crowd, active=false, disposed=false, generation=0, lastPhase='', paused=false;
  let speaking=null, pending=null, speechTimeout=null;
  function clearSpeaking() {
    pending=null;
    if (speechTimeout!==null) {clearTimeout(speechTimeout); speechTimeout=null;}
    if (!speaking) return;
    speaking=null;
    try {speech?.cancel();} catch {}
  }
  function say(line, priority, id) {
    if (!active || !speech || typeof U!=='function') return;
    let voice;
    try {voice=speech.getVoices().filter(v=>v.localService===true && /^en(?:[-_]|$)/i.test(v.lang))
      .sort((a,b)=>Number(/^en[-_]IN$/i.test(b.lang))-Number(/^en[-_]IN$/i.test(a.lang)))[0];}
    catch {return;}
    if (!voice) return;
    if (speaking && priority>0) {
      if(pending && pending.id!==id && pending.priority>priority) return;
      if(pending && pending.id===id) pending=null;
      const previous=speaking;
      speaking=null;
      if(speechTimeout!==null){clearTimeout(speechTimeout);speechTimeout=null;}
      try {speech.cancel();} catch {speaking=previous; return;}
      pending=null;
    } else if (speaking) {pending={line,priority,id}; return;}
    try {
      const u=new U(line); u.voice=voice; u.lang=voice.lang; u.rate=.94; u.volume=.88;
      const finish=()=>{
        if (speaking!==u) return;
        speaking=null;
        if(speechTimeout!==null){clearTimeout(speechTimeout); speechTimeout=null;}
        const next=pending; pending=null;
        if (next) say(next.line,next.priority,next.id);
      };
      u.onend=finish; u.onerror=finish;
      speaking=u;
      speechTimeout=setTimeout(()=>{
        if(speaking!==u) return;
        clearSpeaking();
      },7500);
      speechTimeout?.unref?.();
      speech.speak(u);
    } catch {clearSpeaking();}
  }
  function updateCrowd(phase,k,corrected) {
    if(!active || !crowd)return;
    const {ctx,ambient,reaction}=crowd, t=ctx.currentTime;
    if(phase) {
      gainTo(ambient,paused ? .046 : .11,t);
      gainTo(reaction,0,t);
      return;
    }
    const amount=corrected?0:({four:.39,six:.59,wicket:.50})[k];
    if(!amount) return;
    reaction.cancelScheduledValues(t);
    reaction.setTargetAtTime(amount,t+.16,.26);
    reaction.setTargetAtTime(0,t+(k==='six'?1.70:1.12),.43);
  }
  async function start() {
    if(disposed)return false;
    const attempt=++generation;
    active=true;
    try {
      if(!crowd && typeof Ctx==='function') crowd=makeCrowd(Ctx,level);
      if(crowd) {
        gainTo(crowd.ambient,paused ? .046 : .11,crowd.ctx.currentTime);
        if (crowd.ctx.state!=='running') await crowd.ctx.resume();
      }
    } catch {} // Speech and display are independent of WebAudio availability.
    return !disposed && active && attempt===generation;
  }
  function releaseCrowd() {
    if(!crowd)return;
    const {ctx,source}=crowd;
    crowd=null;
    try {source.stop();} catch {}
    try {Promise.resolve(ctx.close()).catch(()=>{});} catch {}
  }
  function stop() {
    ++generation;
    active=false;
    clearSpeaking();
    releaseCrowd();
  }
  function announce(event={}) {
    const line=commentaryLine(event);
    if(!line || disposed || event?.verified===false)return '';
    const state=normalize(event.phase);
    const phase=phaseLabels.has(state) ? phaseLabels.get(state) : '';
    const id=event.id==null?'':String(event.id);
    const revision=typeof event.revision==='number' && Number.isFinite(event.revision) ? event.revision :
      typeof event.revision==='string' && /^\d+$/.test(event.revision) ? Number(event.revision) : null;
    const prior=id ? seen.get(id):null;
    if(prior && ((prior.revision!==null && revision!==null && revision<=prior.revision) || prior.line===line)) {
      if(revision!==null && (prior.revision===null || revision>prior.revision)) prior.revision=revision;
      return prior.line;
    }
    if(id) {
      seen.delete(id);
      seen.set(id,{revision,line});
      if(seen.size>768) seen.delete(seen.keys().next().value);
    }
    if(phase) {
      if(phase===lastPhase)return line;
      lastPhase=phase;
      paused=phase!==phaseLabels.get('resumed');
    } else if(!paused) lastPhase='';
    const corrected=Boolean(prior && !phase);
    const k=kindOf(event);
    if(!phase && paused) return line; // An explicit resume is required.
    try {updateCrowd(phase,k,corrected);} catch {}
    const spoken=corrected?'Correction: '+line:line;
    say(spoken,phase?3:corrected?2:(k==='six'||k==='wicket'||k==='four'?1:0),id);
    return spoken;
  }
  function dispose() {
    stop();
    disposed=true;
    seen.clear();
  }
  return {start,stop,announce,dispose};
}
