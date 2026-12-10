import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveTeamKit } from '../public/shb/js/team-kits.js';

test('universal kit resolver recognises national and franchise teams', () => {
  assert.equal(resolveTeamKit('India', '#1d4ed8').primary, '#1769d2');
  assert.equal(resolveTeamKit('Australia', '#1d4ed8').primary, '#d6a900');
  assert.equal(resolveTeamKit('South Africa', '#1d4ed8').primary, '#087443');
  assert.equal(resolveTeamKit('Chennai Super Kings', '#1d4ed8').primary, '#f2c400');
  assert.equal(resolveTeamKit('Unknown XI', '#123456').primary, '#123456');
});

test('Live Match applies team-specific shirts, trousers and trim; Test remains white', async () => {
  const game = await readFile(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  const bridge = await readFile(new URL('../public/shb/js/game-link.js', import.meta.url), 'utf8');
  assert.match(bridge, /resolveTeamKit/);
  assert.match(bridge, /pantsA:batKit\.pants/);
  assert.match(bridge, /accentB:bowlKit\.accent/);
  assert.match(game, /pantsA=isTest\?'#f8fafc'/);
  assert.match(game, /trouser=isTest\|\|kit==='ump'\?'#f8fafc'/);
  assert.match(game, /gender:women\.length\?'female':'male'/);
});

test('mobile 3D renderer uses a reduced frame and recovers from WebGL context loss', async () => {
  const game = await readFile(new URL('../public/shb/game.html', import.meta.url), 'utf8');
  assert.match(game, /const MOBILE=/);
  assert.match(game, /MOBILE\?1000\/30/);
  assert.match(game, /webglcontextlost/);
  assert.match(game, /webglcontextrestored/);
  assert.match(game, /Math\.min\(\.05/);
});

test('external HLS playback retries stalled, fatal and hidden-tab streams', async () => {
  const player = await readFile(new URL('../public/external-watch.js', import.meta.url), 'utf8');
  assert.match(player, /fragLoadingMaxRetry:8/);
  assert.match(player, /function recover\(/);
  assert.match(player, /function startWatchdog\(/);
  assert.match(player, /BUFFER_STALLED_ERROR/);
  assert.match(player, /visibilitychange/);
  assert.match(player, /scheduleReload\(/);
});
