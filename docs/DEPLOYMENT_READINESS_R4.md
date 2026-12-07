# MediMate r4 deployment and rollback review

Render serves `2e695d6452d17b53318f84576e0d76114d4c3a26`. The backend
worktree uses this same Git base with local changes, and the Flutter
worktree uses `c28bc5f1d88e258d513f844a9760ba238eeec162` with local changes.
The r4 ZIP includes the complete reviewed source and patches. The public
health script passed against the expected live revision. All rollout
steps below require the owner's separate approval.

## Backend prerequisites

| Area | Readiness and smoke check |
|---|---|
| Existing storage | Retain the protected Supabase settings on Render. The backend selects cloud storage with `PRESCRIPTION_STORAGE_DRIVER=supabase`, `ENABLE_PRESCRIPTION_UPLOAD=true`, the correct `SUPABASE_STORAGE_URL`, `SUPABASE_STORAGE_BUCKET=prescriptions`, and the backend-only `SUPABASE_STORAGE_SECRET_KEY`. The connector verifies key-name presence. Historical r2 verified owner byte-match and second-account denial. Reconfirm on a signed device with the synthetic file. |
| Schema | The r4 changes require no additional database migration. Keep ledger 001–009. Device registration uses 004 and the AI quota uses 009. Reporting and the ratings stream use existing rows. |
| Pharmacy ratings | `GET /api/pharmacies/:id/rating-events` requires a verified session and an active pharmacy. It sends a ready event and change hints after persisted writes. Within one instance, local delivery works without Firebase RTDB. The official local Firebase emulator verified cross-client hints for comments, reactions and ratings. For a multi-instance rollout, provision the approved server-only `FIREBASE_COMMUNITY_EVENTS_DATABASE_URL` with direct client access denied and test both community and ratings across instances. Older backends give the r4 app a manual-refresh fallback. |
| GraphQL and export | Run the owner, another-account and no-store acceptance checks on the approved destination. Verify `POST /api/graphql` and the monthly Crystal XML endpoint described in API_REFERENCE.md. |
| FCM and Google Maps | Keep the distributed opt-ins disabled until approved runtime checks. FCM needs the matching Firebase project and a consenting test device. The separate Google Maps SDK demonstrator needs a key restricted to the approved Android package and release certificate, as documented in the Flutter repository. |
| AI | Verify an authorized HTTPS endpoint, `AI_MODEL`, `AI_API_KEY`, model account entitlement and billing in the provider dashboard. Use `AI_REQUEST_FORMAT=openai-reasoning` only for the reviewed interface that requires it; standard is the default. Run the credential-safe checker first. Run a permitted synthetic live LLM request only after these configuration checks. |

## Approved deployment procedure

Record the current live deploy ID and its settings through the Render
dashboard. Review the exact r4 Git commit and target service. After approval
and authorized publication of that commit, run:

```bash
render deploys create "$MEDIMATE_APPROVED_SERVICE_ID" \
  --commit "$MEDIMATE_APPROVED_R4_COMMIT" --wait --confirm

MEDIMATE_STAGING_URL="$MEDIMATE_APPROVED_ORIGIN" \
MEDIMATE_STAGING_EXPECTED_REVISION="$MEDIMATE_APPROVED_R4_COMMIT" \
npm run check:staging
```

Follow the public checks with two approved synthetic accounts for
prescriptions, pharmacy SSE and GraphQL ownership. Verify the stable
prescription behavior before promoting. Use only the synthetic account
and record scope authorized for that test.

If rollout verification fails, select the recorded known-good `2e695d6`
deployment in **Render → Deploys → Rollback**. For an API-based rollback,
Render accepts `POST /v1/services/{serviceId}/rollback` with
`{"deployId":"<recorded-known-good-deploy-id>"}`. Use the approved secret
store for request authentication. The API rollback retains auto-deploy
behavior. Confirm the returned deployment and rerun the smoke with
`MEDIMATE_STAGING_EXPECTED_REVISION=2e695d6452d17b53318f84576e0d76114d4c3a26`.
Restore only settings changed by an approved rollout. Leave the historical
synthetic rows and migration history in place.

[Render CLI reference](https://render.com/docs/cli-reference) ·
[Render rollback procedure](https://render.com/docs/rollbacks) ·
[Render rollback API](https://api-docs.render.com/reference/rollback-deploy)
