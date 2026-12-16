# Human Mode review kickoff

This branch adds a clearly labeled **SH rehearsal**, reusing the existing SH
stadium, rig/kit assets and camera. It is not a new art pipeline or a production
release. The existing game, Direct Live and V2.2 deployments remain unchanged.

- `/` → public, static review rehearsal. The build contains no production
  backend and cannot fetch or modify a match's actual state.
- In the review branch's full app only: `/virtual-live.html?id=…&only3d=1&mode=human`.
  This opt-in reads confirmed score events but intentionally does not invent a
  live ball path, player likeness, actionable telemetry, or event playback.
  A missing identity/sequence is not synthesized. The score-only parent
  continues to paint the authoritative scorecard.
- Review footage: complete six-delivery over `6, 6, 0, 0, 0, 0` plus a separately
  selectable variation sequence (runs, boundaries, extras, dismissal outcomes).
  The scenes are authored example poses, not tracking data. Replaying the final
  fixture ball cannot change the scoreboard. Audio/voice are optional and made
  for the rehearsal, not copied from a commercial game.
- This does not yet prove accurate actor likeness or clothing fit, full
  biomechanics/hands on every stroke, licensed exact fixtures, or live
  reconstruction/continuity through a complete actual match. Browser viewport
  coverage is not a physical-phone performance or audio-listening test.

## Local verification

```sh
npm run build
node --test tests/human-mode*.test.mjs tests/human-motion.test.mjs tests/icc-engine-evidence.test.mjs
node scripts/build-human-review.mjs
python3 -m http.server 4176 --directory human-review-dist
# In a separate shell (provide Playwright/Chromium paths if needed):
SH_HUMAN_PREVIEW_URL=http://127.0.0.1:4176 node tests/human-mode-browser.cjs
```

The static build uses Three.js 0.169.0, identical to the primary runtime's pinned
version, mirrored locally from npm with package hash and MIT notice. Existing
runtime avatar/animation credit files in the vendor folder remain part of the
preview. No new privately uploaded scans, third-party match footage, audio or
commercial-game assets are included.
