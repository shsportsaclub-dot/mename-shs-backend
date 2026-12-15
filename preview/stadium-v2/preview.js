const frame=document.querySelector('iframe'),state=document.getElementById('state');
const balls=[...document.querySelectorAll('[data-ball]')], cameras=[...document.querySelectorAll('[data-cam]')];
const layouts={pitch:[[30,16,4],[0,0,-10.06]],field:[[68,61,72],[0,0,-10.06]]};
const label={1:'One run',2:'Two runs',3:'Three runs',4:'Four',6:'Six',W:'Bowled'};
let ready=false,pending=null;
const setBalls=enabled=>balls.forEach(b=>b.disabled=!enabled);
const post=msg=>frame.contentWindow.postMessage(msg,location.origin);
addEventListener('message',async e=>{
 if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.shb3d!=='ready'||ready)return;
 const api=frame.contentWindow.CRK;if(!api||!frame.contentDocument.body.textContent.includes('STADIUM V2')){state.textContent='Could not load the V2 movement engine.';return}
 try{await api.realPlayers({more:false,moc:false});}
 catch{state.textContent='Could not load the SH player models. Try reloading.';return}
 ready=true;state.textContent=api.batterRig()?.kitted?'Ready. Choose a sample delivery or camera.':'Ready with a fallback model. Choose a sample delivery or camera.';setBalls(true);cameras.forEach(b=>b.disabled=false);
});
for(const button of balls)button.addEventListener('click',()=>{
 if(!ready||pending)return;
 const k=button.dataset.ball;pending={k,t:performance.now(),active:false};setBalls(false);
 state.textContent=label[k]+' • rehearsal playing';
 post({shb3d:'ball',k,...(k==='W'?{how:'bowled'}:{})});
});
for(const button of cameras)button.addEventListener('click',()=>{
 if(!ready)return;
 const cam=button.dataset.cam,api=frame.contentWindow.CRK;
 if(!api.reviewCamera(cam)){if(cam==='auto')api.camModeSet('auto');else if(layouts[cam])api.aim(...layouts[cam]);}
 for(const item of cameras)item.setAttribute('aria-pressed',String(item===button));
});
setInterval(()=>{
 if(!pending)return;const phase=frame.contentWindow.CRK?.sim?.phase;
 if(phase&&phase!=='idle')pending.active=true;
 if((pending.active&&phase==='idle')||performance.now()-pending.t>50000){
  state.textContent=pending.active&&phase==='idle'?label[pending.k]+' • rehearsal finished.': 'Rehearsal timed out. Try reloading.';
  pending=null;setBalls(true);
 }
},150);
setTimeout(()=>{if(!ready&&/Loading/.test(state.textContent))state.textContent='Still loading. If 3D does not appear, reload with WebGL enabled.'},30000);
