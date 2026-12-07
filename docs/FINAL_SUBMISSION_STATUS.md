# MediMate r6 final submission status

r6 adds explicit no-store auth responses, a real local Firebase Auth Emulator and PostgreSQL journey, refreshed evidence and a Bengali viva guide. The verified signed r5 Android 1.0.2-staging artifacts remain in use because the Flutter source was unchanged.

- [24 instructor requirements](INSTRUCTOR_REQUIREMENTS_R6.md) · [M1–M14 roadmap](ROADMAP_MILESTONES_R6.md)
- [Fresh regression and coverage of all 32 requested user steps](TEST_REPORT_R6.md)
- [Git and deployment status](DEPLOYMENT_READINESS_R6.md)
- [TFLite feasibility and dependency](TFLITE_MODEL_ACCEPTANCE.md) · [SAP Windows handoff](CRYSTAL_REPORTS_WINDOWS_HANDOFF.md)

The release includes MEDIMATE_VIVA_PREPARATION.md with 70 Bengali answers and a nine-minute demo. Directory cleanup inventory and deletion approval are maintained outside the submission. The live backend is unchanged. Physical Android and cloud acceptance remain separate from the local journey.

## Earlier r5 release evidence


The r5 release includes a signed Android build, monthly Crystal XML export, Windows SAP handoff, project report, vector ERD and updated acceptance matrices. It retains r4 as a verified fallback. Live Render remains on `2e695d6`.

- [Instructor matrix](INSTRUCTOR_REQUIREMENTS_R5.md) records 7 complete and verified, 12 implemented awaiting final acceptance, 2 partial, 2 blocked and 1 awaiting instructor specification.
- [Roadmap M1–M14](ROADMAP_MILESTONES_R5.md) records M1 verified, M2/M4/M5/M7 implemented awaiting final acceptance, M3/M6/M8/M9/M11/M12/M13/M14 partial and M10 blocked.
- [r5 regression and signed build](TEST_REPORT_R5.md) records 626 backend, 319 Flutter, 9 native Android and 9 Python test passes plus Firebase Auth/RTDB emulator and live public checks.
- [Deployment readiness](DEPLOYMENT_READINESS_R5.md) describes remote Git checks, live-versus-local feature scope, configuration and rollback. Production push, rollout, migrations, data and device writes remain approval-gated.
- [Model feasibility](TFLITE_MODEL_ACCEPTANCE.md) lists inspected licensed catalogs and the missing independent package labels/groups. The new training gate retains evaluation on failure and restricts model export. No offline classification result is claimed.
- [Crystal Reports handoff](CRYSTAL_REPORTS_WINDOWS_HANDOFF.md) documents Flutter export, typed sample and licensed Windows verification. An actual SAP .rpt and exported PDF remain the Windows acceptance requirement.

The sole attached Android device has a different-certificate staging install. Preserve that installation and verify physical activity on a separately approved clean device. Cloud push, signed YouTube playback, signed prescription acceptance and physical lock/reboot checks remain open. A genuine AI response needs approved provider access and model configuration.

## Earlier r4 acceptance


Prepared for 8 December 2026. r4 is verified for a source and signed-build
submission with the acceptance limits below. Render continues to serve
`2e695d6452d17b53318f84576e0d76114d4c3a26`. The new backend source is
included for local demonstration and approved future rollout.

## Instructor and roadmap evidence

- [Original instructor requirements](INSTRUCTOR_REQUIREMENTS_R4.md) records
  **7 verified, 12 implemented with final acceptance pending, 2 partial,
  2 externally blocked and 1 awaiting an instructor specification**.
  The original embedded-map minimum passed locally. The proposal's separate
  Google Maps SDK runtime remains pending.
- [M1–M14 roadmap](ROADMAP_MILESTONES_R4.md) records M1 verified,
  M2/M4/M5/M7 implemented with final acceptance pending,
  M3/M6/M8/M9/M11/M12/M13/M14 partial and M10 blocked.
- [Final test report](TEST_REPORT_R4.md) contains actual results, the
  Android package and signing record, and the scope of each check.
- [Deployment and rollback review](DEPLOYMENT_READINESS_R4.md) lists the
  exact approval-gated next release and smoke procedure.
- [SAP Windows handoff](CRYSTAL_REPORTS_WINDOWS_HANDOFF.md) contains
  the licensed runtime workflow and synthetic XSD/XML. The Linux bridge
  and Tailwind reviewer passed. An actual report file and SAP-exported
  PDF require the licensed Windows environment.
- [TFLite acceptance work](TFLITE_MODEL_ACCEPTANCE.md) records the
  dataset-access blocker, executable preflight and held-out evaluation
  contract. A model, labels and independent accuracy evidence remain open.

## Changes and preservation

r4 adds authenticated live pharmacy-rating refresh, a cancellation-aware
Flutter listener, Firebase phone retry protection, and signed build
`1.0.1-staging` (version code 2). Local test results are 626 backend,
316 Flutter, 9 native Android simulator tests and 8 Python checks.
The six current live public checks, Firebase Auth Emulator email/phone,
and actual Firebase Database Emulator comments/reactions/ratings passed. A sustained live AI provider response remains pending
approved provider access. Historical consent and rate limiting passed.

The FDA YouTube player and Google SDK are separate device checks. Firebase
push is opt-in and disabled in the signed submission pending an approved
delivery test. The currently attached phone's debug certificate differs
from r4. Use a clean device for signed startup, Firebase log-in/out and
Android prescription/notification acceptance.

Production migration files 001–009, Render configuration, cloud data,
prior reports and r3 artifacts were preserved. The residual synthetic test
rows were left in place. The approved 45,001-byte plaintext dump cleanup
remains pending authenticated comparison with the encrypted archive.
No cached GPG passphrase was available, and both files remain outside the
submission. Use a secure local passphrase entry when verifying the exact
archive.

Submit the r4 Instructor Submission ZIP for the deadline. It includes
the source, signed APK, rubric/roadmap, demonstration guide, and blocker
evidence. The Full Project ZIP also includes the signed AAB. An honest
demonstration can show verified local and live surfaces alongside the
remaining device, SAP, AI provider and model requirements.

## Earlier r3 evidence


**Submission:** 8 December 2026. **Evidence:** 7 December 2026, Asia/Dhaka.

**Verdict.** The signed staging demonstration and source packages are ready
for academic review. Full instructor compliance remains open. The mandatory
scanner has no validated on-device model, several required integrations are
unavailable or incomplete, and the current signed app still needs a clean
Android installation and authenticated walkthrough. The deployment remains
on backend revision `2e695d6`.

## r3 delivery summary

The [24 exact instructor requirements](INSTRUCTOR_REQUIREMENTS_R3.md) and
[M1–M14 milestone matrix](ROADMAP_MILESTONES_R3.md) are the acceptance
records for r3. See the [deployment review](DEPLOYMENT_READINESS_R3.md)
and [synthetic cleanup review](SYNTHETIC_CLEANUP_REVIEW.md) before approving
any live changes.

r3 adds the [scalable PDF ERD](database/diagrams/MediMate_Database_ERD.pdf),
the owner-scoped monthly Crystal XML export and structured Windows
handoff, a verified offline Tailwind review page, a specimen-grouped
TFLite training/preflight pipeline, provider diagnostics and a build
guard for the restricted Android Maps key.

## Instructor requirement compliance

| Requirement | Implementation and evidence | Final status |
|---|---|---|
| JWT / Firebase email verification | Flutter Firebase email/password flows, verified-email route and API guards. Node validates Firebase ID tokens and revocation. The live API verified two synthetic JWTs and synchronized both profiles. Registration and verification-link UI are locally covered; this live run used Firebase Admin-created verified synthetic accounts. | IMPLEMENTED BUT NOT VERIFIED end to end for email delivery/Android |
| Firebase phone verification | Profile opens an explicit SMS-linking flow for the already verified email account. Flutter validates the number, handles SMS callbacks and links the credential to the same account. Widget regression validates malformed input. Device SMS and signing configuration still need acceptance. | PARTIALLY IMPLEMENTED |
| Real-time username availability | Flutter asynchronous availability, atomic server-side username claim and unique database constraint. Auth and username integration tests cover availability, duplicates and ownership. | IMPLEMENTED BUT NOT VERIFIED on the final device build |
| Flutter | Flutter 3.47.5 app with staging and production flavors, App Router, screens and widget tests. The signed staging artifacts were built and their signatures checked locally. | COMPLETE AND VERIFIED for build and toolkit |
| Node.js / Express | HTTPS REST service and a new authenticated GraphQL query router. The public Render revision passed health and readiness. | COMPLETE AND VERIFIED for the deployed REST baseline |
| PostgreSQL | Supabase PostgreSQL migrations 001–009 confirmed live. Local disposable PostgreSQL ran migration, integration and recovery tests. | COMPLETE AND VERIFIED |
| Firebase Realtime Database | A backend-only relay now forwards opaque community updates between SSE instances. PostgreSQL remains authoritative and authorizes the stream. The relay behavior passed a local fake-RTDB test. The staging project lists no RTDB instance and the live revision does not contain the relay. | BLOCKED BY EXTERNAL DEPENDENCY |
| Firebase Cloud Messaging | The Android app contains opt-in FCM registration, a foreground delivery indicator and logout removal. The backend binds device registration to the current verified user. HTTP tests cover owner operations and conflict checks. The audited staging APK keeps the flag off until the new backend and device are approved. | IMPLEMENTED BUT NOT VERIFIED live |
| Cloud prescriptions | Private Supabase bucket, ownership-checked upload/view/download/delete and eventual object removal. Live API verified synthetic round trip, matching SHA-256, denied unsigned/other-account reads and other-account deletion, and successful owner deletion. No associated metadata or recent objects/job remained on the post-run storage check. Final Android round trip still needs a clean install. | IMPLEMENTED BUT NOT VERIFIED on the final Android build |
| Google Maps SDK | Embedded Google Maps screen implemented for key-enabled builds. The app also has its existing OpenStreetMap view and external Google Maps directions/search. This build has no approved restricted Maps key, so its embedded SDK view is disabled. | BLOCKED BY EXTERNAL DEPENDENCY |
| 24-hour pharmacy search | OSM adapter and offline dataset carry explicit `24/7` tags. Flutter filters and labels these listings and can search external Maps for 24-hour pharmacies. Local tests verify hours parsing. The new API metadata is only in the submitted source. | IMPLEMENTED BUT NOT VERIFIED against the updated live API |
| Pharmacy ratings/reviews | Existing Flutter form and details, account-bound review writes, persistence, validation and duplicate protection. Public pharmacy list returned 200. Authenticated production review creation was not run. | IMPLEMENTED BUT NOT VERIFIED |
| Real-time comments and like/dislike | Existing Flutter feed/detail, reactions, posts, reports and SSE-triggered refresh, covered in widget and backend tests. Two-device live write/moderation acceptance remains. | IMPLEMENTED BUT NOT VERIFIED |
| Search, pagination and datepicker | Medicine and pharmacy search, bounded community pagination, local datepickers for schedule and dose history. Core Flutter and API tests pass. | IMPLEMENTED BUT NOT VERIFIED on the final device build |
| Embedded YouTube video | Medication Education opens the FDA educational video in YouTube's privacy-enhanced Android WebView after user action, with attribution and an external fallback. Widget test verifies that the screen starts without loading a WebView. Playback on the signed phone build remains unverified. | IMPLEMENTED BUT NOT VERIFIED |
| Gemini/OpenAI AI Health Assistant | Server-side OpenAI-compatible adapter, Flutter consent and error UI. Live no-consent 403 and quota 8 × 422 followed by 429 with retry header passed. Live generic educational request returned 503. Mocked provider success and PostgreSQL shared-quota tests pass locally. | PARTIALLY IMPLEMENTED |
| Family/caregiver | Owned family patient records and backend authorization. The live synthetic family was created and a second account received 404. The feature supports families within one account. Live signed Android acceptance remains. | IMPLEMENTED BUT NOT VERIFIED on the final device build |
| Admin dashboard | Backend Firebase UID allowlist, audited actions and local moderation tests. Live regular-user access returned 403. No new production admin was created. Verify authorized admin use with an approved role holder. | IMPLEMENTED BUT NOT VERIFIED |
| REST API | Health, auth, patients, medicines, dose schedules, prescription, pharmacy, community, AI, reporting and admin REST routes, with isolated HTTP and live selected-route tests. | COMPLETE AND VERIFIED for the exercised API contracts |
| GraphQL | GraphQL.js HTTP endpoint with authenticated viewer and caller-owned patients. Integration verifies 401, scoped resolve, rejected extra fields/owner argument and no-store. Deployment approval and a live check are pending. | IMPLEMENTED BUT NOT VERIFIED in production |
| Animations and responsive UI | Flutter responsive wrapping, scrolling, native navigation transitions and animated pharmacy result-state changes respecting reduced-motion settings. Widget tests cover the main layouts. | IMPLEMENTED BUT NOT VERIFIED on a device-size matrix |
| Docker | Current source built successfully as `medimate-api:verify-20261208-r3`. Image inspection showed runtime user `node`. Isolated PostgreSQL container recovery was also verified earlier. | COMPLETE AND VERIFIED for local packaging |
| GitHub Actions | Local Flutter and backend CI workflow definitions. Their commands were exercised locally. No workflows were pushed or executed on GitHub in this task. | IMPLEMENTED BUT NOT VERIFIED on GitHub |
| Crystal Reports | Owner-scoped monthly XML/XSD bridge, synthetic fixture and offline browser review passed. See the [Windows handoff](CRYSTAL_REPORTS_WINDOWS_HANDOFF.md). A licensed Windows SAP runtime must still create, reopen, refresh and export the report. | BLOCKED BY EXTERNAL DEPENDENCY |
| ERD and Git/GitHub | ERD updated for private tables in 008–009. Two source repositories are on `dev` at frontend `c28bc5f` and backend `2e695d6`. Submission includes their local changes and tests. Remote heads were preserved. | COMPLETE AND VERIFIED for local artifacts |
| TensorFlow Lite medicine strip/category recognition | The rubric requires a trained on-device model. Licensed dataset candidates exist; none supplied a validated TensorFlow Lite model with the required labels, preprocessing and leakage-controlled evidence for this app. No scanner is enabled and no accuracy is claimed. See the [model review](TFLITE_MODEL_ACCEPTANCE.md). | BLOCKED BY EXTERNAL DEPENDENCY |

The [feature audit](FULL_FEATURE_AUDIT.md) covers medicine CRUD, stock, dose
schedules and outcomes, reminder reliability, patient flows, reporting and
security in more detail.

## Live verification and remaining cleanup

- Six public/anonymous smoke checks passed at the expected revision. An
  authenticated regular user also received 403 from the admin route.
- Both synthetic Firebase accounts were deleted after testing. The family
  fixture and prescription were deleted. Read-only PostgreSQL checks saw
  zero remaining fixture prescription rows, zero bucket objects created
  since the fixture account, and zero queued deletion jobs in that window.
- Supabase declined the exactly scoped cleanup SQL. Two synthetic
  application-profile rows and two hashed quota rows remained immediately
  afterward. Quota rows expire and are pruned by the deployed worker.
  A fresh read-only review confirmed exact matches and no dependents. The private plan requires separate approval for those exact rows. The private receipt is excluded from the archives.
- The catalog showed no effective table or column access and no callable
  security-definer functions for Supabase `anon` and `authenticated` in the
  application schemas. Row-level security is disabled for the current
  backend-only tables. No Storage object policies were present in the
  checked catalog. Avoid broad API role grants.
- Migrations, production configuration and remote Git repositories were
  preserved. The earlier encrypted backup was preserved. The plaintext dump
  is outside the deliverables and awaits authenticated GPG comparison.

## Automated verification

| Test or check | Executed result |
|---|---|
| `npm run test:isolated` | 625 passed, zero failures or skips. Covers disposable PostgreSQL, prescription storage and access, Firebase JWT, AI quota, moderation, GraphQL, the RTDB adapter contract and FCM registration ownership. |
| `flutter analyze --no-pub` | No issues. |
| `flutter test --no-pub` | 313 passed, including dashboard account switching, exact-alarm channel contract, phone input and initial video state. |
| Android Robolectric `DoseReminderBridgeTest` | Nine native cases passed, covering Android permission, exact/approximate timing changes, refill, sign-out and simulated boot. |
| `python3 -B -m unittest discover -s scripts -p test_evaluate_medicine_recognition.py` | Four evaluator-tool and four grouped-preflight tests passed. No model accuracy was evaluated. |
| Docker / GitHub Actions | Local image built with runtime user `node`. Both workflow YAML files parsed. GitHub jobs await a permitted push. |
| Android APK/AAB | Release build, matching certificate, expected package ID and APK exact-alarm/notification/boot permissions verified. The same certificate was used for the previous release. |

## Remaining runtime checks

| Check | Steps and expected result | Status |
|---|---|---|
| Signed Android installation and login | On a clean device, install the signed staging APK and launch. Expect the sign-in UI, verified QA login, dashboard navigation and successful account sync. The attached phone has an older signer and declined an independent offline QA install. | NOT VERIFIED |
| Prescription Android | With two approved, synced synthetic accounts, create a synthetic family profile, select the bundled dummy PDF, upload, view and save. Compare saved bytes. Check the second account cannot access it. Delete as owner. Expect 404 after deletion and eventual object removal. | NOT VERIFIED on Android, live API checks passed |
| Real reminder timing | Run the [device cases](../../medimate_app/docs/ANDROID_NOTIFICATION_DEVICE_ACCEPTANCE.md) with precise access off/on. Record target and delivery times with the app backgrounded, repeat under the usual battery policy, and reboot only with device-owner approval. Expect one private alert per occurrence. | NOT VERIFIED for new native code on phone |
| Phone verification | On the signed staging Android package, enable the permitted fictional-number workflow with the project administrator and valid Firebase signing fingerprints. Sign in through verified email, open Profile, send the test code, enter it, and expect the same UID and a linked phone. | NOT VERIFIED |
| Firebase RTDB and FCM | With an approved isolated RTDB configured, run the new backend on two instances, subscribe to a synthetic post through one instance and comment through the other. With an approved push-enabled build, register one test device in Profile, send a generic Firebase console test to that one device and disable it afterward. Expect a second-instance refresh and one private device delivery. | NOT VERIFIED live |
| Admin, community, review and reports | Use approved synthetic accounts. Create/report one dummy community post, comment and react, submit one labeled pharmacy review, and verify dashboard counts from synthetic dose outcomes. Use a preapproved admin to resolve the test report and verify its audit entry. Ensure precise cleanup is available before writes. | NOT VERIFIED live for those write flows |
| AI provider and shared quota | After approving provider access, submit one educational question through consent. Expect 200 with nonempty answer and disclaimer. Use the same synthetic identity across two approved API replicas for the quota test. | NOT VERIFIED provider and live multi-instance, live single-service quota passed |
| 24-hour data and GraphQL | Deploy the reviewed local backend to an approved target. For hours, use a test listing tagged `24/7` and observe the filter. For GraphQL send a verified test token to `/api/graphql` and check caller scope. | NOT VERIFIED live |
| Embedded video and Maps | Load the FDA video in the signed app only after tapping its load button. Enable the Maps build flag with an approved restricted key and open Google Maps view. Expect the map provider and test markers. | NOT VERIFIED on signed device |
| Scanner | Acquire approved model and labels, train and validate against an independent image set and test the actual exported runtime on Android before exposing camera/gallery and confirmation. | NOT VERIFIED |

## Teacher demonstration

1. Verify archive SHA-256. Extract the instructor ZIP and open
   `START_HERE.md`, the project PDF, and the ERD in `medimate_backend/docs/database`.
2. Install the staging APK on a clean Android test phone and sign in with an
   approved verified synthetic account. The APK uses the live Render origin.
3. Use a synthetic family profile to demonstrate medicine management, schedule
   editing, a taken dose and the report on that synthetic history.
4. Use the dummy PDF to demonstrate owner-only prescriptions. Confirm it is
   removed after the demo. For unauthenticated review, use the bundled
   synthetic UI screenshots and the documented live API assertions.
5. Open pharmacy search, 24-hour tag filtering, the community interface,
   profile phone verification and the Medication Education screen. Present
   external provider and device prerequisites alongside these flows.
6. Show the AI consent and the live 503 evidence. Review the mandatory scanner
   and other rubric gaps in this report before claiming full compliance.

## Artifacts and worktree

The source package includes both lockfiles, reviewed configuration examples,
Docker/CI files, migrations, tests, report, screenshots and the signed
staging APK/AAB. The instructor ZIP includes the staging APK and the academic
evidence. The versioned packages are
`MediMate_Full_Project_20261208_r3.zip` and
`MediMate_Instructor_Submission_20261208_r3.zip`.
See the external `MediMate_Archives_SHA256_20261208_r3.txt` and the packaged
`SHA256SUMS.txt` for digests. The standalone status report lists the outer
archive SHA-256 values.
