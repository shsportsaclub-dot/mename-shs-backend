# Live 3D player identity review
The live match owns the actor identity. A batting or bowling role changes on the first confirmed roster/scorecard update, not after an optional profile/photo request. The old face must disappear immediately. A new face must be an approved match for the exact provider player ID; name-only uploads, missing IDs, and unapproved matches must stay generic. Legacy profile/avatar review tools keep their old name-based behavior outside the strict match mode.
- Carry the provider's ID from the scoreboard to the 3D actor.
- Reuse the existing admin's 3D match check, and record the verified pairing when the admin locks the face.
- Fetch the approved artifact by ID in the strict 3D match path, cancel stale callbacks, and apply only to the currently visible actor. Do not interrupt a delivery by swapping its skeleton.
- Implement and verify in the review worktree only. No migration of approvals and no production publication.

## Boundaries and checks
- Strict identity is limited to the dedicated 3D View. It does not publish a face until a squad administrator confirms the preview and locks it against the current provider player ID. Existing legacy name-only approvals are not migrated automatically.
- Face changes run on a compatible shared body: no skeleton replacement during a delivery. A generic head remains if permission/approval or ID is missing.
- Test fixture format takes priority and overrides both team kit colors with whites. Limited overs still uses the matched fixture kit/palettes. This is not a complete catalog of official sponsor art or every league's one-off kit.
- The test server exercised the lock, ID-only lookup, a namesake conflict and unlock. The embedded 3D browser exercise used abstract test textures; it verified delayed old responses cannot replace the current face and that both teams in a Test wear white. It does not establish any real player's likeness or a live deployment.

## Isolated Render run
The review includes the SH-07 sample and motion video at ../../review-assets/avatars/sh07-cricket-kit. This SH-branded sample is not the default jersey in a match. To run the review on an isolated service, set `SH_READONLY_REVIEW=1`, `TRACKER=0`, and use disposable local storage. The score relay only reads the existing public fixture/score routes from Scoring Heroes; it never forwards credentials or requests a real face. No production credentials or database are configured.
