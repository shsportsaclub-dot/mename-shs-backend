// 3D match: players run like people. Pace eases up and down, a walk/jog/sprint change needs a margin, and the stride carries across a change.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const g = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
const fn = name => { const i = g.indexOf('function ' + name + '('); assert.ok(i > 0, name); let d = 0, j = g.indexOf('{', i); for (let k = j; k < g.length; k++) { if (g[k] === '{') d++; else if (g[k] === '}' && --d === 0) return g.slice(i, k + 1); } };

test('running pace eases (no jump from standing into a sprint) and starts again from a walk after a pause', () => {
  const m = fn('mocRun');
  assert.match(m, /sim\.t-o\.mT>0\.3/); assert.match(m, /o\.ms=Math\.min\(sp,1\.2\)/);
  assert.match(m, /o\.ms\+=\(sp-o\.ms\)\*Math\.min\(1,dt\*\(sp>o\.ms\?9:10\)\)/);
});

test('walk / jog / sprint switch only past a margin, so the clip never flicks back and forth', () => {
  const m = fn('mocRun');
  assert.match(m, /s>2\.45/); assert.match(m, /s<1\.95/); assert.match(m, /s>4\.55/); assert.match(m, /s<4\.05/);
});

test('stride phase is kept across a clip change, lined up on the left foot strike measured from each clip', () => {
  const m = fn('mocRun'), gO = fn('gaitOff');
  assert.match(m, /o\.mt=\(\(o\.mp\+gaitOff\(cl\)\)%1\)\*c\.duration/);
  assert.match(gO, /deffootl/); assert.match(gO, /dot\(MOC\.fw\)/); assert.match(g, /MOC\.fw=fw\.clone\(\)/);
  assert.match(g, /bw\.mt=undefined;bw\.mp=undefined;bw\.mT=null;/);
});

test('a walk to a new position starts with easy steps and eases down to a walk near the end', () => {
  const f = fn('fielderMove');
  assert.match(f, /Math\.min\(sp,1\.4\+Math\.max\(0,L2-1\)\*0\.8\)/);
  assert.match(f, /if\(f\.state==='walk'\)\{f\.wv=Math\.min\(spd,\(f\.wv\?\?0\.5\)\+2\.6\*dt\);spd=f\.wv\}else f\.wv=null/);
  assert.match(f, /f\.homing=false;f\.wv=null\}\}/);
});

test('run out at the bowler\'s end: a quick pick-up steadies, ball in hand, so the batter is a few strides short, not half the pitch away', () => {
  const w = fn('roWait'), h = fn('holdE');
  assert.match(w, /runs\.t0\+0\.78\*LEG-\(sim\.t\+rel\+T\+0\.32\)/); assert.match(w, /f===bowler\)return 0/);
  assert.match(h, /return e<at\?e:Math\.max\(at,e-w\)/);
  assert.match(g, /hold\.wt=roWait\(f,hold\.seq\)/); assert.match(g, /runs\.obs=wantHow==='obstructing';hold\.wt=roWait\(k,null\)/);
  assert.match(g, /f\.thr=\{t0:hold\.t\+hold\.seq\.pk\+\(hold\.wt\|\|0\)/);
  assert.match(g, /runs\.L=Math\.max\(LEG,Math\.min\(12,\(tB-runs\.t0\)\/0\.8\)\)/);
});

test('a ball pushed for a run out is never edged, and a ball nobody cut off is picked up by the nearest fielder', () => {
  assert.match(g, /!\(want==='W'&&\/\^\(run-out\|obstructing\)\$\/\.test\(wantHow\)\)\)\{const outside/);
  assert.match(fn('planChase'), /if\(bt==null\)chase=\{f:bf,t:sim\.t\+Math\.max\(last\.t,bf\.react\+Math\.max\(0,bd-0\.9\)\/bf\.speed\),air:false,catchOk:true,fumble:false\}/);
});
