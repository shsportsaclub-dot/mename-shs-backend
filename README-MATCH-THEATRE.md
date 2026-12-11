# Scoring Heroes Match Theatre (isolated review)

This is an **opt-in, standalone version**, not a replacement or an update to the production player. Start only when reviewing:

```sh
node virtual-next-server.mjs
```

Open [http://127.0.0.1:8787/virtual-next/](http://127.0.0.1:8787/virtual-next/) and select a Scoring Heroes fixture, or append `?id=<fixture>`. An explicit three-delivery review sequence is labeled synthetic, never live. Sound starts only after a click. **Player close-up** shows the skinned batter between deliveries; it never changes a live delivery camera. Mobile uses a lighter body mesh at a distance and the detailed fitted mesh for the close-up. Set `PORT` for an alternate development port. No new credentials or dependencies. The separate process serves only this view and its assets, and reads the current SH public fixture endpoints; it does not load the existing player, edit the fixture, or run YouTube broadcasting.

- A delivery's ID and revision control reactions, commentary and the score. Unknown shot directions and dismissal participants are not reconstructed. Motion is illustrative when data contains only the result. Corrections update score/text, not a second delivery.
- Test players use whites. Other formats use separate selected team palettes or explicitly representational fallback. The face and jersey are not advertised as exact official replicas. The fitted shirt reduces shoulder and waist volume without changing skeleton weights; batting and keeping shin shells have surface-fitted raised SH Sports marks and navy/maroon binding. Stadium boards use SH Sports branding, and uncovered generic avatars use short, tied and headband variations without claiming a real player’s profile.
- Venue light uses reported sun or light metadata when available. Otherwise a recognized ground and UTC match time give a clearly labeled local-clock estimate. Confirmed active matches follow the venue clock; other fixtures are anchored to their supplied match time. Unknown context uses neutral scene lighting without claiming weather. Reported weather is only shown when supplied by the SH feed. This does not add a weather service.
- The ground uses a mown outfield, separate match strip, crowd behind the rope, perimeter planting and SH signage; dusk/night raise the floodlights without changing the delivery cameras. The kit retains Test whites and adds a folded polo collar, button placket, stitched cuffs and tucked hem.
- Pace, off-spin and leg-spin have independent authored actions, and the keeper, runner, fielding and officiating roles have their own motion clips. Mobiles and Opera use a lower render budget. Ambient noise is synthesized; English is spoken only if a local browser voice is available, while captions always remain.
- Reference code checked: [fitted shoulder/collar geometry](https://github.com/mohitkale/cricket97-and-2027/blob/3b97581a870fc89db7b94c9796d98d0ff2102714/tools/assets/fit-2027-accessories.ts#L119-L165), [broadcast light and shadow](https://github.com/mohitkale/cricket97-and-2027/blob/3b97581a870fc89db7b94c9796d98d0ff2102714/src/render/broadcast-light.ts), and [bowler-end camera](https://github.com/mohitkale/cricket97-and-2027/blob/3b97581a870fc89db7b94c9796d98d0ff2102714/src/render/practice-camera.ts). The Theatre keeps the licensed fitted geometry and its own colour, camera, atmosphere and SH markings. No commercial game code is used.
- Cricket 2027 source notices and the CC0 model/motion origin are in `public/virtual-next/motion/CREDITS.md`. Only SH visual identity code and assets are used in the branding.

Run focused verification:

```sh
node --test tests/sh-theatre-*.test.mjs tests/actors.test.mjs tests/branded-pads.test.mjs
```

These checks do not certify live provider coverage, platform audio timing or visual parity with a commercial title. Do not delete or swap the current production player from this review branch.
