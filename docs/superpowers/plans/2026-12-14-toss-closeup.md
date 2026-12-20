# 3D toss close-up Implementation Plan
> **For agentic workers:** Execute inline in an isolated branch, with test-first and visual QA.

**Goal:** Follow the confirmed toss card with a natural cricket portrait shot, without interfering with play.
**Architecture:** A pure toss eligibility rule gates a short camera shot in the existing Three.js renderer. The trusted embed bridge cancels it on live action.
**Tech Stack:** JavaScript, existing Three.js renderer, Node test and Chromium.
**Spec:** docs/superpowers/specs/2026-12-14-toss-closeup-design.md

## Constraints and review focus
Exact match only, two known teams, known toss decision, no deliveries yet, expiry enforced. Test same-origin handling, first-ball preemption, late response, zero-ball extras, fixtures changing, and unknown toss.
### Task 1
- [ ] Fail toss eligibility tests.
- [ ] Implement eligibility, bridge, and cast/camera lifecycle.
- [ ] Prove green eligibility and browser shot/cancel, existing routing, face and motion checks. Visually inspect the close-up at desktop and phone sizes.
- [ ] Push verified patch only, without the fixture or preview output.
