# MediMate r5 M1–M14 acceptance

This matrix uses the supplied milestone definitions. Local, live API and signed-device evidence are identified separately.

| Milestone | Evidence | Remaining acceptance | Status |
|---|---|---|---|
| M1 Foundation and backend/database connectivity | Flutter/Express, six current public smoke checks, live Supabase ledger 001–009 and disposable PostgreSQL. | — | COMPLETE AND VERIFIED |
| M2 Authentication | Firebase email/password and signed-in routes. r2 live synthetic sessions and profile sync passed. | Final signed Android login/logout. | IMPLEMENTED BUT NOT VERIFIED |
| M3 Verification and secure sessions | Firebase Auth Emulator passed email, refreshed verified JWT and same-UID SMS linking; Dart protects retry callbacks. | Email delivery and fictional-number SMS on signed Android. | PARTIALLY IMPLEMENTED |
| M4 Health profiles and family management | Owner-scoped CRUD and live r2 cross-account denial. | Signed-device family editing and cleanup. | IMPLEMENTED BUT NOT VERIFIED |
| M5 Medicine CRUD and schedules | Medicine lifecycle, stock, schedule and dose persistence. PostgreSQL and Flutter tests. | Signed cloud lifecycle/timezone walkthrough. | IMPLEMENTED BUT NOT VERIFIED |
| M6 Reminders and dose tracking | Exact permission, approximate fallback, restore, refill/deduplication and account guards. Nine native cases. | Final locked-screen, Doze, reboot and timing measurement. | PARTIALLY IMPLEMENTED |
| M7 Prescription cloud workflow | r2 upload, authorized download byte match, other-account denial and owner/storage removal. | Signed picker/view/save/delete of synthetic input. | IMPLEMENTED BUT NOT VERIFIED |
| M8 Nearby pharmacy, maps, reviews | Embedded OSM and explicit 24-hour filtering passed Flutter tests. Two authenticated local users verified cross-client rating refresh. Live public list 200. | Key, rollout and signed location/review flow. | PARTIALLY IMPLEMENTED |
| M9 Real-time community and FCM | SSE, owner-bound FCM tests and real Firebase Database Emulator cross-client commenting/reaction relay. | Approved RTDB, rollout, two-instance refresh and one-device push. | PARTIALLY IMPLEMENTED |
| M10 TFLite recognition | Licensed catalog review, specimen leakage preflight and held-out release-gated model export tooling. | Approved categories, specimens and held-out model and Android inference. | BLOCKED BY EXTERNAL DEPENDENCY |
| M11 AI chatbot and admin | Live consent/quota and regular-user denial. Safe diagnostics and compatible request-mode tests. | Real provider response and approved administrator moderation walkthrough. | PARTIALLY IMPLEMENTED |
| M12 UI, animations, accessibility | Flutter responsive UI; Tailwind report review with local browser acceptance. | Physical-device and accessibility testing matrix. | PARTIALLY IMPLEMENTED |
| M13 Docker, GitHub Actions, Android release | Local container build, CI definitions and signed APK/AAB. | GitHub-hosted CI and first install on a clean test device. | PARTIALLY IMPLEMENTED |
| M14 Crystal Reports, GraphQL, testing, final submission | Flutter monthly XML, XSD, Windows handoff kit, local GraphQL and r5 submission evidence. | SAP Windows verification and approved GraphQL rollout. | PARTIALLY IMPLEMENTED |
