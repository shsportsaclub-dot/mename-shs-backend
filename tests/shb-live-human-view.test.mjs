import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/shb/js/game-link.js', import.meta.url), 'utf8');
function setup(load, humanRosterReady = () => true) {
  const messages = [];
  const origin = 'https://scoringheroes.example';
  const parent = { postMessage: (message, target) => messages.push([message, target]) };
  const handlers = {};
  const doc = { body: { classList: { add() {} } } };
  const context = {
    q: new URLSearchParams('mode=embed&requireHuman=1'), window: { parent },
    location: { origin }, document: doc, console: { warn() {} },
    setInterval() {}, addEventListener: (event, cb) => { handlers[event] = cb; },
    resolveTeamKit: (_, color) => ({ primary: color, pants: color, accent: color })
  };
  const CRK = {
    audio: { set() {} }, setVoice() {}, replay: {}, teams: { A: {}, B: {} }, applyTeams() {},
    realPlayers: load, setMatchFormat: load, humanRosterReady
  };
  vm.runInNewContext(source.slice(source.indexOf('function embed(CRK)')) + '\nembed(CRK)', { ...context, CRK });
  const teams = (viewKey, format = 't20') => handlers.message({
    source: parent, origin, data: { shb3d: 'teams', viewKey, format,
      A: { name: 'Nepal A', col: '#1d3f8f' }, B: { name: 'Maldives', col: '#c8102e' } }
  });
  return { messages, teams };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('strict live iframe only attests to human players after the assets and rigs are ready', async () => {
  let finish;
  const x = setup(() => new Promise(resolve => { finish = resolve; }));
  x.teams('match-1');
  assert.ok(x.messages.some(([msg]) => msg.shb3d === 'ready'), 'renderer can handshake while loading');
  assert.ok(!x.messages.some(([msg]) => msg.shb3d === 'athletes-ready'));
  await flush();
  finish(true);
  await flush();
  assert.ok(x.messages.some(([m, target]) => m.shb3d === 'athletes-ready' && m.viewKey === 'match-1' && target === 'https://scoringheroes.example'));
});

test('a loaded renderer without a complete human roster remains unavailable', async () => {
  const x = setup(async () => true, () => false);
  x.teams('match-2');
  await flush();
  assert.deepEqual(x.messages.filter(([m]) => m.shb3d.startsWith('athletes')).map(([m]) => [m.shb3d, m.viewKey]),
    [['athletes-unavailable', 'match-2']]);
});

test('an older team asset load cannot reveal the wrong players during a match change', async () => {
  const pending = [];
  const x = setup(() => new Promise(resolve => pending.push(resolve)));
  x.teams('old', 't20');
  await flush();
  x.teams('new', 'test');
  await flush();
  pending[0](true);
  await flush();
  assert.equal(x.messages.filter(([m]) => m.shb3d === 'athletes-ready').length, 0);
  pending[1](true);
  await flush();
  assert.deepEqual(x.messages.filter(([m]) => m.shb3d === 'athletes-ready').map(([m]) => m.viewKey), ['new']);
});

const viewer = fs.readFileSync(new URL('../public/virtual-live.html', import.meta.url), 'utf8');
function viewerSetup() {
  // The DOM and iframe transport are the test seam; exercise the production message handler.
  const parts = viewer.match(/function sh3dApplyMessage\(e\)\{[\s\S]*?\n\}/);
  assert.ok(parts, 'the player must have a readiness handler for the field view');
  const frames = [];
  const frameWindow = {};
  const s = {f:{contentWindow:frameWindow},connected:false,ok:false,viewKey:'active',wait:null};
  const classes = new Set();
  const context = vm.createContext({
    FIELD_VIEW:true, SH3D:s, location:{origin:'https://scoringheroes.example'},
    LOOKS:{}, CU:{}, S:{m:{}}, setTimeout(fn){fn()},
    document:{body:{classList:{toggle(name,on){ on?classes.add(name):classes.delete(name) }}}},
    sh3dTeams() { frames.push('teams'); }, sendActive3D() {}, sh3dPost(){},
    humanFieldState(status) { frames.push(status); }
  });
  const handler = vm.runInContext(parts[0]+'\nsh3dApplyMessage', context);
  return {classes,frames,s,send(shb3d,viewKey='active',origin='https://scoringheroes.example',eventId){
    handler({source:frameWindow,origin,data:{shb3d,viewKey,eventId}})
  }};
}

test('field view keeps the actual canvas hidden until the current human roster is ready', () => {
  const x = viewerSetup();
  x.send('ready');
  assert.deepEqual(x.frames, ['teams']);
  assert.equal(x.s.ok, false);
  x.send('athletes-ready','previous');
  x.send('athletes-ready','active','https://other.example');
  assert.equal(x.s.ok, false);
  x.send('athletes-ready');
  assert.ok(x.classes.has('sh3d'));
  assert.equal(x.s.ok, true);
  x.send('athletes-unavailable');
  assert.ok(!x.classes.has('sh3d'));
  assert.equal(x.s.ok, false);
  assert.deepEqual(x.frames, ['teams','ready','unavailable']);
});

test('the live delivery clock does not run at half speed on a 60 Hz phone', () => {
  const scene = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  const loop = scene.match(/function loop\(now\)\{[^\n]+\}/)?.[0];
  assert.ok(loop);
  const seen=[];
  const step = vm.runInNewContext('let last=0,lastFrame=0;const FRAME_STEP=1000/30;'+loop+';loop', {
    window:{CRK:{manual:false}},document:{hidden:false}, requestAnimationFrame(){},
    tick:dt=>seen.push(dt),kitUpdates:[],renderer:{render(){}},scene:{},camera:{}
  });
  for (let i=1;i<=600;i++)step(i*1000/60);
  const simTime=seen.reduce((a,b)=>a+b,0);
  assert.ok(simTime>=9.90&&simTime<=10.01,`10 seconds of screen time advanced only ${simTime.toFixed(2)} seconds`);
});

test('contact from an older delivery cannot release a newer live score or commentary',()=>{
  const x=viewerSetup();let calls=0;
  x.s.wait={eventId:'nepal:2.5.5',go(){calls++}};
  x.send('contact','active','https://scoringheroes.example','nepal:2.5.4');
  assert.equal(calls,0);
  x.send('contact','active','https://scoringheroes.example','nepal:2.5.5');
  assert.equal(calls,1);
});
