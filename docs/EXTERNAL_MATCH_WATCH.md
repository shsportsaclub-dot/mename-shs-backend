# External match video in Scoring Heroes

The production Scoring Heroes Node application serves `/watch`. It uses its own
`GET /api/external-watch` adapter over existing `db.streams`, payment entitlements,
and configured provider feeds. It does not call SH Prediction or require its disk.

The existing Live streams menu and match video cards link to the new viewer.
The viewer supports HLS, MP4, YouTube and Facebook embeds, source selection,
search, retry and stream cleanup. It reads the existing same-origin session token;
no token is put in links or copied to a new storage key. Video is marked PLAYING
only by the native video element, not by the presence of a score or URL. Embedded
players report their own availability. Existing match scores and commentary stay
in the native match centre.

Manage saved external URLs through the existing scorer/admin video-server controls.
No source catalogue, broadcaster subscriptions or match rights are manufactured.
Only connected permitted feeds appear. Saved source `#geo=IN` restrictions are
normalized and checked against the same edge country headers used by `/api/geo`;
unknown country or malformed restrictions fail closed. Provider feeds retain
explicit territory filtering and the existing provider-secret URL exclusion.
The media provider/CDN must enforce authoritative territorial and viewing access;
this application is not DRM and does not bypass provider restrictions.

The `scoring-heroes` Android source gains a Watch Match Video link pointing to
`https://scoring-heroes-api.onrender.com/watch`. An installed APK needs a newly
built app version to receive the native menu change; the hosted web viewer updates
with the backend deployment.

Verification (2 December 2026): six adapter tests and native paid-stream/app-cache
regressions passed (8 tests total). A real isolated Node server verified `/watch`,
app-page injection, catalogue assets, paid URL redaction and country filtering.
The broad Node suite was 195/196 before the two added review regressions; its one
failure `home-config.test.mjs` also fails on unchanged origin/main because the
default YouTube configuration is true while that older test expects false.
The Android emulator email-entry script could not run because its required
runtime-evidence/welcome.xml and emulator state are absent. No APK/emulator
verification is claimed; this delivery pushes Android source and a hosted viewer.
