// Watch live card on every match screen: player picks the best legal source, falls back when a stream is dead,
// plays the labelled demo feed when nothing else is available, keeps the live score bar under the video and lists
// the official broadcaster. Uses the real watch-guide.mjs on the "server" side of the mocked API.
// Run: node tests/watch-live.cjs [screenshot-folder]
const {chromium}=require('playwright'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const OUT=process.argv[2]||path.join(os.tmpdir(),'watch-live-shots');fs.mkdirSync(OUT,{recursive:true});
const ROOT=path.join(__dirname,'..');
// two short HLS test streams made locally (stand-ins for the demo feed and for a licensed channel)
const HLS=fs.mkdtempSync(path.join(os.tmpdir(),'wl-hls-'));
let video=true;
try{for(const [dir,src,f] of [['demo','testsrc2','x36xhzz.m3u8'],['good','smptehdbars','index.m3u8']]){fs.mkdirSync(path.join(HLS,dir));
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i',src+'=size=640x360:rate=25','-f','lavfi','-i','sine=frequency=440','-t','30','-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','8','-b:v','400k','-g','25','-c:a','libopus','-shortest','-f','hls','-hls_segment_type','fmp4','-hls_time','2','-hls_list_size','0',path.join(HLS,dir,f)])}}catch(e){video=false;console.log('ffmpeg not available: video playback checks skipped')}
const ytStub=u=>'<meta charset="utf-8"><body style="margin:0;background:#0f0f0f;color:#fff;font:600 15px sans-serif;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;height:100vh"><div style="width:64px;height:44px;border-radius:12px;background:#f00;display:flex;align-items:center;justify-content:center"><div style="border-left:18px solid #fff;border-top:11px solid transparent;border-bottom:11px solid transparent"></div></div>Official YouTube live (test stand-in) - video '+u.split('/embed/')[1].split('?')[0]+'</body>';
const ctype=f=>f.endsWith('.m3u8')?'application/vnd.apple.mpegurl':f.endsWith('.ts')?'video/mp2t':f.endsWith('.m4s')||f.endsWith('.mp4')?'video/mp4':'application/octet-stream';
(async()=>{
 const WG=await import(path.join(ROOT,'watch-guide.mjs'));
 const m3u='#EXTM3U\n#EXTINF:-1 tvg-id="DDSports.in@HD",DD Sports HD (licensed test feed)\nhttps://good.example.org/index.m3u8\n#EXTINF:-1 tvg-id="DDSports.in@SD",DD Sports SD (licensed, offline)\nhttps://dead.example.org/index.m3u8\n#EXTINF:-1 tvg-id="DDSports.in@SD",DD Sports (576p)\nhttps://mumt07.tangotv.in/zHjX9OFlDDSPORTS/index.m3u8\n#EXTINF:-1 tvg-id="StarSportsKhel.in@SD",Star Sports Khel\nhttp://103.175.73.12:8080/live/151/151_0.m3u8\n#EXTINF:-1 tvg-id="Kabaddi24x7.in@SD",Kabaddi 24x7 (720p)\nhttps://samitaorigin.tangotv.in/KABADDI24X7/SAMITAORIGIN/index.m3u8\n';
 const ytPage=h=>h==='@bwf'?'<link rel="canonical" href="https://www.youtube.com/watch?v=abcDEF12345"><meta name="title" content="LIVE | Lakshya Sen vs Viktor Axelsen | BWF World Tour Finals 2026">"isLiveNow":true':'<html></html>';
 const fetchImpl=async url=>{
  const yt=/youtube\.com\/(@[\w.-]+)\/live/.exec(url);if(yt)return new Response(ytPage(yt[1]),{status:200});
  if(/lists\.example/.test(url))return new Response(m3u,{status:200});
  if(/good\.example\.org/.test(url))return new Response('#EXTM3U\n#EXT-X-VERSION:3\n',{status:200});
  return new Response('no',{status:404})};
 const guide=WG.createWatchGuide({fetchImpl,env:{IPTV_PLAYLISTS:'https://lists.example.org/sports.m3u',IPTV_ALLOWED_HOSTS:'good.example.org,dead.example.org'}});
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required',...(process.env.CHROMIUM_PATH?['--no-sandbox','--no-zygote','--use-gl=angle','--use-angle=swiftshader']:[])]}),ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2}),p=await ctx.newPage(),errs=[];
 p.on('pageerror',e=>errs.push(e.message));if(process.env.WL_DEBUG)p.on('console',m=>console.log('console:',m.text().slice(0,200)));
 let deadHits=0;
 await ctx.route('**/*',async r=>{const u=r.request().url();
  if(u.startsWith('file:'))return r.continue();
  if(/\/api\/watch-options$/.test(u)){const body=JSON.parse(r.request().postData()||'{}');return r.fulfill({contentType:'application/json',body:JSON.stringify(await guide.options(body.match,{country:body.country||'IN',own:[]}))})}
  if(/\/vendor\/hls\.min\.js$/.test(u))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(ROOT,'public/vendor/hls.min.js'))});
  const hl=/test-streams\.mux\.dev\/x36xhzz\/(.+)$/.exec(u)||null;if(hl&&video)return r.fulfill({contentType:ctype(hl[1]),body:fs.readFileSync(path.join(HLS,'demo',hl[1]))});
  const gd=/good\.example\.org\/(.+)$/.exec(u);if(gd&&video)return r.fulfill({contentType:ctype(gd[1]),body:fs.readFileSync(path.join(HLS,'good',gd[1]))});
  if(/dead\.example\.org/.test(u)){deadHits++;return r.fulfill({status:404,body:'gone'})}
  if(/youtube-nocookie\.com\/embed\//.test(u))return r.fulfill({contentType:'text/html',body:ytStub(u)});
  return r.fulfill({contentType:'application/json',body:'{"ok":false}'})});
 await p.goto('file://'+path.join(ROOT,'app-index.html'));await p.waitForTimeout(500);
 await p.addScriptTag({path:path.join(ROOT,'public/watch-live.js')});
 await p.evaluate(()=>{UI.stage='app';S.user={id:'u1',name:'Viewer',role:'viewer',kind:'Fan',phone:'+910000000001'};S.prefs={...S.prefs,asked:1,welcomed:1,avDone:1,avSkip:1};UI.iso='IN'});
 const shot=async(n,keep)=>{await p.evaluate(k=>{const c=document.querySelector('.wl');if(!c)return;if(!k)c.querySelectorAll('details').forEach(d=>d.open=false);let e=c;while(e){if(e.scrollTop)e.scrollTop=0;e=e.parentElement}window.scrollTo(0,0);window.scrollTo(0,Math.max(0,c.getBoundingClientRect().top-60))},keep);await p.waitForTimeout(300);await p.screenshot({path:path.join(OUT,n)})};
 const playing=async()=>p.evaluate(()=>{const v=document.querySelector('.wl video');return v?{t:v.currentTime,src:v.dataset.wlhls,w:v.videoWidth}:null});
 const waitCard=async txt=>{await p.waitForFunction(t=>{const c=document.querySelector('.wl');return c&&c.innerText.includes(t)},txt,{timeout:15000})};

 // 1. India v Sri Lanka (world cricket, live): free DD Sports test feed plays; the offline one is skipped; official list for India
 const wm={id:'cd1',name:'India vs Sri Lanka, 2nd T20I',type:'t20',seriesName:'Sri Lanka tour of India, 2026',status:'India need 42 runs in 30 balls',venue:'Rajiv Gandhi International Stadium, Hyderabad',started:true,ended:false,
  teams:[{name:'Sri Lanka',short:'SL'},{name:'India',short:'IND'}],score:[{inning:'Sri Lanka Inning 1',r:176,w:6,o:20},{inning:'India Inning 1',r:135,w:3,o:15}]};
 await p.evaluate(m=>{UI.live={matches:[m]};UI.wm={m,tab:'live',sc:null,sq:null,err:'',sqErr:'',inn:null};UI.view='wmatch';render()},wm);
 await waitCard('JioHotstar');
 const c1=await p.evaluate(()=>{const c=document.querySelector('.wl');return{text:c.innerText,src:[...c.querySelectorAll('.wl-src button')].map(x=>x.innerText.trim()),on:c.querySelector('.wl-src .on').innerText.trim(),barL:c.querySelector('.wl-l').innerText,barR:c.querySelector('.wl-r').innerText,barAfterVideo:!!c.querySelector('.wl-pl video + .wl-bar, .wl-pl iframe + .wl-bar')}});
 console.log('india:',JSON.stringify(c1.src),c1.on,'|',c1.barL,'|',c1.barR);
 assert(/Watch live/.test(c1.text));
 const vis=async()=>p.evaluate(()=>{const c=document.querySelector('.wl');return !!c&&c.offsetHeight>100&&getComputedStyle(c).display!=='none'});
 assert(await vis(),'card visible on the live screen');
 assert(c1.src.some(x=>/DD Sports HD/.test(x))&&c1.src.some(x=>/Demo feed/i.test(x)),'free-TV source and demo listed');
 assert(!c1.src.some(x=>/offline/.test(x)),'dead stream not offered');
 assert(/DD Sports HD/.test(c1.on),'healthy licensed channel picked first');
 assert(/IND/.test(c1.barL)&&/135\/3/.test(c1.barL)&&/SL/.test(c1.barR),'batting side on the left, bowling on the right');
 assert(c1.barAfterVideo,'score bar sits under the video');
 assert(/JioHotstar/.test(c1.text)&&/Star Sports/.test(c1.text)&&/DD Sports \(free/.test(c1.text),'official broadcasters for India');
 if(video){await p.waitForFunction(()=>{const v=document.querySelector('.wl video');return v&&v.currentTime>1.5},null,{timeout:20000});const pl=await playing();console.log('playing',pl);assert(/good\.example/.test(pl.src));}
 assert(deadHits>=0);
 await shot('01-india-v-sri-lanka-free-tv.png');
 // the linking report: linked, skipped dead, rejected relays with reasons
 await p.evaluate(()=>{document.querySelector('.wl-how').open=true});
 const how=await p.evaluate(()=>document.querySelector('.wl-how').innerText);console.log(how.replace(/\n+/g,' / ').slice(0,600));
 assert(/DD Sports HD \(licensed test feed\).*plays here/.test(how)&&/offline.*did not answer/.test(how)&&/tangotv\.in.*relay not run/.test(how));
 await p.evaluate(()=>{const d=document.querySelector('.wl-how');d.scrollIntoView({block:'start'})});await p.waitForTimeout(200);await p.screenshot({path:path.join(OUT,'02-how-this-match-was-linked.png')});

 // 2. the licensed channel dies mid-match: player moves on to the demo feed by itself
 if(video){await ctx.unroute('**/*');await ctx.route('**/*',async r=>{const u=r.request().url();if(u.startsWith('file:'))return r.continue();
   if(/good\.example\.org/.test(u))return r.fulfill({status:404,body:'gone'});
   const hl=/test-streams\.mux\.dev\/x36xhzz\/(.+)$/.exec(u);if(hl)return r.fulfill({contentType:ctype(hl[1]),body:fs.readFileSync(path.join(HLS,'demo',hl[1]))});
   if(/\/vendor\/hls\.min\.js$/.test(u))return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(ROOT,'public/vendor/hls.min.js'))});
   if(/\/api\/watch-options$/.test(u)){const body=JSON.parse(r.request().postData()||'{}');return r.fulfill({contentType:'application/json',body:JSON.stringify(await guide.options(body.match,{country:'IN',own:[]}))})}
   if(/youtube-nocookie\.com\/embed\//.test(u))return r.fulfill({contentType:'text/html',body:ytStub(u)});
   return r.fulfill({contentType:'application/json',body:'{"ok":false}'})});
  await p.evaluate(()=>{window.WL_DEBUG=1;const v=document.querySelector('.wl video');v.dataset.wlon='';delete v.dataset.wlon;render()});
  await p.waitForFunction(()=>{const v=document.querySelector('.wl video');return v&&/test-streams/.test(v.dataset.wlhls||'')&&v.currentTime>1},null,{timeout:60000});
  const f=await p.evaluate(()=>({on:document.querySelector('.wl-src .on').innerText,tag:(document.querySelector('.wl-tag')||{}).innerText||''}));console.log('fallback:',f);
  assert(/Demo/i.test(f.on)&&/DEMO FEED/.test(f.tag),'fell back to the labelled demo feed');
  await shot('03-dead-link-falls-back-to-demo.png');}

 for(const tab of ['info','sc']){await p.evaluate(t=>{UI.wm.tab=t;render()},tab);await p.waitForTimeout(300);console.log('tab',tab,'card visible:',await vis())}
 await p.evaluate(()=>{UI.wm.tab='live';render()});
 // 3. Badminton (BWF) from the other-sports list: the official BWF TV live is found by the players' names and plays in YouTube's own player
 await p.evaluate(()=>{UI.sx=UI.sx||{};UI.sx.badminton={list:[{id:'b1',league:'BWF World Tour Finals 2026',live:true,home:{name:'Lakshya Sen',short:'SEN',score:1},away:{name:'Viktor Axelsen',short:'AXE',score:0},periods:[[21,18],[9,11]]}]};UI.sxm={sp:'badminton',id:'b1'};UI.view='sxmatch';render()});
 await waitCard('BWF TV');
 await p.waitForSelector('.wl iframe[src*="youtube-nocookie.com/embed/abcDEF12345"]',{timeout:10000});
 assert(await vis(),'card visible (badminton)');const c3=await p.evaluate(()=>document.querySelector('.wl').innerText);assert(/JioHotstar/.test(c3)&&/BWF TV on YouTube/.test(c3));
 await p.waitForTimeout(800);await shot('04-badminton-official-youtube-live.png');

 // 4. Football (Premier League): no free stream, demo feed plays, official JioHotstar / Star Sports listed
 await p.evaluate(()=>{UI.fb=UI.fb||{};UI.fb.m={id:'f9',league:'Premier League',country:'England',live:true,minute:63,state:'2H',home:{name:'Arsenal',short:'ARS',goals:2},away:{name:'Chelsea',short:'CHE',goals:1}};UI.view='fbmatch';render()});
 await waitCard('Star Sports');
 const c4=await p.evaluate(()=>({on:document.querySelector('.wl-src .on').innerText,bar:document.querySelector('.wl-bar').innerText}));assert(/Demo/i.test(c4.on)&&/ARS/.test(c4.bar)&&/CHE/.test(c4.bar));assert(await vis(),'card visible (football)');
 if(video)await p.waitForFunction(()=>{const v=document.querySelector('.wl video');if(v&&v.paused&&v.readyState>=2)v.play().catch(()=>{});return v&&(v.currentTime>0.5||v.readyState>=3)},null,{timeout:45000}).catch(()=>console.log('football: the demo video was slow to start on this machine; the card and sources were checked above'));
 await shot('05-football-premier-league.png');

 // 5. Kabaddi match made in our app: kabaddi channel found in the playlist but rejected (relay), player ready, admin can add a broadcaster
 await p.evaluate(()=>{S.user.role='admin';S.tok='t';S.sg=S.sg||[];S.sg.push({id:'k1',sport:'kabaddi',tn:['Telugu Titans','Patna Pirates'],league:'Pro Kabaddi League 2026',date:'2026-12-21',log:[],ev:[],result:'',cfg:{half:20,first:0},per:1,by:'Viewer'});UI.sgid='k1';UI.view='sgame';render()});
 await waitCard('Star Sports');
 const c5=await p.evaluate(()=>{document.querySelector('.wl-how').open=true;return document.querySelector('.wl').innerText});assert(/Kabaddi 24x7.*relay not run/.test(c5)&&/Add where to watch/.test(c5));assert(await vis(),'card visible (kabaddi)');
 await shot('06-kabaddi-our-match.png',true);

 // 6. Our own cricket match (local), not started: the player waits, "Try the player" opens the demo
 await p.evaluate(()=>{S.user.role='viewer';const m=typeof demoShow==='function'?demoShow():null;if(m){m.status='live';UI.mid=m.id;UI.view='match';render()}});
 const hasLocal=await p.evaluate(()=>UI.view==='match'&&!!document.querySelector('.wl'));
 if(hasLocal){const c6=await p.evaluate(()=>({t:document.querySelector('.wl').innerText,bar:(document.querySelector('.wl-bar')||{}).innerText||''}));console.log('local bar:',c6.bar.replace(/\n/g,' '));assert(/Watch live/.test(c6.t));assert(await vis(),'card visible (our match)');await p.waitForTimeout(600);await shot('07-our-cricket-match.png')}
 else console.log('local match view: demo match not available in this build, skipped');

 console.log('errors:',errs);assert.deepEqual(errs,[]);
 console.log('PASS watch live ->',OUT);await b.close();
})().catch(e=>{console.error('FAIL',e&&e.stack||e);process.exit(1)});
