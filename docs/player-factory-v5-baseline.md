# Player Factory V5 — baseline and release gates
Audit source: shsportsaclub-dot/mename-shs-backend main at 12d1af373e76fd8ed5a1b16f2edec32525f343f8. Review only, no production migration or deployment. Preserve the existing 15-photo reference-sheet endpoint. The production sprite sheet contract is different.

## Evidence (22 December 2026 UTC)
- The recursive source tree returned 1,872 entries, not truncated. The public players folder contains 26 WebP files and a credits CSV. No manifest-100.json, 376-avatar backup directory, True Painter Studio source, or V5 checkpoint was found in this tree. Older discussions are not an asset backup.
- Both source and migrated services respond to the root, live fixture API and avatar viewer. Both return HTTP 404 for the proposed /api/v1/players route. Their /api/dp-index responses have 73 and 44 keys; 43 common, 30 source-only, one migrated-only. /api/auto-avatars reports 66 and 37. These are runtime name-keyed observations, not verified SH player ID counts.
- Existing avatar-studio.mjs has a 15-cell reference sheet and a name-keyed API. Auto-avatars use disk files plus database metadata; a file on a free service can disappear at deployment. The new service's source and storage parity must be audited before any retirement.
- Existing functionality must stay intact; do not claim the 28 new administrative screens complete from the presence of the avatar viewer or a route responding HTML.

## Strict production extraction (review stage)
The new script consumes one authorized 2048x2048 RGBA PNG and an explicit, independently verified per-sheet mapping. Every assigned position remains fixed, including cell 15. Unknown or unapproved identities, duplicate IDs/cells and unassigned artwork are rejected. The returned staged PNGs are each 512x512 and hashed. The CLI refuses to overwrite an existing output directory. This does not establish visual likeness, player permission, kit correctness or global mapping; those are independent gates. It does not publish or regenerate a picture. A mapping with synthetic fixture IDs is only for tests, not production.

```json
{"sheet":24,"cells":[{"cellIndex":0,"shPlayerId":"SH-P-202612-999999","identityVerified":true,"rightsApproved":true}]}
```
```bash
node scripts/extract-player-avatars.mjs sheet.png approved-sheet-mapping.json new-staging-dir
node --test tests/player-factory-production-sheet.test.mjs
```

The canonical IDs already use SH-P-YYYYMM-NNNNNN (ids.mjs). The new staging script enforces that format; its approval flags are inputs, not proof of rights. A separate read-only resolver uses existing idReg players/pub/ext collections, exact provider identity, and verified state; no name matching, no new IDs, no database change. The earlier Dec 19 workflow also explicitly reported the old 376 ID mapping and manifest as pending.

An append-only manifest helper accepts the explicit V5 baseline (version, sheet capacity, and existing ID/slot rows). It rejects duplicate IDs and slots, refuses missing baselines, and appends verified canonical IDs after the highest occupied cell. Synthetic tests verify 376 positions remain unchanged and sheet 101 extends capacity. It has not fabricated or changed the real 376-player manifest.

Phase 1 remains open until the actual original mapping, backup and migrated repository are verified. Staging extraction has fourteen targeted local tests, but no full application suite or real approved sheet test yet. No asset permissions, database records, routes, existing pictures or production service settings were changed.

## Backup gate and automated checks
Run the read-only validator only on an authorized actual backup and a verified manifest containing version 5, sheet capacity, entries with canonical SH ID, sheet/cell and exact SHA-256.

```bash
node scripts/verify-player-factory-backup.mjs ORIGINAL_BACKUP_DIR VERIFIED_MANIFEST_JSON EXPECTED_COUNT
node --test tests/player-factory-*.test.mjs
```

The validator rejects missing, duplicate, altered, non-RGBA, unassigned or unsafe files, and never mutates the directory. An approval or a valid hash does not establish image rights, likeness or kit accuracy. Fourteen synthetic tests pass locally; the actual 376-player backup and registry remain unverified. A path-scoped CI workflow runs the review tests using the existing lockfile with read-only permissions; it has no deployment or production credentials.

## Canonical registry counts, without private data
The old source main path history has no commits for `manifest-100.json`, `sheets/manifest-100.json`, `data/player-avatars` or `data/player-avatars-backup`. The earlier 376 figure was a reported planning baseline, not a verified artifact. The private migrated repository main `d6a9e6c` and its running deployment match; its data folder also lacks the manifest/backup.

The existing permanent registry is `idReg` in the application database, persisted through the existing external Neon `kv` store. Public source routes support exact individual lookup but not a read-only aggregate/export. Do not download the full database. A trusted owner-side read-only export may project only `players` (internal_player_id, public_player_id, verification_status), matching `pub` index, and `ext` (entity_type, internal_entity_id, source_provider, external_source_id); omit contact, user, name and identity-key records. Keep even this minimized input private. The audit returns numeric counts only and does not create IDs, assign sheets, or establish avatar approvals.

```bash
node scripts/audit-player-identities.mjs AUTHORIZED_SANITIZED_IDREG_JSON
node --test tests/player-factory-*.test.mjs
```

Missing registry means UNKNOWN, not zero. Malformed/ambiguous links produce HOLD. An actual approved source registry and an original immutable per-player slot/hash backup (if one ever existed) are separate requirements. Seventeen targeted synthetic tests passed locally; existing production code remains unchanged.

## Owner-approved genuinely new baseline (Dec 23 IST)
The owner approved a new verification-first mapping, not recovery of the unproven 376 slots. The read-only SQL `scripts/project-verified-player-ids.sql` must be executed through an authenticated session on the confirmed Scoring Heroes Neon database (not the independent Scoreline database). It projects only the public IDs of verified canonical players with unique external links, the registry-present flag, integrity error count and eligible count. Do not run SELECT * on kv, download the underlying database, share tokens or commit the live projection. In synthetic isolated PostgreSQL tests the projection excludes private name/contact/user data, rejects ambiguous links and detects missing registry.

The exported projection can initialize a separately named private manifest with `createNewBaseline(projection,{mode:'new-verified-baseline',legacyAssetsUnchanged:true})`. Sorts canonical IDs once and allocates 16 fixed slots per sheet; later additions use the existing append-only helper. A zero eligible count, unavailable registry, duplicate ID, integrity errors or unapproved source is a HOLD, not permission to generate anonymous player IDs. Write to a new private path with exclusive creation only; do not copy or overwrite any existing images. This is a slot assignment, not an image or likeness approval. No actual production mapping or manifest has yet been created.
