# MediMate r5 verification

Substantiated on 7 December 2026 (Asia/Dhaka) for the 8 December submission. The r4 artifacts remain the fallback.

| Environment | Evidence |
|---|---|
| Isolated backend and PostgreSQL | **626 passed, 0 failed, 0 skipped.** Auth/JWT, username, patient and medicine ownership, medicine/schedule/dose lifecycle, reports and admin scope, GraphQL, FCM registration/removal and private storage. Two authenticated sessions observed committed rating changes and the community SSE contract passed. |
| Flutter | **319 passed, analysis clean.** New tests cover selecting and saving a full reporting month, excluding identifiers from Crystal XML, preserving CSV, and showing a retry path when the WebView is unavailable. Existing route, phone retry, ratings, map, family, reminder and AI consent tests passed. |
| Native Android | **9 simulated reminder tests passed.** Exact and approximate alarms, permission state, account switching and boot recovery were exercised by the local test runner. |
| Firebase Auth and Database Emulators | **Passed.** Local verified email and JWT refresh, fictional SMS linked to the same UID, and separate simulated Firebase clients received community comment, reaction and pharmacy rating hints through the real Database Emulator relay. |
| Crystal XML and Tailwind | **Passed.** Widget and save tests checked all days and excluded identifiers. Flutter emitted a November 2026 fixture byte-identical to the backend XML and accepted by the published XSD. Chromium opened that XML and confirmed 30 rows, 6 taken, 3 missed, 2 skipped, 66.7% recorded share, compiled Tailwind CSS and an invalid-file error state. The Windows handoff links the typed fixture to the licensed SAP Designer steps. |
| TFLite tooling | **9 Python tests passed.** Source metadata validated with publisher hashes. The held-out export gate rejects excessive unknown acceptance, low coverage and low accuracy. No verified specimen-grouped training corpus, actual model accuracy or on-device medicine inference was established. |
| Live read-only Render | **6 passed, 5 credential-dependent checks skipped.** Expected revision `2e695d6`, API and DB health, pharmacy list, and authentication required at community, admin and prescription routes. Earlier isolated production synthetic prescription round trip remains historical API evidence. |
| AI config and provider behavior | The runtime-free config probe reports `NOT_CONFIGURED`. The guarded backend tests pass provider request formatting, auth error mapping, quota, billing status and timeout cases. Live provider access and root cause of the original 503 remain unconfirmed. |
| Signed Android artifacts | **Passed.** APK v2 and AAB signatures verified and use the existing release certificate. Bundletool validation and three byte-matching APK/AAB Dart ABI images passed. Compiled binaries show the new Crystal XML export, staging Firebase, HTTPS API URL, prescription workflow and existing rating listener. |
| Physical Android | **NOT VERIFIED.** The only attached phone already contains a different-certificate staging installation. No clean Android emulator image is installed. Leave the existing application and device data in place. Use an approved clean target for startup, actual email/SMS, private prescriptions, FCM, YouTube playback and lock/reboot alarm timing. |
| Licensed SAP Designer | **BLOCKED.** Actual .rpt creation, refresh and PDF export require an approved licensed Windows workstation. |

## Android artifact identity

- Package ID `com.forhan.medimate_app.staging`, version `1.0.2-staging`, code `3`.
- Firebase project `medimate-staging-forhan`, HTTPS origin `https://medimate-api-j0kl.onrender.com`, launcher `com.forhan.medimate_app.MainActivity`.
- APK SHA-256 `94d4a09360792a87f6cc8b1072a7d6eac5cfcfdb931fa39867ef202af0ef35b0`.
- AAB SHA-256 `f39cea112b80d5a13df68d77ab0f88112ecf30c7ddea4bbbc758801870bec2a5`.
- Signing certificate SHA-256 `2a94d2ec698eef88260a2f2ef61ffdbe8a400fa4502b51443e69d99344072088`.
- POST_NOTIFICATIONS, exact-alarm and boot-completion permissions are present. FCM and proposal Google SDK remain opt-in and disabled in the distributed demonstration build.

Reproduce application regression with `npm run test:isolated` in the backend and `flutter analyze --no-pub` plus `flutter test --no-pub` in the app. See [the r4 report](TEST_REPORT_R4.md) for the existing Firebase emulator, XSD, report viewport, native test and earlier prescription verification commands.
