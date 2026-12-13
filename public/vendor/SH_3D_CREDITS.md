# Scoring Heroes 3D broadcast: where every player, kit and movement comes from

Everything in the 3D broadcast is either made by us or taken from libraries whose licences allow
commercial use and changes. Nothing is taken from Cricket 26, WCC, Real Cricket, Cricket League,
Dream Cricket or any other commercial game, and no real team's logo or trademarked kit is used.
Those games are only a reference for how good the movement should look.

| What | Files | Source | Licence | Licence text |
|---|---|---|---|---|
| Player bodies (main) | `sh_r*.glb`, `sh_rf*.glb` and phone copies `*m.glb` | Microsoft Rocketbox Avatar Library | MIT | `SH_ROCKETBOX_LICENSE.txt` |
| Player bodies (older set) | `sh_p*.glb`, `sh_f*.glb` | Ara 3D Gen, MakeHuman | MIT, CC0 | `SH_PLAYERS_LICENSE.txt` |
| Running, walking, idle and reaction clips | `sh_anim.glb` | Quaternius Universal Animation Library | CC0 | `SH_ANIM_LICENSE.txt` |
| Motion-capture clips | taken from `sh_anim.glb` | CMU Graphics Lab Motion Capture Database | free to use, credit asked | `SH_CMU_MOCAP_CREDITS.txt` |
| Bowling actions (16 families, every bowler gets their own run-up, gather, coil, release and follow-through) | `shbowlact.js` | written for Scoring Heroes | ours | this file |
| Batting stances and triggers (7 kinds, kept per batter) | `../shb/game.html` (`batKit`) | written for Scoring Heroes | ours | this file |
| Batting shots, fielding, keeping | `../shb/game.html` | written for Scoring Heroes | ours | this file |
| Team kits | colours chosen in the app (team colour, presets or a custom colour) on plain shirts and trousers | ours | ours | this file |

Mixamo was not used.

The kit look follows the idea of the open-source 3D-Shirt-Customizer (MIT, github.com/UtkarshPathrabe/3D-Shirt-Customizer):
a shirt whose folds are baked into its texture, a fully matt cloth and soft all-round studio light. None of its code or its
shirt model is copied; our kit uses the Rocketbox clothes above, with fold shading and a normal map made in code from their own
cloth map, and three.js's built-in RoomEnvironment for the light.

## How the bowling actions are made
`shbowlact.js` is plain maths, with no captured or copied data. Each action family is a set of
keyframes for the phases every coaching manual describes (run-up, bound, back-foot contact,
front-foot contact, release, follow-through), with numbers for stride, arm slot, chest angle, knee
brace and follow-through. The 16 families are fast side-on, fast chest-on, fast sling, fast mixed,
three fast-medium, three medium, three off-spin and three leg-spin styles. Each bowler's name picks
a family and small changes to it, so no two bowlers in a match look the same. The bowling arm stays
straight from front-foot contact to release (MCC Law 21.3) and the front foot lands behind the popping
crease (Law 21.5).
