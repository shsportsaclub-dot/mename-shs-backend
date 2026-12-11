'use strict';
(()=>{
 const $=s=>document.querySelector(s),video=$('#video'),frame=$('#embed');
 let items=[],selected=null,hls=null,generation=0,retryTimer=null,watchdog=null,stallTimer=null,retryCount=0,lastProgress=0,lastTime=-1,recovering=false;
 const token=()=>{for(const key of ['sh.sess.v1','scoringheroes.v1']){try{const j=JSON.parse(localStorage.getItem(key)||'null');if(j?.tok)return j.tok}catch{}}return ''};
 function clearTimers(){clearTimeout(retryTimer);clearTimeout(stallTimer);clearInterval(watchdog);retryTimer=stallTimer=watchdog=null}
 function stop(){generation++;selected=null;clearTimers();recovering=false;retryCount=0;if(hls){hls.destroy();hls=null}video.pause();video.removeAttribute('src');video.load();frame.removeAttribute('src');video.hidden=true;frame.hidden=true;$('#placeholder').hidden=false;$('#retry').hidden=true}
 function state(message){$('#status').textContent=message}
 function playIfAllowed(gen){if(gen!==generation||!selected||video.hidden)return;const p=video.play();if(p&&p.catch)p.catch(()=>state('Ready · tap Play to start on this device'))}
 function startWatchdog(gen){clearInterval(watchdog);lastProgress=Date.now();lastTime=video.currentTime||0;watchdog=setInterval(()=>{if(gen!==generation||!selected||video.hidden||video.paused||document.hidden)return;const now=Date.now(),t=video.currentTime||0;if(t>lastTime+.15){lastTime=t;lastProgress=now;return}if(now-lastProgress>16000&&!recovering){recover('Playback stopped progressing',gen)}},4000)}
 function scheduleReload(reason,gen){if(gen!==generation||!selected)return;clearTimeout(retryTimer);retryCount++;const wait=Math.min(20000,1000*Math.pow(2,Math.min(retryCount-1,4)));state(reason+' · reconnecting in '+Math.ceil(wait/1000)+'s');$('#retry').hidden=false;retryTimer=setTimeout(()=>{if(gen!==generation||!selected)return;const item=selected;const current=video.currentTime||0;if(hls){hls.destroy();hls=null}video.pause();video.removeAttribute('src');video.load();attach(item,gen,current)},wait)}
 function recover(reason,gen){if(gen!==generation||!selected||recovering)return;recovering=true;state(reason+' · recovering…');if(hls){try{if(video.error)hls.recoverMediaError();else hls.startLoad(-1);setTimeout(()=>{if(gen===generation){recovering=false;if(video.readyState>=2)state('Connected · waiting for playback')}} ,3500);return}catch(e){}}recovering=false;scheduleReload(reason,gen)}
 function attach(item,gen,resumeAt){if(gen!==generation||!selected)return;const url=item.url;state('Connecting to video…');
  if(item.type==='embed'||item.type==='youtube'||item.type==='facebook'){frame.hidden=false;$('#placeholder').hidden=true;frame.src=url;state('External player opened · provider controls playback');$('#retry').hidden=false;return}
  video.hidden=false;$('#placeholder').hidden=true;
  const nativeHls=video.canPlayType('application/vnd.apple.mpegurl')||video.canPlayType('application/x-mpegURL');
  const restore=()=>{if(gen!==generation)return;if(resumeAt>0&&Number.isFinite(resumeAt)){try{video.currentTime=resumeAt}catch(e){}}playIfAllowed(gen)};
  if(item.type==='mp4'||nativeHls){video.src=url;video.load();video.addEventListener('loadedmetadata',restore,{once:true})}
  else if(window.Hls?.isSupported()){
   hls=new Hls({enableWorker:true,lowLatencyMode:false,maxBufferLength:30,backBufferLength:30,manifestLoadingTimeOut:20000,manifestLoadingMaxRetry:6,manifestLoadingRetryDelay:1000,levelLoadingTimeOut:20000,levelLoadingMaxRetry:6,levelLoadingRetryDelay:1000,fragLoadingTimeOut:30000,fragLoadingMaxRetry:8,fragLoadingRetryDelay:1000,nudgeOffset:0.2,nudgeMaxRetry:5});
   hls.loadSource(url);hls.attachMedia(video);
   hls.on(Hls.Events.MANIFEST_PARSED,()=>{if(gen===generation){restore();startWatchdog(gen)}});
   hls.on(Hls.Events.ERROR,(_,e)=>{if(gen!==generation)return;if(e.fatal){if(e.type===Hls.ErrorTypes.NETWORK_ERROR){try{hls.startLoad();setTimeout(()=>{if(gen===generation&&video.readyState<2)scheduleReload('Network error',gen)},7000)}catch(x){scheduleReload('Network error',gen)}}else if(e.type===Hls.ErrorTypes.MEDIA_ERROR){try{hls.recoverMediaError();setTimeout(()=>{if(gen===generation&&video.error)scheduleReload('Media decode error',gen)},5000)}catch(x){scheduleReload('Media error',gen)}}else scheduleReload('Fatal stream error',gen)}else if(e.details===Hls.ErrorDetails.BUFFER_STALLED_ERROR){if(!stallTimer)stallTimer=setTimeout(()=>{stallTimer=null;if(gen===generation)recover('Stream buffer stalled',gen)},12000)}});
  }else{state('This browser cannot play this HLS stream. Try the Scoring Heroes app or another browser.');$('#retry').hidden=false;return}
  startWatchdog(gen);
 }
 function choose(item){stop();selected=item;const gen=generation;$('#title').textContent=item.title;$('#source').textContent=item.source+' · '+item.matchId;state('Connecting to video…');const url=new URL(location.href);url.searchParams.set('matchId',item.matchId);history.replaceState(null,'',url);render();retryCount=0;attach(item,gen,0)}
 function render(){const q=$('#search').value.toLowerCase(),list=items.filter(x=>(x.title+' '+x.matchId).toLowerCase().includes(q));$('#feeds').replaceChildren();for(const item of list){const b=document.createElement('button');b.className='feed'+(selected?.id===item.id?' on':'');const title=document.createElement('strong');title.textContent=item.title;const detail=document.createElement('small');detail.textContent=item.matchId+' · '+item.type.toUpperCase();b.append(title,detail);b.onclick=()=>choose(item);$('#feeds').append(b)}$('#message').textContent=list.length?list.length+' connected source'+(list.length===1?'':'s'):'No external match streams connected for your account.'}
 let loading=false;
 async function load(){if(loading)return;loading=true;try{const tk=token(),r=await fetch('/api/external-watch',{cache:'no-store',headers:tk?{Authorization:'Bearer '+tk}:{},signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Streams unavailable');items=j.items||[];if(selected){const current=items.find(x=>x.id===selected.id);if(!current){stop();selected=null;state('This stream is no longer available for this account.')}else if(current.url!==selected.url)choose(current)}render();const matchId=new URLSearchParams(location.search).get('matchId');if(!selected&&matchId){const item=items.find(x=>x.matchId===matchId)||items.find(x=>x.matchId==='w'+matchId);if(item)choose(item);else state('No live video is connected for this match.')}}catch(e){$('#message').textContent='Could not load streams. '+e.message}finally{loading=false}}
 video.addEventListener('playing',()=>{retryCount=0;recovering=false;lastProgress=Date.now();lastTime=video.currentTime||0;state('PLAYING · live video received');$('#retry').hidden=true});
 video.addEventListener('timeupdate',()=>{lastProgress=Date.now();lastTime=video.currentTime||0;});
 video.addEventListener('waiting',()=>{if(selected){state('Buffering…');clearTimeout(stallTimer);const gen=generation;stallTimer=setTimeout(()=>{stallTimer=null;if(gen===generation)recover('Long buffering',gen)},12000)}});
 video.addEventListener('stalled',()=>{if(selected){const gen=generation;clearTimeout(stallTimer);stallTimer=setTimeout(()=>{stallTimer=null;if(gen===generation)recover('Stream stalled',gen)},12000)}});
 video.addEventListener('pause',()=>{if(selected&&video.ended===false)state('Paused')});
 video.addEventListener('error',()=>{if(selected){const gen=generation;state('Video error · attempting to reconnect');scheduleReload('Video feed error',gen)}});
 $('#retry').onclick=()=>{if(!selected)return;const gen=generation;if(frame.hidden){clearTimers();retryCount=0;recover('Manual retry',gen)}else{frame.src=selected.url;state('External player reloaded')}};
 $('#refresh').onclick=load;$('#search').oninput=render;
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&selected&&!video.hidden&&!video.paused){if(video.readyState<2)recover('Resuming after app switch',generation);else if(hls)try{hls.startLoad()}catch(e){}}});
 const poll=setInterval(load,30000);window.addEventListener('pagehide',()=>{clearInterval(poll);stop()});load();
})();
