# r3 backend deployment review

The Render API currently serves revision
`2e695d6452d17b53318f84576e0d76114d4c3a26`. Six current read-only
smoke checks confirmed API/database health and pharmacy listing, plus
unauthenticated community, admin and prescription denial. The local
backend remains on the same Git base with uncommitted deliverables.

## Changes awaiting approval

| Surface | Local verification | Runtime prerequisites and post-deploy check |
|---|---|---|
| GraphQL | HTTP auth, viewer, owned patients and rejected private fields. | After approval, send an approved synthetic token to `POST /api/graphql`. Other-account selector must be rejected; response must be no-store. |
| Pharmacy | OpenStreetMap's explicit 24/7 tag, optional field and stable existing public route tested. | Verify one provider fixture with explicit opening hours, unknown-tag behavior and 24-hour filter. Configure the SDK key separately in Android. |
| Firebase phone | Validation and same-current-user linking built into Flutter. | Firebase fictional-number testing, matching signing fingerprints and exact ADC project, plus verified-email login and unchanged UID. |
| Embedded YouTube | Initial screen and explicit-load setup covered. | On approved Android, open the FDA video, tap Load, verify playback and fallback. |
| Firebase RTDB | Relay contract tested with controlled substitutes. | Enable server-only URL only after config review and an approved isolated database. Verify cross-instance SSE and fallback during relay outage. |
| FCM | Authenticated token ownership and removal tested. | Keep distributed opt-in flag off until the approved backend and device are ready. Send one generic test to a designated device installation without exposure to other accounts. |
| GitHub Actions | Both definitions and their local commands reviewed. | CI has to run on a separately approved remote change. Android signing stays outside CI. |
| Android reminders | Nine native tests cover permission modes, refill, owner switch and simulated reboot. | Verify physical screen-locked time, approximate fallback and reboot only after device approval. |
| Crystal data export | Protected monthly XML, XSD, fixture and month/time-zone tests. | Deploy with current schema, then check owner success, another account 404, and protected local download into SAP Crystal Reports. |
| AI diagnostics | Request shape, safe error categories, timeout and shared quota covered. | Check deployment env and one approved provider response after the correct model/credential is configured. |

No new database migration is required. Crystal uses the existing
patient/medicine/schedule/outcome relationships. Device registration uses
the existing 004 table, the optional RTDB relay stores transient hints
outside PostgreSQL, and AI retains migration 009. Leave production
migrations 001–009 intact.

## Settings and risks

- Preserve the Supabase prescription driver, project, private bucket/key,
  upload flag, TLS and Firebase project settings from the current deployment.
  The distributed Android APK keeps FCM registration and the Google SDK off
  pending approval and credentials.
- The optional `FIREBASE_COMMUNITY_EVENTS_DATABASE_URL` belongs to the
  same approved environment with direct clients denied. Keep unset when the
  RTDB instance is unavailable.
- Configure AI provider values using the approved secret store. Set
  `AI_CHAT_COMPLETIONS_URL`, `AI_MODEL` and `AI_API_KEY`.
  `AI_REQUEST_FORMAT=standard` retains the legacy requests. Choose
  `openai-reasoning` only for a reviewed model that uses
  `max_completion_tokens` and rejects the optional temperature field.
- Preserve the current restricted DB grants and private application
  middleware. Do not expose GraphQL, device registration or the Crystal
  report without the existing verified Firebase/owner checks. Reports are
  date-bounded and no-store. Monitor sanitized provider categories only.
- Check Node/npm lockfile plus the Docker build; the Tailwind compiler is
  a development dependency and is omitted from the container runtime.
  New frontend flags can point to a deployed target only after sign-off.

## Rollout, rollback and smoke

1. Review both verified local patches and CI output. Obtain approval for the
   exact branch/commit, intended Render environment and any environment keys.
   Verify the target revision in Render before promoting traffic.
2. The release owner can deploy the reviewed source to an approved staging
   service. Keep existing migration history. Save the current live deploy
   and approved secret configuration as the rollback target.
3. Confirm public app and DB health, new revision, pharmacy and protected
   401 behavior with `npm run check:staging`. Then use only preapproved
   synthetic identities and routes from the table. The current task does
   not create new live test users.
4. If health/readiness, auth, new report scope, or the existing prescription
   path regresses, return to the known-good `2e695d6` service deployment.
   Restore only config changed during that approved rollout. Re-run the six
   smoke checks and a separate approved synthetic prescription check.
   There is no schema rollback for this source diff.

Provider references:
[OpenAI Chat Completions](https://platform.openai.com/docs/api-reference/chat/create),
[Gemini OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai).
