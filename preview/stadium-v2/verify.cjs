const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const base=process.env.SH_PREVIEW_URL||'http://127.0.0.1:19771/', three=process.env.SH_THREE_DIST;
const cdn='https://unpkg.com/three@0.169.0/';
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [800,390]){
 const p=await b.newPage({viewport:{width,height:760}}),errors=[],failed=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)failed.push(r.url()+': '+r.status())});
 await p.addInitScript(()=>{window.requestAnimationFrame=()=>0;window.cancelAnimationFrame=()=>{};let n=371;Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)});
 if(three)await p.route(cdn+'**',route=>route.fulfill({path:path.join(three,route.request().url().slice(cdn.length)),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
 await p.goto(base,{waitUntil:'domcontentloaded'});
 const button=p.getByRole('button',{name:'2 Runs',exact:true});
 await p.waitForFunction(()=>!document.querySelector('[data-ball="2"]').disabled,null,{timeout:45000,polling:50}).catch(e=>{throw Error(e.message+'; '+JSON.stringify(failed))});
 await p.getByRole('button',{name:'Both Creases'}).click();
 assert.equal(await p.getByRole('button',{name:'Both Creases'}).getAttribute('aria-pressed'),'true');
 const f=p.frames()[1];assert.ok(f.url().includes('movement=v2'));
 const cameraShots=new Set();
 for(const name of ['Bowler Release','Keeper','Square Leg','Crowd','Both Creases']){
  const c=p.getByRole('button',{name,exact:true});await c.click();assert.equal(await c.getAttribute('aria-pressed'),'true');
  const shot=await f.evaluate(()=>{CRK.tick(1/60);return __shbShot('image/jpeg')});
  assert.ok(shot.length>10000);cameraShots.add(shot);
  if(process.env.SH_FRAMES&&width===800)fs.writeFileSync(path.join(process.env.SH_FRAMES,name.replaceAll(' ','-')+'.jpg'),Buffer.from(shot.split(',')[1],'base64'));
 }
 assert.equal(cameraShots.size,5);
 const start=await f.evaluate(()=>CRK.rehearsalFieldState());
 await p.locator('#rehearsal-field').selectOption('powerplay');
 const field=await f.evaluate(()=>{for(let i=0;i<2100&&CRK.rehearsalFieldState().moving;i++)CRK.tick(1/60);return CRK.rehearsalFieldState()});
 assert.equal(field.key,'powerplay');assert.equal(field.moving,false);assert.deepEqual(field.positions[0].home,start.positions[0].home);
 assert.notDeepEqual(field.positions.slice(1).map(x=>x.home),start.positions.slice(1).map(x=>x.home));
 assert.ok(field.positions.slice(1).every(x=>Math.hypot(x.pos[0]-x.home[0],x.pos[2]-x.home[2])<=.051));
 await f.getByText('STADIUM V2.2 · REHEARSAL',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await button.click();
 await f.waitForFunction(()=>CRK.sim.phase==='runup',null,{timeout:4000,polling:50});
 const r=await f.evaluate(()=>{let depth=0,last=0,cameOut=false,held=false;for(let i=0;i<2400;i++){
  CRK.tick(1/60);
  last=CRK.fielders[0].keeperDepth||0;depth=Math.max(last,depth);
  held||=CRK.ball.held;
  if(held&&CRK.sim.phase==='delivery'&&!CRK.ball.held)cameOut=true;
  if(CRK.sim.phase==='idle')break;
 } const state=CRK.state();const shot=__shbShot('image/jpeg');return {runs:state.score.runs,phase:state.phase,size:shot.length,depth,last,cameOut};});
 assert.ok(r.depth>.4&&r.last<r.depth);
 assert.equal(r.cameOut,true);
 assert.equal(r.runs,2);assert.equal(r.phase,'idle');assert.ok(r.size>10000);
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({width,...r,camera:'Both Creases',label:true}));
 await p.close();
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
