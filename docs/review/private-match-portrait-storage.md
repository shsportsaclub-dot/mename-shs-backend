# Private portrait worker storage

`privatePortraitWorkerFromEnvironment()` creates the read-only file adapter for an isolated portrait worker. It is not registered in the web server, uses no public avatars or browser sessions, and never returns model locations. The process must be started by the owner-authorized operator and not exposed as a general uploader or network service. These are trusted worker settings, not HTTP parameters:

- `SH_PRIVATE_PORTRAIT_DIR`: absolute, canonical private directory outside the repo and every served location. Use an owner-operated mount with parent paths not replaceable by other actors. The worker requires files and directories owned by its OS user with no group/other permissions. Mount it read-only to the worker; the private prep process owns updates. Use regular files, no symlinks or hardlinks.
- `SH_PRIVATE_PORTRAIT_OWNER_ID`: authorized owner ID, matching the signed manifest exactly.
- `SH_PRIVATE_PORTRAIT_MANIFEST_KEY`: dedicated 32 random bytes (64 lowercase hex digits) delivered out of band to the private prep signer and worker. Do not commit or log it. This is a private worker capability, not an end-user authentication token.
- `SH_PRIVATE_PORTRAIT_FIXTURES`: comma-separated exact allowed fixture IDs. No wildcards.

Store each fixture's single current manifest at `fixtures/<fixture-id>/current.json`. The envelope is `{payload, signature}`. Encode the UTF-8 JSON packet as unpadded base64url for `payload`; `signature` is lowercase hex HMAC-SHA256 of UTF-8 `"SH-private-roster-v1"` followed by a NUL byte, followed by that exact payload string. Write it atomically in the trusted prep process. The signed packet is `{version:1, scope:"private-owner-proof", ownerId, expiresAt, fixture}`. The expiry is an integer epoch in milliseconds, in the future and at most 24 hours away. The request specifies the expected active fixture revision; the worker never selects by newest date or a hardcoded player.

Follow the existing approved Match Prep fixture schema. For each confirmed player, augment their private `model` reference with `{approved:true, approvedFor3d:true, scope:"private-owner-proof", visibility:"private", format:"glb", matchId, packetRevision, teamId, playerId, assetId, revision, kitAssetId, kitRevision, sha256, byteLength}`. The source must have player/model rights for the private 3D workflow. Store the matching immutable bytes at `models/<sha256>.glb`. The signed player identity, rights flag, model revision, embedded kit asset and revision, SHA-256, and exact length must match. Self-contained GLB v2 only, up to 24 MiB per model with a bounded JSON chunk; no external/data URI references. Binary/header and active-scene mesh checks are admission checks, not a complete glTF validator, malware scanner, or likeness review. The real renderer should use a restricted process with no external resource loading.

Trusted worker entry:

```js
const worker = privatePortraitWorkerFromEnvironment();
const job = await worker.prepare({scope:'private-owner-proof',matchId,packetRevision});
if (job.status === 'ready_to_render') {
  // Only the retained in-process job may resolve its own confirmed player IDs.
  const bytes = await worker.readModel(job, playerId);
  // If bytes is null, stop the render; don't substitute a different model.
}
```

The adapter checks the exact signed packet through selection and at model read time; an updated/expired manifest or modified content invalidates the existing job, even if a packet revision was accidentally reused. Handles opaque to the importer are keyed, not URLs or path names. Never return jobs/bytes or write them to a public cache. A successful handoff just means input assets passed admission. An actual independent 22-player renderer proof is still required through `approvePrivateMatchRender`. Synthetic temporary-store tests exercise the configured worker entry. No actual signing, publishing, appointment of a private store, licensed player asset, rendered proof, or web-server integration is installed by this change.
