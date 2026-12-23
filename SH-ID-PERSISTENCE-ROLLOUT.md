# SH-ID persistence repair — review only

The current old and migrated servers both cache `db` in memory and asynchronously overwrite the complete `kv['db']` JSON row. Two services that loaded the same old state can erase another writer's newer `idReg`. This is reproducible independently; the exact cause of the prior production transaction disappearance is not established.

The new adapter uses `kv['sh-id-registry-v1']` independently of the account snapshot. Each operation reloads, modifies through the existing ID allocator, then uses a single PostgreSQL compare-and-swap update; conflicts retry from the newest committed row. An absent row, exhausted retry or database outage cannot issue a new ID. The existing ID format and matching rules are preserved.

## Coordinated cutover (not yet performed)

1. Confirm exact source commits and all active writers (including previews, other clients and background jobs). Prove old registry and backup identical; retain complete immutable baseline. Isolate CI and PR previews from the production DB.
2. Deploy compatible source to each writer with `SH_ID_REGISTRY_MODE=hold` during the transition. Hold stops new ID allocation and linking only; scoring/live fixtures still work. Legacy mode is the default before rollout. Confirm no unpatched writer can issue an ID.
3. From a verified live registry snapshot, initialize the dedicated row in a single transaction. Never overwrite a pre-existing dedicated row. Compare all original player, match, sequence, key, external-link and audit entries. Do not use the private production payload in a Git repository.
4. Switch all ID-serving applications to `durable`. Test authorized lookup, allocation/linking with a synthetic isolated database, real service health, and preservation of prior IDs. Only then issue the approved adult player IDs transactionally against the dedicated row, with count/link/index guards and independent readback after ordinary account writes.
5. Revert to hold if any check fails. Never go back to legacy issuance after the dedicated row has accepted an ID. Retain both copies and do not erase either. Old registry rows and existing match/account data must not be rewritten as a side effect.

This is specifically the ID registry repair, not a fix for unrelated concurrent writes to other fields of the legacy database snapshot. A complete end-to-end deployment must verify both production repositories and previews. No production migration, issuance, or permission change is represented by this review.
