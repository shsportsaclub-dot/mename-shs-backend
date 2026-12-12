# Scoring Heroes: Mixamo source selection

This review branch is a catalog and a local import check for the project's team.
It is not a playable match or a production asset release. Neither this folder nor
the review branch provides downloadable Adobe assets, model textures, animation
keyframes, private storage links, or tokens. The team uses its own Adobe exports,
kept outside the public Git checkout.

Adobe permits use in finished games. Its [Mixamo licensing
guidance](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400)
distinguishes that use from making raw files available to non-team members.
Do not commit the FBX files or repackaged reusable clips to this public repo.
A restricted source location must be limited to authorized project team members.

## What the categories mean

- **Movement:** a reusable locomotion or idle base. It still needs avatar and hand-prop fitting.
- **Reaction:** a dead-ball or broadcast cutaway, not a scoring trigger.
- **Adapt:** usable source mechanics that must be edited for cricket. For a catch, synchronize the ball and both gloves to one measured contact frame. For a throw, use a separately timed fielding action. Neither is a scripted score outcome.
- **Reference:** another sport's mechanics, not an in-match cricket animation.
- **Rig / alternate:** local character or binding QA only. Neither is an extra cricket motion.

Start with run and lateral footwork, then keeper and fielding collections. An
American football pass is not a cricket bowling action, and a baseball or golf
swing is not batting. The audited set does not supply a verified cricket bowling
delivery or cricket bat–ball contact. Those remain separately authored and
tested. Never imply a catch, shot, direction or fielding action from a score
event that does not supply that fact.

## Repeat the local import check

With Blender 4.3, place only your authorized exports in a directory outside
the checkout. The checker imports each listed FBX into a clean scene and
reports bones and changing action channels. It does not export models or media
and does not modify the app.

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 \
  --python docs/mixamo-cricket/audit.py -- /path/to/team-only-fbx /tmp/sh-mixamo-audit.jsonl
```

`catalog.json` lists the verified files by name and proposed use. Frame and
channel counts are import evidence, not a motion-quality or match-playback test.
