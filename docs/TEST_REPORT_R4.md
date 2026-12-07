# MediMate r4 test report

Verification executed on 7 December 2026 (Asia/Dhaka). The release is named
for the 8 December submission. Results identify the execution environment.

| Check | Result | Scope |
|---|---|---|
| Backend `npm run test:isolated` | **626 passed, 0 failed, 0 skipped** | Node HTTP and disposable PostgreSQL. Two authenticated rating clients, persisted aggregate refresh, protected pharmacy stream, duplicate review rejection, community SSE and RTDB adapter, GraphQL ownership, FCM token ownership/removal, private prescriptions, AI consent/quota/transport, and Crystal report isolation/month boundaries. |
| Flutter analysis and tests | **No analysis issues. 316 passed** | Flutter widget and service tests. Updated rating display and subscription cancellation, stale SMS callback, startup routing, logout, permission contract, education opt-in, and rendered embedded OSM widget. |
| Flutter embedded map | **Passed** | Rendered `FlutterMap`, verified tile requests through a fixture provider and OSM attribution, ran local search, and verified the 24-hour filter kept only the explicitly tagged synthetic marker. Actual nearby and hours data come from OpenStreetMap. Provider availability and Android GPS depend on the target device. |
| Firebase Auth Emulator | **Passed** | Real local Firebase emulator verified new email through its emulator code, refreshed signed-in verification state and linked the fictional SMS to the same UID. No email or SMS sent via production. |
| Firebase Realtime Database Emulator | **Passed** | Verified official emulator v4.11.2 checksum. Two separate Firebase Admin clients received comment, reaction and rating events through the real SDK and local database with separate channels. Rating reconnect replays the last hint. Direct-client rules deny access. This is local emulator evidence. |
| Android native Gradle tests | **9 passed, 0 failed** | Test runner simulated exact/approximate alarm behavior, permission changes, owner switching and reboot recovery. Physical timing/reboot remains pending by request. |
| TFLite preflight and evaluator | **8 passed, 0 failed** | Four grouped-input preflight and four validation/metric cases with synthetic fixtures. The model is blocked on accessible licensed assets or independently evaluated distributable weights. |
| Crystal bridge and Tailwind | **Passed** | Disposable PostgreSQL and HTTP owner/month tests in the backend count. XSD validation, Tailwind 4.3.5 compilation and Chromium browser review passed. The browser rendered 30 rows, 6 taken, 3 missed, 2 skipped, 66.7%, and hid results with an error message for invalid input. Browser resources were local. SAP Designer runtime remains pending. |
| Local Docker image | **Built; runtime user node** | The r4 backend Dockerfile produced the local image and preserved its non-root user. GitHub-hosted workflows remain approval-gated. |
| Live public API smoke | **6 passed, 5 credential-dependent skipped** | Expected Render revision passed API health, DB readiness, pharmacy list and anonymous rejection for community, admin and prescriptions. Signed-device, synthetic-authenticated and new r4 routes require separate acceptance. |
| AI configuration diagnostic | **NOT_CONFIGURED locally; live root cause unconfirmed** | Source maps missing/invalid provider config or shared-limiter unavailability to 503 and upstream request failures to 502. Historical live consent and quota passed. In r4, direct Render keys lacked the three AI provider names. Linked env group values are opaque. No matching 503 request log appeared in the inspected 19:00–23:00 Dhaka window. |
| Signed APK and AAB | **Passed** | Fresh staging build completed. APK v2 signature verified, AAB verified by jarsigner with matching certificate, and bundletool validated the AAB. Flutter binary matches byte-for-byte between APK and AAB for all three ABIs. |
| Clean phone first install / runtime login | **Blocked on a clean target** | Connected device has the same package with a different certificate. Compiled configuration, launcher activity, and permissions are verified. Runtime startup, Firebase login and signed prescription round trip remain open. |

## Reproduction commands

From `medimate_backend`:

```bash
npm run test:isolated
npm run build:report-preview
xmllint --noout --schema reporting/crystal/MediMateAdherence.xsd reporting/crystal/synthetic-2026-11.xml
python3 -B -m unittest discover -s scripts -p 'test_*.py'
npm run check:ai-provider
```

Run the Auth emulator using `firebase emulators:exec --only auth
--project demo-medimate-r4 --config <local-firebase-config> "node
scripts/check-firebase-auth-emulator.js"` from the backend repository.
The guard requires `GCLOUD_PROJECT=demo-medimate-r4` and a loopback
`FIREBASE_AUTH_EMULATOR_HOST`, which the Firebase CLI supplies when
executing the command. Configure the Auth emulator to listen on
`127.0.0.1`. For the Database emulator, run
`firebase emulators:exec --only database --project demo-medimate-r4
--config <local-firebase-config> "node scripts/check-firebase-database-emulator.js"`
with the Database emulator listening on `127.0.0.1` and local rules
`{".read":false,".write":false}` under the `rules` key. Use a disposable
demo project because the script writes transient fixture hints.
During local browser review, open
`reporting/crystal/preview/index.html` and select
`reporting/crystal/synthetic-2026-11.xml`.

From `medimate_app`:

```bash
flutter analyze --no-pub
flutter test --no-pub
cd android
./gradlew --offline --no-daemon --max-workers=2 :app:testStagingDebugUnitTest \
  --tests com.forhan.medimate_app.DoseReminderBridgeTest
```

## Android and hash evidence

| Artifact | SHA-256 |
|---|---|
| r2 and r3 APK | `60f6760a95f54a49078779483b4aa9cac38c73e2096ba3c5a72cec49b185aa55` |
| r2 and r3 AAB | `629fe0306e7963753e1509581622b48ebee4d6e2d9df35e13869a68b57a0220b` |
| r4 APK | `1c0ac41a2d1e5fcdfb2f3f02563aee4eaab96b50323a20217239735ee9912dd7` |
| r4 AAB | `794bd719e49f515cdea230e0a818134357bcc15bfa7480b46f59faad9dd6ebee` |

r2 and r3 Full Project ZIPs had identical byte content for all 102
archived Flutter `lib/`, `pubspec.*` and Android app source entries.
Their shared signed binaries already contain the configured HTTPS
origin, staging Firebase project and prescription UI. The compiled
inputs explain the equal hashes. r4 advances to version code **2** and
version **1.0.1-staging**. Its Dart AOT binaries contain the new rating
stream route and OTP guard UI, plus the existing prescription and OSM
flows. The package is `com.forhan.medimate_app.staging`, its launcher is
`com.forhan.medimate_app.MainActivity`, Firebase points to the staging
project, and the API base is `https://medimate-api-j0kl.onrender.com`.
The compiled manifest declares notification, exact-alarm and
boot-completion permissions. APK and AAB signers match certificate
`2a94d2ec698eef88260a2f2ef61ffdbe8a400fa4502b51443e69d99344072088`.
Validation of the AAB reported the usual local certificate trust and
timestamp warnings, which do not change the verified matching signature
or the bundletool structural result.

## Acceptance still needed

- Clean signed Android installation with synthetic account startup, live
  sign-in/out, prescription upload/view/download/delete, other-account
  denial, and notification permission, timing and separately approved reboot.
- Actual staging Firebase RTDB synchronization, Android FCM delivery,
  YouTube playback, and proposal-specific Google Maps SDK with its restricted key.
- Approved backend feature rollout, signed two-device rating/community
  acceptance, signed admin/family flows and authorized genuine AI response.
- Validated TFLite corpus/model and independent evaluation, and a report
  designed, reopened, refreshed and exported in Windows SAP Crystal Reports.
