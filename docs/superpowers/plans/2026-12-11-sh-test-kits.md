# Scoring Heroes Test Kits Implementation Plan

**Goal:** Render both Test teams in white shirts and trousers, and put the supplied Scoring Heroes mark on all on-field cricketers' jerseys.
**Architecture:** Forward a normalized format alongside batting/fielding team identity from Virtual Live to the 3D renderer. Resolve clothing independently of equipment, and print the uploaded artwork on the skinned shirt so it moves with the player.
**Tech Stack:** Existing JavaScript, Three.js, Node test runner, existing SH models.
**Spec:** Owner's December 11 kit direction and current PR #79. Public cricket footage and licensed references guide visible behavior only.

- [x] Reproduce the absence of a Test kit rule and jersey artwork using focused tests.
- [x] Implement format forwarding with no ambiguous name/series inference. Keep regular kit clash handling for limited overs. Use the same kit for both Test sides regardless of batting order.
- [x] Preserve equipment, kit colors on other formats and umpire styling. Use the SH logo texture for batters, bowlers, keepers and fielders, including mid-match swaps.
- [x] Run focused and baseline tests. Exercise the 3D dress path with existing human models and verify the logo is tied to the jersey.
- [x] Preserve changes in the isolated review checkout only; no production, paid API, or deployment changes.

## References and validation

- Big Ant Cricket 26 public gameplay: https://bigant.com/cricket-26/ (visual reference only).
- Cricket 2027 open-source reference, rev 3b97581: separates camera/replay cues, umpire signals, and fielder behavior. These are useful boundaries for our later live-data choreography. No code or game assets from it are included in this kit patch.
- 238 Node tests passed. The isolated Virtual Live browser test fed a Test and then a T20 fixture into the real R169 3D viewer. Both whites and the shirt material's Scoring Heroes print were confirmed on all 13 on-screen Test players; two team colors returned for T20. The Test close-up was visually checked. Live rendering and later movement work were not released or verified.
