# MediMate r6 acceptance evidence

Recorded 8 December 2026 in Asia/Dhaka. The local candidate adds a no-store policy to authentication and username availability responses and an end-to-end acceptance runner against the actual Express application. No Flutter release source changed from r5. r6 reuses the verified 1.0.2-staging (version code 3) APK/AAB with their existing signatures.

| Check | Evidence and scope |
|---|---|
| Isolated backend | 626 automated tests passed. PostgreSQL runs migrations 001–009 in a disposable cluster and also verifies synthetic backup/restore. |
| Real local journey | The Express app, real Firebase Auth Emulator JWT validation, real isolated PostgreSQL and a local file driver exercised the end-to-end workflow below. No mock HTTP controllers were substituted. |
| Flutter | Dependency resolution offline, analysis clean and 319 automated tests passed. |
| Android alarms | 9 Robolectric-based tests cover timing policy, account scope, approximate fallback and reboot recovery. A clean signed installation and physical delivery are separate acceptance. |
| Firebase emulators | Official loopback Auth and Database emulators verify fictional OTP plus RTDB event hints. Current production relay availability remains separate. |
| Reporting and ML tooling | November 2026 XSD fixture validated. Historical r5 renderer evidence confirms the Flutter-generated XML is byte-identical and the offline Tailwind review produces the expected results. 9 model tooling tests passed; a validated classifier is outside current evidence. |
| Git and private materials | Reachable named Git blobs scanned across both repos for known private credentials, service-account material, credentialed database URLs and sensitive filenames. No matching blobs were found. Separate archive scanning excludes sensitive files; local operational configuration stays in place. |
| Docker | Local r6 backend image built with non-root runtime user node. |
| FCM binding | Real local owner registration/removal and second-account conflict; the other account could not remove the owner’s registration. Synthetic identifier only; cloud delivery pending. |
| Live backend | After one transient failure, retry passed 6 public smoke checks and skipped 5 credential-dependent checks. Health returned HTTP 200 and revision 2e695d6452d17b53318f84576e0d76114d4c3a26. Live is separate from this local source; no data or configuration writes were performed. |

## Actual journey coverage

| User steps | Acceptance result |
|---|---|
| 1–5 register, email, phone, login, create profile | Local real Auth Emulator accounts, email code and same-UID fictional SMS. Express denies unverified tokens, syncs application accounts and permits verified login. Actual carrier email/SMS and signed Android login pending. |
| 6–9 family, medicine create/edit/deactivate, schedule | Local real owner-scoped API journey passed. Another account cannot retrieve the family profile or medicine. Deactivation preserves history. |
| 10 reminder receipt | Local native simulator evidence. Physical delivery timing pending. |
| 11–12 taken/missed/skipped and adherence | Real local dose writes, history and whole-month XML/count checks passed. Local Flutter report tests also pass. |
| 13–16 prescription upload/download/delete and isolation | Real local multipart PDF, byte-identical protected download, second-account denial on read/delete, owner deletion. Prior approved production API evidence is separate; physical signed-device and current cloud journey pending. |
| 17–20 pharmacy search, 24-hour filtering, map and rating | Real local SQL search and cross-session rating SSE passed. Flutter covers the embedded map with controlled tiles and explicit-hours filter. Live geolocation and Google SDK acceptance need an approved device and key as applicable. |
| 21–23 community post, realtime comment, like/dislike | Real local app and DB, with separate verified sessions receiving SSE. Actual RTDB Emulator proves the optional relay. Two production devices/cloud rollout pending. |
| 24–26 username, pagination and GraphQL | Real claim race boundary, two paginated rows and caller-owned GraphQL using actual Emulator bearer tokens. |
| 27 video | Flutter opt-in and error fallback covered. Actual signed Android playback pending. |
| 28 animation and DatePicker | Flutter widget and report/schedule form evidence. Physical accessibility pass pending. |
| 29 AI | Contract, consent and error handling tested. Intended live provider configuration unavailable; no live generation claimed. |
| 30 admin | Real local regular-account denial, approved synthetic admin moderation, subsequent post invisibility, and authenticated re-login. No production moderation writes. |
| 31 logout/login | Signed-out route behavior in Flutter test and real Emulator credential re-login through API. Physical app logout and subsequent login pending. |
| 32 locked-screen/reboot | Native simulator coverage only. Actual timing requires a separately approved clean device. |

## Local reproduction

Start a Firebase Auth Emulator project named demo-medimate-r4 bound to 127.0.0.1. Using the Firebase CLI emulators:exec workflow against that **demo** project, run MEDIMATE_ACCEPTANCE_JOURNEY=true npm run test:isolated from medimate_backend. The acceptance runner requires loopback emulator settings, explicit disposable database flags, the disposable database name, and an isolated file directory. The shell harness sets these database and storage guards. Use only localhost. The runner creates and uses synthetic credentials and prints status labels rather than credentials or tokens.

The signed artifact checks remain tied to r5's Flutter source and version. Use the [r5 build fingerprint and test evidence](TEST_REPORT_R5.md) and the r6 release manifests.
