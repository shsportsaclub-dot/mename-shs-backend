'use strict';
(()=>{
 const $=s=>document.querySelector(s),video=$('#video'),frame=$('#embed');
 let items=[],selected=null,hls=null,generation=0;
 const token=()=>{for(const key of ['sh.sess.v1','scoringheroes.v1']){try{const j=JSON.parse(localStorage.getItem(key)||'null');if(j?.tok)return j.tok}catch{}}return ''};
 function stop(){generation++;if(hls){hls.destroy();hls=null}video.pause();video.removeAttribute('src');video.load();frame.removeAttribute('src');video.hidden=true;frame.hidden=true;$('#placeholder').hidden=false;$('#retry').hidden=true}
 function state(message){$('#status').textContent=message}
 function choose(item){stop();selected=item;const gen=generation;$('#title').textContent=item.title;$('#source').textContent=item.source+' · '+item.matchId;state('Connecting to video…');const url=new URL(location.href);url.searchParams.set('matchId',item.matchId);history.replaceState(null,'',url);render();
  if(['embed','youtube','facebook'].includes(item.type)){frame.hidden=false;$('#placeholder').hidden=true;frame.src=item.url;state('External player opened · availability is reported by the provider');$('#retry').hidden=false;return}
  video.hidden=false;$('#placeholder').hidden=true;
  if(item.type==='mp4'||video.canPlayType('application/vnd.apple.mpegurl')){video.src=item.url;video.load()}
  else if(window.Hls?.isSupported()){hls=new Hls();hls.loadSource(item.url);hls.attachMedia(video);hls.on(Hls.Events.ERROR,(_,e)=>{if(gen===generation&&e.fatal){state('Video unavailable. Check the source or choose another stream.');$('#retry').hidden=false}})}
  else{state('HLS player unavailable in this browser.');$('#retry').hidden=false}
 }
 function render(){const q=$('#search').value.toLowerCase(),list=items.filter(x=>(x.title+' '+x.matchId).toLowerCase().includes(q));$('#feeds').replaceChildren();for(const item of list){const b=document.createElement('button');b.className='feed'+(selected?.id===item.id?' on':'');const title=document.createElement('strong');title.textContent=item.title;const detail=document.createElement('small');detail.textContent=item.matchId+' · '+item.type.toUpperCase();b.append(title,detail);b.onclick=()=>choose(item);$('#feeds').append(b)}$('#message').textContent=list.length?list.length+' connected source'+(list.length===1?'':'s'):'No external match streams connected for your account.'}
 async function load(){try{const tk=token(),r=await fetch('/api/external-watch',{cache:'no-store',headers:tk?{Authorization:'Bearer '+tk}:{},signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Streams unavailable');items=j.items||[];if(selected){const current=items.find(x=>x.id===selected.id);if(!current){stop();selected=null;state('This stream is no longer available for this account.')}else if(current.url!==selected.url)choose(current)}render();const matchId=new URLSearchParams(location.search).get('matchId');if(!selected&&matchId){const item=items.find(x=>x.matchId===matchId);if(item)choose(item)}}catch(e){$('#message').textContent='Could not load streams. '+e.message}}
 video.addEventListener('playing',()=>state('PLAYING · video received'));
 video.addEventListener('waiting',()=>{if(selected)state('Buffering…')});
 video.addEventListener('pause',()=>{if(selected)state('Paused')});
 video.addEventListener('error',()=>{if(selected){state('Video feed unavailable. Retry or choose another source.');$('#retry').hidden=false}});
 $('#retry').onclick=()=>selected&&choose(selected);$('#refresh').onclick=load;$('#search').oninput=render;
 const poll=setInterval(load,30000);window.addEventListener('pagehide',()=>{clearInterval(poll);stop()});load();
})();
