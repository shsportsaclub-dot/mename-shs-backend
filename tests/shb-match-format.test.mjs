import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanState, defaultState, applyFeed } from '../public/shb/js/store.js';

test('cricket match format defaults to T20 and can be selected', () => {
  assert.equal(defaultState('ABC').format, 't20');
  assert.equal(cleanState({ title: 'India Women vs South Africa Women • TEST' }, 'ABC').format, 'test');
  assert.equal(cleanState({ title: 'India vs South Africa • TEST', format: 'odi' }, 'ABC').format, 'odi');
});

test('match category survives room state and live feed updates', () => {
  assert.equal(cleanState({ players: 'women' }, 'ABC').players, 'women');
  const state = defaultState('ABC');
  applyFeed(state, { matchTitle: 'India Women vs South Africa Women • TEST', format: 'test', women: true }, 'ball-1');
  assert.equal(state.format, 'test');
  assert.equal(state.players, 'women');
});

test('live 3D scene is wired to real women bodies and all-white Test kits', async () => {
  const fs = await import('node:fs');
  const scene = fs.readFileSync(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  const bridge = fs.readFileSync(new URL('../public/shb/js/game-link.js', import.meta.url), 'utf8');
  assert.match(scene, /isTest\s*\?\s*'#f8fafc'/);
  assert.match(scene, /realPlayerGeneration/);
  assert.match(scene, /refusing to substitute male\/Xbot players/);
  assert.match(scene, /refusing to show the Xbot fallback/);
  assert.match(scene, /womenMatch:\s*!!women\.length/);
  assert.match(scene, /gender:women\.length\?'female':'male'/);
  const dress = fs.readFileSync(new URL('../public/vendor/shdress.js', import.meta.url), 'utf8');
  assert.match(dress, /testWhite=o\.matchFormat==='test'/);
  assert.match(dress, /o\.matchFormat==='test'\?'#f8fafc'/);
  assert.match(dress, /testWhite&&\/\(shoe\|boot\)\/i\.test\(n\)/);
  assert.match(dress, /o\.matchFormat==='test'\?'#f8fafc':'#d4af37'/);
  assert.match(scene, /pool=RP\.womenMatch\?RP\.women:RP\.men/);
  assert.match(bridge, /CRK\.realPlayers\s*&&\s*CRK\.realPlayers/);
});


test('cricket live feed maps 1, 2, 3 and common wicket/extra aliases to 3D actions', () => {
  for (const [key, expected] of [['1', '1 RUN'], ['2', '2 RUNS'], ['3', '3 RUNS'], ['single', '1 RUN'], ['double', '2 RUNS'], ['triple', '3 RUNS'], ['wd', 'WIDE'], ['nb', 'NO-BALL'], ['lbw', 'WICKET!']]) {
    const state = defaultState('ROOM1');
    applyFeed(state, { sport: 'cricket', eventKey: key, eventRuns: 0 }, 'event-' + key);
    assert.equal(state.ev && state.ev.t, expected, key);
    assert.ok(['run', 'extra', 'wicket'].includes(state.ev && state.ev.k), key);
  }
});

test('live 3D broadcast exposes relay state and does not silently discard queued balls above three', async () => {
  const fs = await import('node:fs');
  const bridge = fs.readFileSync(new URL('../public/shb/js/game-link.js', import.meta.url), 'utf8');
  assert.match(bridge, /shbRelayStatus/);
  assert.match(bridge, /RELAY LIVE/);
  assert.match(bridge, /queue\.length > 12/);
});
