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
