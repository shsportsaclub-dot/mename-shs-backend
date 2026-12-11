import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// The fallback lets the contract tests demonstrate the missing production behavior before implementation.
const mod = await import('../public/shb/js/cricket-live-motion.js').catch(e => {
  if(e.code==='ERR_MODULE_NOT_FOUND' && /cricket-live-motion/.test(e.message))return {};
  throw e;
});
const plan = mod.planDeliveryMotion || (() => null);
const base = mod.cricketHumanModel || (() => '');
const dir = new URL('../public/vendor/sh-cricket-motion/', import.meta.url);
const glb = name => {
  const bytes = fs.readFileSync(new URL(name, dir));
  assert.equal(bytes.subarray(0,4).toString(), 'glTF');
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.length,bytes.readUInt32LE(8));
  return JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
};

test('real human rigs are selected by roster category and have separately skinned bodies', () => {
  assert.equal(base('men'),'2027-male-fit.glb');
  assert.equal(base('women'),'2027-female-fit.glb');
  for (const model of ['2027-male-fit.glb','2027-female-fit.glb']) {
    const g=glb(model);
    assert.ok(g.meshes.length>=3);
    assert.ok(g.skins[0].joints.length>=60);
  }
});

test('a confirmed four and six produce different illustrative motions and exact display outcomes', () => {
  const a=plan({four:true,runs:4,batsman:'Arjun Gharti'});
  const b=plan({six:true,runs:6,batsman:'Arjun Gharti'});
  assert.equal(a?.engineKey,'4');
  assert.equal(b?.engineKey,'6');
  assert.equal(a?.kind,'four');
  assert.equal(b?.kind,'six');
  assert.equal(a?.actor,'Arjun Gharti');
  assert.equal(a?.illustrative,true);
  assert.equal(a?.shotDirection,null);
  assert.ok(a?.beats.some(x=>x.role==='umpire'&&x.clip==='Umpire_Four'));
  assert.ok(b?.beats.some(x=>x.role==='umpire'&&x.clip==='Umpire_Six'));
  assert.ok(b?.beats.some(x=>x.role==='batter'&&x.clip==='Batting_Pull'));
});

test('a confirmed wicket uses only the recorded dismissal and a keeper or fielder only when identified', () => {
  const a=plan({wicket:true,kind:'caught',out:'Ali',bowler:'Tiwari'});
  assert.equal(a?.kind,'wicket');
  assert.equal(a?.engineKey,null);
  assert.equal(a?.dismissal,'caught');
  assert.ok(!a?.beats.some(x=>x.role==='fielder' || x.role==='keeper'));
  const st=plan({wicket:true,kind:'stumped',out:'Ali',keeper:'Ghale'});
  assert.ok(st?.beats.some(x=>x.role==='keeper'&&x.actor==='Ghale'&&x.clip==='Keeper_Stumping'));
  assert.ok(st?.beats.some(x=>x.clip==='Player_Celebration'));
  const no=plan({wicket:true,out:'Ali'});
  assert.equal(no?.dismissal,null);
  assert.equal(no?.engineKey,null);
  assert.equal(plan({wicket:true,kind:'bowled',out:'Ali'})?.engineKey,'W');
});

test('running four and extras are not falsely shown as a boundary off the bat', () => {
  assert.equal(plan({runs:4})?.engineKey,null);
  assert.equal(plan({runs:4})?.kind,'runs');
  const w=plan({runs:2,wide:true});
  assert.equal(w?.kind,'wide');
  assert.equal(w?.runs,2);
  assert.equal(w?.engineKey,null,'generic single wide cannot portray two extras faithfully');
  assert.equal(plan({runs:0})?.kind,'dot');
});

test('selected cricket clips really exist and every driven bone exists on the chosen human rigs', () => {
  assert.ok(mod.CRICKET_CLIPS);
  const rigs=['2027-male-fit.glb','2027-female-fit.glb'].map(name=>new Set(glb(name).nodes.map(n=>n.name)));
  for(const [clip,file] of Object.entries(mod.CRICKET_CLIPS)){
    const g=glb(file);
    const a=g.animations.find(x=>x.name===clip);
    assert.ok(a?.channels.length>8,clip);
    for(const ch of a.channels) {
      const name=g.nodes[ch.target.node]?.name;
      if(!name||!['translation','rotation','scale'].includes(ch.target.path))continue;
      assert.ok(rigs.every(r=>r.has(name)), `${clip}: missing joint ${name}`);
    }
  }
});

test('shot direction and camera follow require an explicitly authorized shot zone', () => {
  const ball={four:true,runs:4,commentary:'he played it through cover',shotZone:'cover'};
  assert.equal(plan(ball)?.shotDirection,null);
  assert.equal(plan(ball)?.camera,'pitch');
  const tracked=plan({...ball,telemetry:{authorized:true,zone:'cover'}});
  assert.equal(tracked?.shotDirection,'cover');
  assert.equal(tracked?.camera,'tracked-outfield');
  assert.equal(plan({...ball,telemetry:{authorized:true,zone:'somewhere'}})?.camera,'pitch');
});

test('match stage and ball revisions share one identity with score, original commentary facts and camera', () => {
  const make=mod.createMatchTimeline||(()=>null);
  const t=make('nepal-mdv');
  assert.ok(t);
  const toss=t.accept({phase:'toss',id:'toss',tossWinner:'Maldives',decision:'field'});
  assert.equal(toss.camera,'toss');
  const e={phase:'delivery',id:'2.5.5',revision:1,runs:1,score:'59/3',batsman:'Ali'};
  const one=t.accept(e);
  assert.equal(one.id,'nepal-mdv:2.5.5');
  assert.equal(one.commentaryFacts.runs,1);
  assert.equal(one.score,'59/3');
  assert.equal(t.accept(e),null);
  const two=t.accept({...e,revision:2,runs:0,wicket:true,kind:'caught',out:'Ali',score:'59/4',commentary:'third-party wording'});
  assert.equal(two.id,one.id);
  assert.equal(two.commentaryFacts.dismissal,'caught');
  assert.equal(two.commentaryFacts.commentary,undefined);
  assert.equal(two.score,'59/4');
  assert.equal(t.accept(e),null);
  const final=t.accept({phase:'result',id:'result',result:'Nepal A won'});
  assert.equal(final.camera,'result');
  assert.equal(final.commentaryFacts.result,'Nepal A won');
});

test('actual Three.js motion tracks move the selected human skeletons', async () => {
  const {GLTFLoader} = await import('../public/vendor/GLTFLoader.js');
  const {AnimationMixer,Bone,Group,LoopOnce} = await import('../public/vendor/three.module.js');
  const plays=[
    ['Batting_Cover_Drive','hand_r'],['Bowling_Pace_Delivery','upperarm_r'],
    ['Keeper_Regulation_Take','hand_l'],['Umpire_Out','upperarm_r'],['Player_Celebration','upperarm_l'],
  ];
  for(const model of ['2027-male-fit.glb','2027-female-fit.glb']){
    const body=glb(model);
    // Rebuild the actual joint hierarchy; avoid loading PBR textures in Node.
    const nodes=body.nodes.map(n=>{
      const b=new Bone();b.name=n.name||'';
      if(n.translation)b.position.fromArray(n.translation);
      if(n.rotation)b.quaternion.fromArray(n.rotation);
      if(n.scale)b.scale.fromArray(n.scale);
      return b;
    });
    const world=new Group();
    body.nodes.forEach((n,i)=>{for(const child of n.children||[])nodes[i].add(nodes[child])});
    for(const i of body.scenes[body.scene||0].nodes)world.add(nodes[i]);
    for(const [clip,bone] of plays){
      const bytes=fs.readFileSync(new URL(mod.CRICKET_CLIPS[clip],dir));
      const g=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
      const clipObject=g.animations.find(a=>a.name===clip);
      const mixer=new AnimationMixer(world);
      const action=mixer.clipAction(clipObject);action.setLoop(LoopOnce,1);action.play();
      const b=world.getObjectByName(bone);
      let previous, motion=0;
      for(let i=0;i<=10;i++){
        mixer.setTime(clipObject.duration * i/12);
        if(previous)motion=Math.max(motion,b.quaternion.angleTo(previous));
        previous=b.quaternion.clone();
      }
      assert.ok(motion>.11,model+' / '+clip+': selected joint did not move');
      mixer.stopAllAction();mixer.uncacheRoot(world);
    }
  }
});
