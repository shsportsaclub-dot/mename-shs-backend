// 3D match: players react between balls like a TV close-up (our own set of reactions, on the existing mocap clips).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const g = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
const fn = name => { const i = g.indexOf('function ' + name + '('); assert.ok(i > 0, name); let d = 0, j = g.indexOf('{', i); for (let k = j; k < g.length; k++) { if (g[k] === '{') d++; else if (g[k] === '}' && --d === 0) return g.slice(i, k + 1); } };

test('bowler: six = hands on head, four = shrug, beaten the bat = hands on head briefly, dropped catch = hands on head longer; nothing after a wicket', () => {
  const b = fn('bowlReact');
  assert.match(b, /r\.w/); assert.match(b, /r\.r>=6\?'Upset':'Shrug'/);
  assert.match(b, /if\(r\.beaten\)\{const e=sim\.t-r\.at-0\.35;return e>0&&e<2\.4/);
  assert.match(b, /if\(r\.dropped\)\{const e=sim\.t-r\.at-0\.2;return e>0&&e<3\.4/);
  assert.match(b, /return null\}$/);
});

test('a beaten ball is one the batter played at and missed (not a leave), taken by the keeper', () => {
  assert.match(g, /end\(\{r:0,how:'dot',beaten:!!\(bs\.plan&&bs\.plan\.key!=='leave'&&!lastHit\)\},0\.5\)/);
  assert.match(g, /dropNow=true;info\(`<b>Dropped<\/b>/);
  assert.match(g, /lastBall=\{beaten:!!r\.beaten,dropped:dropNow&&!r\.w/);
  assert.match(g, /lastHit=null,dropNow=false,lastBall=null/); assert.match(g, /lastHit=null;dropNow=false;replay\.rec=false/);
});

test('batter between balls: eyes down and a head shake after being beaten, watches a boundary go', () => {
  const s = fn('settle');
  assert.match(s, /LB&&LB\.beaten&&U<2\.2/); assert.match(s, /LB\.r>=4&&LB\.dir&&U<2\.6/);
  assert.match(s, /else batter\.look\(pos\.clone\(\)\.add\(V\(Math\.sin\(u\*0\.9\)\*8,1\.4,-10\)\)\);return true\}$/);
});
