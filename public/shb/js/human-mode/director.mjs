export function createDirector({onCue=()=>{},onDone=()=>{},stepMs=1000/60}={}){
  if(typeof onCue!=='function'||typeof onDone!=='function'||!Number.isFinite(stepMs)||stepMs<=0)throw new TypeError('invalid director options');
  let active=null,zero=0,cursor=0,clock=0,phase='idle',sample=[],generation=0;
  const validateTime=t=>{if(!Number.isFinite(t))throw new TypeError('timestamp required');};
  function pulse(limit){
    const token=generation;
    while(active&&cursor<active.cues.length&&active.cues[cursor].atMs<=limit){
      const cue=active.cues[cursor++];
      sample.push(cue);phase=cue.phase;onCue(cue);
      if(generation!==token)return;
    }
    if(active&&limit>=active.durationMs){
      const finished=active;active=null;phase='done';onDone(finished);
    }
  }
  return {
    start(take,timestampMs){
      validateTime(timestampMs);
      if(!take||!Number.isFinite(take.durationMs)||take.durationMs<0||!Array.isArray(take.cues)||
        take.cues.some((cue,n)=>!cue||!Number.isFinite(cue.atMs)||cue.atMs<0||cue.atMs>take.durationMs||
          (n&&cue.atMs<take.cues[n-1].atMs)))throw new TypeError('invalid take');
      generation++;active=take;zero=timestampMs;clock=0;cursor=0;sample=[];phase='setup';pulse(0);
    },
    advance(timestampMs){
      validateTime(timestampMs);if(!active)return;
      const elapsed=Math.max(clock,timestampMs-zero);
      // Time is sampled on a fixed grid; an end tick may be fractional so the final cue is never deferred.
      const target=Math.min(active.durationMs,elapsed>=active.durationMs?active.durationMs:Math.floor(elapsed/stepMs)*stepMs);
      if(target<=clock)return;
      clock=target;pulse(target);
    },
    stop(){generation++;active=null;phase='idle';},
    get phase(){return phase;},get trace(){return sample.slice();}
  };
}
