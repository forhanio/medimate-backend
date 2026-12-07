# MediMate v1.0 — Project Status and Release Readiness

The current assessment is in [Final submission status](FINAL_SUBMISSION_STATUS.md)
and the [full feature audit](FULL_FEATURE_AUDIT.md). The material below records
an earlier verification snapshot.

**Snapshot date:** 2026-12-07 (Asia/Dhaka)

**Workspace:** Flutter Android client plus Node.js/Express API

**Release state:** Staging build available. Hosted and production acceptance pending.

## 7 December 2026 handoff

The public Render staging API, database health, and pharmacy list returned
HTTP 200. Community posts, admin overview, and prescriptions returned HTTP 401
without a Firebase token. The live health response omitted a revision, so the
deployed commit could not be identified. The Android draft records 14 earlier
cloud checks with successful results. The read-only `npm run check:staging`
command also supports authenticated checks with synthetic Firebase tokens.

Current verification passed 612 backend tests, 309 Flutter tests, 7 native
Android tests, and 4 scanner evaluation-tool tests using synthetic fixtures.
Flutter analysis reported no issues. The staging APK and AAB signers had the
same SHA-256 certificate fingerprint. The build uses the existing staging
Render URL. The Firebase Android configuration for production was absent.

| Workspace artifact | SHA-256 |
|---|---|
| `medimate_app/build/app/outputs/flutter-apk/app-staging-release.apk` | `0a65c99383f9b4c1c9508090d574bf1629628ad9543fe3b8d69b40967f2b55fd` |
| `medimate_app/build/app/outputs/bundle/stagingRelease/app-staging-release.aab` | `e5a2351394ffa3a22ac06507619617c02d61d59958e79ba4da3ee2dbf0d77785` |

The source package is `submission_packages/MediMate_Full_Project_20261207_r2.zip`.
It includes both projects and omits environment secrets, signing material,
Google Services JSON, build outputs, and databases. Use the APK and AAB above
as separate staging artifacts.

| Workstream | Verified in this workspace | Remaining release acceptance |
|---|---|---|
| Community posts and reactions | Backend and Flutter automated coverage. Live unauthenticated route returned 401. | Exercise synthetic posts, comments, reactions, refresh, reports, and moderation with two authenticated staging users. |
| Pharmacy reviews | Backend and Flutter review submission, readback, and conflict coverage. | Submit a staging review, verify the displayed aggregate from another account, and check the duplicate response. |
| Prescription cloud storage | Supabase private bucket adapter, Firebase ownership checks, and Android deletion flow. Tested PostgreSQL persistence and deletion retry with a mocked Supabase API. | Provision the private bucket and server key, apply migration 008, deploy, and test real upload, readback after redeploy, cross-account denial, and object deletion using synthetic files. |
| Advanced reminders | Android 13 test package verified permission gating, refill delivery, deduplication, account cleanup, and one dose notification. The dose was posted about 104 seconds after its scheduled time. | Verify timing tolerance, the full staging Flutter workflow, reboot, OEM battery modes, and long-running delivery. |
| AI Health Assistant | Backend rejects requests without consent. PostgreSQL shares the per-user request limit across API instances, verified with concurrent database sessions. | Apply migration 009, configure an approved provider/model, and run the clinical and privacy acceptance for synthetic prompts. |
| Admin moderation | Allowlist, reporting, account controls, and audit covered by isolated PostgreSQL and Flutter tests. Live unauthenticated request returned 401. | Use a staging admin and ordinary account to verify access, moderation, and the matching audit entry. |
| Security and monitoring | Sanitized unexpected server errors and API revision support. Live health checks passed. Production dependency audit returned zero advisories. | Confirm credential rotation in Supabase and Render, then verify deployed revision, alert configuration, log retention, and runtime privileges. |
| Backup and recovery | Disposable PostgreSQL and matching synthetic prescription file restored together. Migration history 001–009, restored record size, and file bytes verified. | Verify hosted backup retention and restore both database and Storage objects into an isolated recovery environment. |
| Android production release | Staging APK and AAB built with the existing signing key and verified. The production build requires a dedicated Firebase project. | Configure the approved production Firebase project and matching API, then build and smoke-test the production APK and AAB. |
| AI Medicine Scanner | The evaluation utility is available. | Supply a licensed model and dataset, preprocessing contract, and clinical validation evidence before app integration. |
| Documentation and submission | Source submission archive and setup, deployment, recovery, and release instructions prepared. | Check the package against the instructor's rubric and attach final production acceptance evidence when available. |

Follow [the deployment guide](DEPLOYMENT.md#supabase-prescription-storage),
[the Android device procedure](../../medimate_app/docs/ANDROID_NOTIFICATION_DEVICE_ACCEPTANCE.md),
and [the AI acceptance protocol](AI_HEALTH_ASSISTANT_ACCEPTANCE.md) for
the remaining hosted and device checks.

The sections below retain the 6 December 2026 verification baseline.

## Architecture

```text
Flutter Android app
  ├─ Firebase Authentication
  ├─ HTTPS REST API (required for release; no verified release endpoint)
  └─ Local Android dose reminders and refill alerts

Node.js / Express API
  ├─ Firebase Admin token verification
  ├─ PostgreSQL 18
  └─ Private prescription storage (local filesystem implementation)
```

The client and API are separate Git repositories in this workspace. The
backend must resolve identity and ownership server-side; client-supplied user
IDs are not authorization.

## Current verification

| Check | Result | What it establishes |
|---|---|---|
| Backend automated tests | **604 passed, 0 failed** | Final `npm run test:isolated` created the disposable `medimate_integration_test` database on loopback with temporary credentials, applied migrations 001–007, ran the 9 medicine PostgreSQL integration tests first (9 passed), admin moderation PostgreSQL integration (1 passed), and the complete backend suite (604 passed). Includes five local-demo startup guard tests; no existing database was used. |
| Local development demo startup | **IMPLEMENTED; preflight blocked** | `npm run demo:local` performs a read-only identity/history preflight and starts only a loopback development API. Automated tests cover environment rejection; an execution attempt stopped at local PostgreSQL preflight and started no server. It is not cloud hosting. See [local demo guide](LOCAL_DEMO.md). |
| Local development Android configuration | **BLOCKED** | The matching development Android Google Services file is absent. The existing staging configuration is untracked and was not read, modified, or packaged. Supply the approved dev-client config locally before authenticated Android demo use. |
| Full source project archive | **VERIFIED** | `submission_packages/MediMate_Full_Project_20261206.zip` passed ZIP CRC and required-file checks; it contains both source trees, migrations, tests, safe example configuration, setup/deployment documentation, and ERD. Environment secrets, Google Services JSON, keys, local databases, backups, build/ephemeral outputs, and APKs are excluded. |
| Instructor submission archive | **BLOCKED / REQUIREMENTS UNKNOWN** | The pre-existing archive passes ZIP integrity, but no instructor rubric or required-content specification was found. It was not overwritten or represented as compliant. |
| Staging backend / device connectivity | **BLOCKED / NOT RUN** | No staging backend was started, ADB forwarding was not changed, and no staging Firebase/database resources were touched. Live staging acceptance requires approved staging credentials and an available backend endpoint. |
| Disposable database migration verification | **Passed; temporary cluster removed** | Verified migration history `001`–`007`, nullable `numeric(12,3)` refill threshold and nonnegative-or-null constraint, preservation of a pre-existing medicine row, atomic failure on replay of one-shot migration 005, preservation of an existing post as visible under migration 006, existing users defaulting to `ACTIVE` under migration 007, rejection of an unaudited account-status change, and audit-log mutation restrictions. The script did not connect to `medimate_db`, `medimate_dev`, or `medimate_staging`; no existing database was queried or changed. |
| Isolated PostgreSQL backup/restore drill | **Passed; synthetic data only** | `test:isolated` creates a custom-format dump inside the mode-`0700` temporary test root (umask `077`), verifies the archive, restores it into a second disposable database, and checks migration history plus synthetic medicine/post rows. This does not verify a hosted backup target or prescription-volume backup. |
| Backend dependency audit | **0 vulnerabilities** | `npm audit` and production-only audit after lockfile remediation |
| Production backend container | **Build/preflight passed; Render DNS blocker external** | Non-root image built; isolated no-network run correctly refused to start without PostgreSQL; no public port was opened. Production startup preserves verified TLS and reports `error_code=DNS` if the Render `DB_HOST` cannot resolve. A Supabase hostname or Render environment correction must be performed in provider dashboards, not by this repository. |
| Flutter production API URL | **IMPLEMENTED and locally tested** | `MEDIMATE_API_BASE_URL` is accepted at build/run time, release builds require absolute HTTPS, debug builds may fall back to loopback, and trailing slashes are normalized. |
| Flutter static analysis | **No issues** | `flutter analyze` from `medimate_app` |
| Flutter automated tests | **304 passed** | Final `flutter test` from `medimate_app`; includes the AI assistant retry regression and existing family, report/export, pharmacy, prescription, reminder, admin, community, and routing coverage. |
| Focused feature acceptance suite | **235 passed** | Latest `flutter test test/features`; includes family add/edit-route refresh, selected-patient report/export, and pharmacy review submission/conflict acceptance tests |
| TFLite evaluation-tool tests | **4 passed** | Standard-library tests validate the TFL3 identifier preflight, CSV validation, abstention accounting, and metric arithmetic using synthetic fixtures only |
| Android staging debug APK | **Built; not installed or release-signed** | Final `flutter build apk --debug --flavor staging --target lib/main_staging.dart` passed. Output: `medimate_app/build/app/outputs/flutter-apk/app-staging-debug.apk`; this is not a release artifact or device acceptance. |
| Android native notification/alarm tests | **7 passed** | `:app:testStagingDebugUnitTest` with Robolectric covers Android 13 notification permission gating, refill notification deduplication/restock/re-alert, owner-switch and sign-out cleanup, dose alarm plan replacement, known-dose notification delivery, and boot receiver rescheduling. These are simulated platform tests, not device delivery checks. |
| Flutter/Dart analysis and source hygiene | **Passed** | `flutter analyze`, `git diff --check` in both nested repositories, Python utility tests, and isolated PostgreSQL script syntax check |
| Read-only security review | **No confirmed actionable findings in reviewed scope** | Reviewed authentication/authorization, migrations, database/audit controls, prescription handling, AI endpoints, and the added refill notification bridge. This is not a penetration test or verification of live deployment configuration. |
| Local secret/signing configuration audit | **Workspace review complete; deployment review blocked** | Backend `.env` and Android signing properties are mode `0600` and git-ignored; the referenced keystore exists with mode `0600`. The workspace scan found Firebase client configuration only, not a service-account/private-key file. Staging Dart options and Android `google-services.json` match each other; production and staging client projects differ, while development `.env` is not staging-aligned. No secret values were printed. |
| Android build configuration | **Inspected; release not built** | `staging` flavor has a separate application ID suffix. Both flavors currently use the same local `medimateRelease` signing configuration; confirm this is intentional before release. Local signing material is present, but no HTTPS API base URL is configured; debug APK only was built and not installed. |
| Android signing policy | **Current identity preserved; sharing requires release-owner confirmation** | Until an owner approves a different update path, preserve the existing keystore and certificate for both current application IDs; never generate or substitute a key during this work. Staging and production packages are distinct, but the shared signing configuration means release signing should remain with the authorized key custodian; do not copy the production key into staging CI or distribute it. A separate staging key would require explicit approval and an update-compatibility plan for already-installed staging builds. |
| Staging backend runtime Firebase project | **Blocked / not independently verifiable** | The owner reports `medimate-staging-forhan` as the intended staging project ID, but no local staging backend process or approved HTTPS endpoint exists to verify its runtime identity. No secure synthetic-token harness is available. The development `.env` project ID is not staging evidence and was not changed. |
| Live database permissions | **Not verified** | No existing database was queried. Isolated PostgreSQL tests verify app-role audit restrictions and the account-status audit trigger; staging role inheritance and privileges remain an operator preflight. |
| Android device functional acceptance | **Not performed** | Read-only ADB checks found an attached Android API 33 device with both MediMate package IDs installed; `POST_NOTIFICATIONS` is granted to the staging package. No app was launched, installed, or modified and no data was touched. Permission UI, background delivery, reboot recovery, and OEM battery behavior still need an approved device run using the [procedure](../../medimate_app/docs/ANDROID_NOTIFICATION_DEVICE_ACCEPTANCE.md). |
| HTTPS staging API / signed release APK | **Blocked** | The owner confirmed no approved HTTPS staging URL is available. No endpoint was invented or exposed, and no signed APK was built. |
| Database migration applied to a live target | **Not verified** | Migration files exist; no live schema was queried |
| Real development Firebase token rejected by staging API | **Blocked** | Local Firebase Admin/auth tests passed 13/13, including refusal to reuse an Admin app across project IDs. The owner confirmed no HTTPS endpoint; no secure synthetic-token harness is available and the live check is not authorized. Follow the [identity and rejection procedure](STAGING_FIREBASE_IDENTITY_ACCEPTANCE.md) when these prerequisites exist. |
| Production PostgreSQL TLS startup gate | **Code/test verified; live handshake not verified** | Production requires certificate-validated TLS and probes the database before listening; no hosted database was available |

The user previously reported a 7/7 device checklist; its functional checks
were not repeated in this session and are not counted as current verification.

## Feature inventory

Status labels distinguish implementation evidence from release acceptance:
`TESTED` means current local automated evidence passed; `IMPLEMENTED` means
code exists without sufficient automated evidence; `PARTIAL` means some
acceptance conditions remain; `BLOCKED` means a real external asset or service
is missing; `NOT IMPLEMENTED` means no working module exists. Passing a local
test does not establish live deployment or device acceptance.

| # | Feature | Current evidence/status |
|---:|---|---|
| 1 | Firebase login / registration | **TESTED** — Firebase-backed auth routes and client flows have local automated coverage; real staging identity acceptance remains separate. |
| 2 | Email verification | **TESTED** — backend enforcement and Flutter routing/verification flows have automated coverage. |
| 3 | User profile / account sync | **TESTED** — account sync and profile ownership paths are covered locally. |
| 4 | Unique username / availability | **PARTIAL** — API availability and atomic claim paths exist; Android duplicate/race E2E is not verified. |
| 5 | Patient profile management | **TESTED** — API ownership and patient CRUD paths have backend/Flutter coverage. |
| 6 | Family member management | **PARTIAL** — shared patient CRUD, family filtering, delete confirmation and linked-record rejection are covered by widget/API tests; connected-device acceptance remains. |
| 7 | Medicine CRUD | **TESTED** — repository/API and Flutter list/form flows are covered locally. |
| 8 | Medicine stock tracking | **TESTED** — PostgreSQL quantity/validation tests and Flutter quantity rendering are covered. |
| 9 | Prescription management | **PARTIAL** — metadata, authenticated upload/read APIs, picker, viewer, and document handling are tested locally; live durable-storage E2E is gated. |
| 10 | Prescription storage | **PARTIAL / ephemeral Render risk** — private filesystem implementation and local retrieval remain tested, but Render Free storage is not durable across service redeploy/instance replacement. Cloud object/persistent-volume provider, credentials, encryption, backup, and restore are unverified; uploads remain disabled. |
| 11 | Daily / weekly schedules | **TESTED** — schedule API, timezone, recurrence, and occurrence-planning tests pass locally. |
| 12 | Taken / missed / skipped dose logging | **TESTED** — transactional persistence, duplicate/concurrency, and outcome contracts are covered. |
| 13 | Medication history | **TESTED** — history API/model and dose-log behavior have automated coverage; device acceptance remains. |
| 14 | Medication reminders | **PARTIAL** — bounded planner, sync-plan and MethodChannel contract tests, Android `AlarmManager` bridge, permission request, and reboot restore are covered by Dart and Robolectric tests; actual permission UI, background delivery, and reboot behavior are not device-verified. |
| 15 | Refill alerts | **PARTIAL** — threshold API, low-stock banner, and deduplicated generic Android notification flow on successful medicine-list sync are implemented/tested; inactive medicines are excluded. Robolectric verifies permission gating, deduplication, restock/re-alert, owner switching, and sign-out cleanup; real-device delivery remains unverified. |
| 16 | Nearby pharmacy discovery | **PARTIAL** — local discovery dataset/API and OSM/map service code have tests; data quality, location permission, service availability, and device UX remain. |
| 17 | Pharmacy reviews / ratings | **PARTIAL** — Flutter pharmacy detail/review submission and duplicate-review conflict flows, backend routes, and model/API behavior have local automated coverage; staging data and device acceptance remain. |
| 18 | Community posts / comments / reactions | **PARTIAL** — backend CRUD/reaction tests, Flutter feed pagination, comment/reaction widget flow, SSE-triggered refresh, report flow, and admin moderation are covered locally; live server/device acceptance remains. |
| 19 | Reports / outcomes | **PARTIAL** — aggregation, export, model validation, and report-screen rendering are tested; device visual acceptance and user export acceptance remain. |
| 20 | Maps | **PARTIAL** — OSM map/search and external Maps launch code are tested locally; production key restrictions, provider terms, and device/location acceptance remain. |
| 21 | AI Health Assistant | **PARTIAL** — authenticated consent flow, mocked provider-contract tests, and an in-app explicit retry after provider errors are covered; provider/privacy approval, provider credentials, and clinician safety evaluation are blocked. See [AI acceptance protocol](AI_HEALTH_ASSISTANT_ACCEPTANCE.md). |
| 22 | TFLite medicine recognition | **BLOCKED / NOT IMPLEMENTED** — a scoped workspace search found no `.tflite` model, matching labels, licensed evaluation dataset, or preprocessing contract. Artifact preflight and prediction-scoring tooling are unit-tested; no accuracy is claimed. See [TFLite acceptance protocol](TFLITE_MODEL_ACCEPTANCE.md). |
| 23 | Admin dashboard | **PARTIAL** — allowlisted reports/account moderation, protected-admin checks, append-only audit, and a database guard against unaudited account changes are tested; deployed allowlist and device acceptance remain. |
| 24 | Release / hosting / security / CI | **PARTIAL / BLOCKED** — local config and disposable DB checks exist; HTTPS hosting, live TLS/permissions, backup restore, signed release APK, and production CI remain. |

## v1.0 release checklist

Only items with evidence from this verification are marked complete.

| # | Acceptance item | Status | Evidence / next action |
|---:|---|---|---|
| 1 | Development Firebase token rejected by staging API | **Not verified** | Run with a real development ID token against the deployed staging API; expect HTTP 401. Do not treat the config guard unit test as this check. |
| 2 | Environment / secret review complete | **In progress** | Local ignored `.env`/signing-file permissions and current workspace secret patterns were reviewed without printing values. Repository history, deployment secret store, live database roles, CORS allowlist, distributed rate limits, and TLS config still require maintainer/deployment review. |
| 3 | PostgreSQL backup and restore tested | **Partial** | Synthetic disposable-database dump/restore passed. A staging backup target, protected retention, restore drill with an approved staging backup, and private prescription-volume backup remain unverified. |
| 4 | Stable HTTPS backend with access controls | **Blocked** | Choose/provision a stable host, TLS, firewall/proxy policy, health monitoring, and database access controls. |
| 5 | Patient and medicine workflows tested on device | **Not verified** | Run create/read/update/delete and ownership cases on a connected Android device. |
| 6 | Dose schedule and log tested on device | **Not verified** | Exercise daily/weekly schedules, timezones, outcomes, and history on device. |
| 7 | Prescription upload/download full flow verified | **Not verified** | Staging/production upload has a separate opt-in; validate the durable private volume, backup/restore, and owner-only live flow before enabling it. |
| 8 | Notifications, reports, and pharmacy scope accepted | **Not verified** | Perform device checks and explicitly sign off v1.0 scope; test background/reboot/permission behavior. |
| 9 | Signed staging release APK created | **Not verified** | Build with approved signing material; no APK was generated in this verification. |
| 10 | Staging Firebase project verified in release build | **Not verified** | Confirm app and backend Firebase project IDs match using actual staging credentials/tokens. |
| 11 | Release APK uses the real HTTPS API | **Blocked** | Supply a deployed HTTPS API URL and build with `MEDIMATE_API_BASE_URL`. |
| 12 | Final Android smoke tests pass | **Not verified** | A device is attached, but smoke tests need the real HTTPS API and were not run. |
| 13 | README and environment setup guide updated | **Complete** | Backend and Flutter READMEs link the [local demo guide](LOCAL_DEMO.md); existing deployment, architecture, ERD, and acceptance documents remain available. |
| 14 | API documentation and database ERD reviewed | **In progress** | Migrations 006–007, community reports, account moderation, and audit records are documented; the ERD still needs maintainer review. |
| 15 | Git changes reviewed and release tagged | **Not complete** | Both nested Git worktrees contain pre-existing uncommitted changes. Review and tag only after maintainers approve the combined diff. |
| 16 | Demo guide and final project report prepared | **Not complete** | Prepare after device acceptance; include only reproducible evidence and known limitations. |

**Verified release checklist total: 1/16.** This is not a feature-completion
percentage.

## Recommended remaining work

### Release blockers

1. Provision HTTPS staging API and confirm staging Firebase project alignment.
2. Execute the real cross-project token rejection test; capture sanitized
   status-code evidence only.
3. Complete deployment secret/network review and database/storage
   backup-restore drill.
4. Verify the durable private volume and owner-only prescription upload and
   download against the actual staging API.
5. Produce a signed staging APK using approved local signing material after
   the real HTTPS API URL is available.
6. Run Android smoke tests for auth, patient/medicine, dose history,
   prescriptions, notifications, reports, pharmacy, and community.
7. Review existing Git changes as a maintainer and create the release tag only
   after approval.

### v1.0 functional closure

- Username registration/claim E2E and duplicate/race behavior.
- Family member add/edit/delete acceptance.
- Reminder delivery, permissions, background execution, and reboot behavior.
- Device-test refill permission, delivery, deduplication, and restock/re-alert
  behavior; explicitly accept or defer this v1.0 workflow.
- Pharmacy data quality, location permission, maps key restrictions, and
  reviews UX.
- Community live-update behavior and device acceptance; the local reporting and moderator action workflow is implemented and tested.
- Report date filters, chart readability, empty/error states, and export scope.

### Advanced features and external dependencies

- **AI Health Assistant:** local feature and API contract tests exist. It
  remains partial until an approved provider/model is configured and real
  safety/privacy acceptance is completed. Provider credentials were not
  available during this verification.
- **TFLite medicine recognition:** blocked until a genuine model and dataset
  with usage rights and evaluation labels are supplied. Do not report medicine
  identification without validated inference and accuracy evidence.
- **Admin dashboard:** partial. The allowlist-protected dashboard supports
  community report review, hide/dismiss/restore actions, account search and
  suspend/restore, protected administrator accounts, and append-only audit
  records. Local backend, disposable PostgreSQL, and Flutter widget tests
  cover the account flow; deployed administrator allowlist configuration and
  device acceptance remain unverified.
- Advanced analytics, multimedia education, and CI/CD remain separate
  implementation workstreams.

## Safe release commands

Run commands from the correct nested project; there is no top-level Git or
package root in this workspace.

```bash
cd medimate_backend && npm test
cd medimate_app && flutter analyze
cd medimate_app && flutter test
```

Only after a real HTTPS staging API and approved signing configuration are
available:

```bash
cd medimate_app
flutter build apk \
  --flavor staging \
  --target lib/main_staging.dart \
  --release \
  --dart-define=MEDIMATE_API_BASE_URL=https://YOUR_STAGING_HOST
```

Do not substitute a placeholder URL for the final APK. Android signing keys,
local environment files, and Firebase credentials must stay out of source
control and logs.
