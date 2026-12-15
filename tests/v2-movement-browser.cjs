const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const project=path.resolve(__dirname,'..'),fallback=process.env.SH_BASE_PUBLIC,three=process.env.SH_THREE_DIST,out=process.env.SH_V2_FRAMES;
const versions=(process.env.SH_VERSIONS||'v2,v1').split(',');
const root='http://127.0.0.1:18772', cdn='https://unpkg.com/three@0.169.0/';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const summaries=[];
  for(const version of versions){
   const p=await b.newPage({viewport:{width:696,height:420}}), errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)}); p.on('requestfailed',r=>{if(r.resourceType()==='script')console.error('SCRIPT',r.url(),r.failure())});
   await p.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};let n=371;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
   await p.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.href.startsWith(cdn))return route.fulfill({path:path.join(three,u.href.slice(cdn.length)),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}});
    if(u.origin!==root)return route.abort();
    if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,data:null,matches:[]}});
    const local=path.join(project,'public',u.pathname), old=path.join(fallback,u.pathname);
    const file=[local,old].find(x=>fs.existsSync(x)&&fs.statSync(x).isFile());if(!file)return route.abort();
    if(u.pathname==='/shb/game.html'){
     const html=fs.readFileSync(file,'utf8').replace('window.CRK={','window.v2QA=()=>({run:runs?.n??0,bat:wp(batter.b.hips).toArray(),ns:wp(extras[2].rig.b.hips).toArray(),support:fielders.some(f=>f.v2Support&&f.moveSpeed>0.1),carry:!!runnerBat?.visible});window.CRK={');
     return route.fulfill({body:html,contentType:'text/html'});
    }
    return route.fulfill({path:file,...(/\.m?js$/.test(u.pathname)?{contentType:'text/javascript'}:{})});
   });
   await p.goto(root+'/shb/game.html?mode=embed&ground=90&motion=natural&look=natural&movement='+version);
   await p.waitForFunction(()=>window.CRK,null,{timeout:30000}); await p.evaluate(async()=>{let c=CRK;c.manual=true;c.setVoice(false);await c.realPlayers({more:false,moc:false});c.target('2');c.setDelivery('good');c.bowl();});
   assert.equal(await p.getByText('STADIUM V2 · 3D RECONSTRUCTION',{exact:true}).count(),version==='v2'?1:0);
   if(version==='v2'&&out){
      const png=await p.evaluate(()=>{CRK.aim([87,93,74],[0,0,-10]);return window.__shbShot('image/jpeg');});
      fs.writeFileSync(path.join(out,'ground.jpg'),Buffer.from(png.split(',')[1],'base64'));
   }
   let samples=[],ran=false;let frames=0;let peak=0,carry=false,support=false,final=null;
   for(let j=0;j<650;j++){
    const a=await p.evaluate(()=>{for(let i=0;i<4;i++)CRK.tick(1/60);return {q:v2QA(),phase:CRK.sim.phase,score:{...CRK.score}}});const q=a.q;
    if(q.run){ran=true;samples.push(q);peak=Math.max(peak,Math.abs(q.bat[2]+1.22),Math.abs(q.ns[2]+18.9));carry||=q.carry;support||=q.support;}
    if(version==='v2'&&out&&j%5===0&&(q.run||!ran&&j>=23)&&frames<54){
      const png=await p.evaluate(()=>{CRK.aim([24,18,1],[0,0,-10]);return window.__shbShot('image/jpeg');});
      fs.writeFileSync(path.join(out,String(frames++).padStart(4,'0')+'.jpg'),Buffer.from(png.split(',')[1],'base64'));
    }
    if(a.phase==='idle'&&ran){assert.equal(a.score.runs,2);final=a.score.runs;break;}
   }
   assert.deepEqual(errors,[]); assert.equal(final,2,version+" never finished with 2 runs"); assert.ok(ran&&samples.length>50); assert.ok(peak>16);
   assert.equal(carry,version==='v2');if(version==='v2')assert.ok(support);
   const crossed=samples.findIndex(q=>q.bat[2]<-17&&q.ns[2]>-3);const opposite=crossed>=0;assert.ok(opposite);
   const back=samples.slice(crossed+1).reverse().find(q=>q.bat[2]>-3&&q.ns[2]<(version==="v2"?-18.9:-15.5))||samples.at(-1);assert.ok(back.bat[2]>-3&&back.ns[2]<(version==="v2"?-18.9:-15.5), JSON.stringify(back));
   summaries.push({version,frames,carry,support,peak:+peak.toFixed(2),score:2,opposite,returned:true});
   await p.close();
  }
  console.log(JSON.stringify(summaries));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
