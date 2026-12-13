// Commentary that sounds like people on air: the AI prompt rules, the "line just said" fact,
// livelier Piper delivery for big moments, and the streamer using the natural voice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prompt, cleanFacts, piperArgs } from '../broadcast-commentary.mjs';

test('both prompts ask for spoken, varied, human calls and never a repeat of the last line', () => {
  for (const role of ['lead', 'expert']) for (const lang of ['en', 'hi', 'te']) {
    const p = prompt(lang, cleanFacts({ batter: 'Hayley Matthews', runs: 4, prev: 'Matthews drives, that is four!' }), role);
    assert.match(p, /real person talking live/);
    assert.match(p, /never repeat its words/);
    assert.match(p, /Matthews drives, that is four!/, 'prev reaches the prompt');
  }
  assert.match(prompt('hi', cleanFacts({}), 'lead'), /Hinglish is fine/);
});

test('prev is kept short', () => {
  assert.equal(cleanFacts({ prev: 'x'.repeat(400) }).prev.length <= 160, true);
});

test('big moments are spoken quicker and livelier than normal balls', () => {
  const big = piperArgs('lead', 'big'), calm = piperArgs('lead', '');
  const v = (a, k) => Number(a[a.indexOf(k) + 1]);
  assert.ok(v(big, '--length_scale') < v(calm, '--length_scale'));
  assert.ok(v(big, '--noise_scale') > v(calm, '--noise_scale'));
  assert.ok(v(piperArgs('expert', ''), '--length_scale') > v(calm, '--length_scale'), 'expert speaks a little slower');
});

test('the page sends mood and prev, and the streamer never falls back to the robot device voice first', () => {
  const h = readFileSync(new URL('../public/virtual-live.html', import.meta.url), 'utf8');
  assert.match(h, /m:\/\[!！\]\/\.test\(text\)\?'big':''/);
  assert.match(h, /&mood='\+it\.m/);
  assert.match(h, /f\.prev=String\(S\.lastSaid\)/);
  assert.match(h, /Q\.get\('auto'\)!=='1'/);
  const a = readFileSync(new URL('../tools/yt-autolive/autolive.mjs', import.meta.url), 'utf8');
  assert.match(a, /searchParams\.get\('mood'\) === 'big'/);
  const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(s, /mood: q\.get\('mood'\)/);
});
