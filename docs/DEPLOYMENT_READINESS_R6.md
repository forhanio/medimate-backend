# MediMate r6 deployment status

Both GitHub dev branch heads still match the local baselines on 8 December 2026. Backend dev is 2e695d6452d17b53318f84576e0d76114d4c3a26, also the Render revision returned by /api/health. Flutter dev is c28bc5f1d88e258d513f844a9760ba238eeec162. The release includes exact patches and isolated candidate hashes without changing the original Git branches.

Compared with the previously reviewed runtime, r6 adds Cache-Control: no-store to the auth router and changes no migration, database grant, Firebase project or storage contract. The isolated journey exercises actual signed-in Emulator identities and Express/PG without touching cloud state. The public Render smoke was retried after an initial request/validation error and the fresh live checks passed. Hosted CI execution and cloud rollout remain gated by the user's approval. r6 reuses the signed Flutter r5 artifact because its application source is identical.

Promote only the reviewed commit after separate approval and confirm the revision, health, auth scope, private file checks, GraphQL and SSE on the approved target. Record the known-good deployment before changing anything and use that recorded SHA with the dashboard rollback if needed. Never replay migrations 001–009 for this release. The previous [exact approval and rollback procedure](DEPLOYMENT_READINESS_R5.md) remains applicable.
