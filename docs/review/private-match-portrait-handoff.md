# Private match roster and asset handoff

`preparePrivateMatchHandoff(request, principal, ports)` is a read-only server/worker adapter. It is not a route, client bundle, storage implementation, or proof renderer. Pass only the private scope, exact fixture ID, and expected packet revision in the request. The principal comes from the server's authenticated session, never from submitted roster/model data.

The caller supplies trusted, private capabilities:

| Callback | Contract |
| --- | --- |
| `authorizeOwner({principal, matchId})` | Return `true` only if this authenticated owner is allowed to prepare the private fixture. |
| `readCurrentApprovedFixture({principal, matchId})` | Read the currently approved and immutable Match Prep packet for this fixture only. Bump the revision whenever any selection-relevant content or approval changes; do not return a cached historical packet. A player's approved model reference is `{approved:true, assetId, revision}` on that player's trusted XI row. |
| `loadApprovedModel(pin, context)` | Resolve a private storage handle, not download bytes or fetch a URL. Verify that the model exists and has explicit 3D use approval for this fixture/team/player and both revisions. Return the unchanged `{matchId, packetRevision, teamId, playerId, assetId, assetRevision}` pin, plus `{approvedFor3d:true, available:true, visibility:'private', format:'glb', privateHandle}`. The handle is an opaque identifier, not a path, URL, secret, or credential. |

The adapter reads both confirmed elevens from the packet, applies the existing character appearance requirements independently, and reports readiness for each player. A partial result contains no asset handoff. A complete (22/22) `ready_to_render` result contains pinned actor/model bindings for the trusted importer only; never send it to a client or log the bindings. Exact player/team/fixture model checks apply even if the same player appears in another fixture. The adapter rechecks the owner and current revision after storage lookups; use the same pins and revalidate them immediately before resolving the opaque handles for import.

Shared model asset revisions or private handles hold every affected identity. Sharing a rig under distinct approved player models is unaffected.

Selection readiness is **not** proof of appearance, runtime rendering success, or publication approval. The existing independent proof/QC checks still apply after rendering. No storage connector, public route, default fallback, public asset locator, production registration, or real player assets are added by this adapter.

## Private approval after rendering

The server keeps the original `ready_to_render` object in the process that issued it. Give the trusted renderer its private job with the generated `renderRunId`. Its recorded result and the separate independent review must refer to that same run and exact fixture revision. A JSON/deserialized handoff is not accepted as a server job. After restart, issue a fresh handoff and render instead of restoring an approval from a cached handoff.

Call `approvePrivateMatchRender(originalJob, readTrustedProof)` with a server-injected capability, not a proof payload from the browser. The reader uses `{matchId, packetRevision, renderRunId}` to assemble authenticated evidence from the private renderer and independent reviewer. Start with the existing two-team proof schema, but include all 22 actors and 22 independently reviewed likeness rows. Each observed actor adds the GLB actually drawn (`modelAssetId`, `modelRevision`, `modelFormat:'glb'`, `modelRendered:true`); its independent likeness row adds the model asset ID and revision it reviewed. Log and store evidence in the private workflow only. Evidence must come from an inspected render and independent review; echoing selection inputs does not establish either.

The gate rechecks owner authorization and the current fixture revision before reading evidence and before returning approval. It returns only minimal private QC status, identifiers, counts and score or hold reasons, never private asset handles. This check does not persist approval, publish assets, or change any browser selector. The synthetic tests validate the ingress contract; the real authenticated evidence store and renderer are not wired here.
