# SH Scoreline scorer forwarding

Required server-only settings on the Scoring Heroes scorer service:

- `SCORELINE_BRIDGE_URL=https://sh-scoreline.onrender.com`
- `SCORELINE_BRIDGE_SECRET`: exact same secret already on SH Scoreline. Never expose it to a browser client, repository, or log.
- Existing `DATABASE_URL`: do not replace it. The outbox uses per-match `scoreline-outbox:v1:<id>` keys in the existing `kv` table with monotonic revisions and a compare-and-set; no new tables or migrations.
- `SCORELINE_BRIDGE_FIXTURES_JSON`: explicit public match allowlist. Leave unset before a real fixture is approved. Don't include practice or private matches.

For a world-scoring fixture, the shape is:

```json
{"<realMatchId>":{"source":"wbb","fixture":{"id":"<sameRealMatchId>","name":"<official public match name>","teams":["<team A>","<team B>"],"dateTimeGMT":"<actual ISO 8601 timestamp with timezone>","matchType":"<actual format>","matchStarted":true,"matchEnded":false},"innings":[{"key":"<exact scorer innings key>","team":"<actual batting team>"}]}}
```

For a shared scorer fixture use `source:"shared"` and the exact public match identity and timestamp; the feeder then reads the recorded innings, deliveries and status from that match's shared score saves. A fixture's declared teams must match the public team names as scored. Never infer a total from a part-inning, missing innings/timestamps, non-six-ball formats, or score adjustments unsupported by the receiver.

A stored snapshot remains pending until a matching 200/revision acknowledgment; old or duplicate ACKs cannot remove another revision. Retryable failures use capped backoff. HTTP 400, 404, 409, 413 and 422 hold that fixture queue for reconciliation. Do not clear a held queue or reset its sequence blindly. Do not delete the allowlist entry for a fixture that still needs its queue drained. The current per-match limit is 64 pending revisions or about 16 MiB of snapshots; capacity errors leave already persisted updates intact and do not intercept the scorer's own save. Outbox DB downtime can prevent newly entered updates from being queued; errors are logged, and this does not convert the scorer's existing debounced account/match database save into a cross-service transaction.

The local JSON sidecar is for unsandboxed development only; production on Render fails closed when the PostgreSQL connection cannot be initialized. On success the scorer waits only for durable enqueue (bounded wait), never for remote delivery or its retries. In local QA set `SCORELINE_TEST_RECEIVER` to the Scoreline test checkout to run the route-level integration test; the test spawns disposable local services and storage and writes no live data.
