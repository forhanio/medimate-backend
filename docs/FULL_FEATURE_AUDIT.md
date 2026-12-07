# MediMate full feature audit

Source audit for the 8 December 2026 submission. Inspected the Flutter `dev`
baseline `c28bc5f` and backend `dev` baseline `2e695d6`. The backend
worktree already contained the synthetic acceptance runner, its test, and
README and npm command updates. The Flutter worktree was clean at audit
start. Neither remote repository is a packaging input.

The project plan lists a validated medicine scanner as an independent
advanced item. No instructor rubric was supplied, so mandatory scanner
scope could not be established. The plan limits caregiver scope to owned
family records. Remote invitations, delegated access and transfer of
records between accounts are outside that scope.

Local results in the table refer to the existing tests and their published
baseline of 615 backend, 309 Flutter and seven Android native tests.
Earlier owner-reported Android cloud scenarios are identified separately
from direct observations. The submission status report records the final
reruns and any changes made after this audit.

| Feature | Frontend | Backend | Database | Tests | Runtime Verification | Missing Work | Final Status |
|---|---|---|---|---|---|---|---|
| Firebase registration, login, verification, logout and sync | Auth screens, route guards, token interceptor, profile sync | Firebase Admin checks token revocation and verified email, then enforces account status | User identity and sync in 001 and 007 | Firebase Admin, auth middleware and routes, router and auth-service tests | Earlier Android cloud login reported by owner, current anonymous denials reproduced | Authenticated registration, logout, expiry and device startup on the new signed build | IMPLEMENTED BUT NOT VERIFIED |
| Account profile and username | Profile, username availability and edit | `/auth/me`, `/auth/sync`, username validation and atomic claim | User ownership and unique username | User repository, sync, username and Flutter profile model | Earlier core flow reported by owner | Repeat current device profile and duplicate-username checks | IMPLEMENTED BUT NOT VERIFIED |
| Patient, family and caregiver | Patient form/list, family filter, owned family editing/removal | Owner-scoped patient CRUD, linked-record deletion protection | Patient profiles in 001 with dependent records | Patient routes, repositories and family/patient widgets | Earlier owner-reported Android family flow | Current family create/edit and denied cross-account access on test identities | IMPLEMENTED BUT NOT VERIFIED |
| Medicine details, CRUD, stock and dates | List, detail fields, form, stock and refill threshold, deactivate | Owner-scoped create/read/update/deactivate, validation | Medicine and refill constraints in 002 and 005 | Medicine routing, repository, forms and models | Earlier owner-reported Android medicine CRUD | Current Android sync and lifecycle. Deactivation preserves history | IMPLEMENTED BUT NOT VERIFIED |
| Dose schedules and outcomes | Recurrence, timezone, dose history and taken/missed/skipped UI | Owner-scoped schedules and transactional dose outcomes with duplicate protection | Schedule and dose-log constraints in 003 | HTTP, repository, concurrent updates, widgets and date calculations | Earlier owner-reported Android schedule and outcome flow | Current device acceptance including timezone and duplicate outcome | IMPLEMENTED BUT NOT VERIFIED |
| Android dose and refill reminders | Dashboard sync and permissions, refill check on medicine sync | Supplies owned schedules and threshold data | Schedule timezone and stock in 003 and 005, local Android alarm state | Planner, MethodChannel and Robolectric | One Android 13 dose alert about 104 seconds late, refill delivery and deduplication passed in prior isolated QA | Baseline schedules inexact alarms. Improve permission-aware timing and account binding, then retest under device idle/restart/reboot | PARTIALLY IMPLEMENTED |
| Prescription list, upload, view, download and delete | Owned patient picker, validated document selection, list, view/save/share/delete | Firebase ownership, file-size/type validation, private Storage adapter, metadata and queued removal | Prescription metadata in 002, private queue in 008 | Multipart, ownership and storage tests, PostgreSQL integration, Flutter upload/view tests | Private 10 MiB bucket, live startup and anonymous 401 confirmed. Owner-only QA writes pending | Verify authenticated Android round trip, signed-in denial, and eventual object deletion with approved fixtures | IMPLEMENTED BUT NOT VERIFIED |
| Pharmacy discovery, maps and reviews | List/search/map, detail, rating and review form | Public pharmacy reads, authenticated owned review write, duplicate handling | Pharmacy and reviews in 004 | Discovery, review API, validation, Flutter map/detail tests | Live public list 200, earlier owner-reported device search | Current account review creation, duplicate and ratings refresh | IMPLEMENTED BUT NOT VERIFIED |
| Community | Feed/paging, post, comments, reactions, reports and SSE updates | Authenticated post/comment/reaction/report routes, pagination and SSE | Community and reports in 004 and 006 | REST, SSE and widget coverage | Anonymous 401 confirmed | Approved post/comment/reaction/report and moderation walkthrough | IMPLEMENTED BUT NOT VERIFIED |
| Admin and moderation | Server-gated overview, report review, visibility, account status and audit | Firebase UID allowlist, protected admins, audited actions | Audit/status migrations 006–007 and isolated DB enforcement | Admin API, role checks, moderation integration and widgets | Anonymous 401 confirmed | Check ordinary-account 403 and authorized admin/audit with approved test content | IMPLEMENTED BUT NOT VERIFIED |
| Reports and analytics | Outcome dashboard, empty states and export | Owner-scoped date range aggregates | Dose outcomes and schedule relationships in 003 | Report API, model, chart screen and export tests | Earlier owner-reported Android reports | Current totals, empty state and export with synthetic history | IMPLEMENTED BUT NOT VERIFIED |
| AI Health Assistant | Per-question consent, error display and explicit retry | Bounded provider adapter, authentication, safe scope, validation and shared DB limits | Shared private quota table in 009 | Mocked provider and PostgreSQL quota integration, Flutter consent and error paths | Live quota table confirmed, actual provider and authenticated quota unverified | Approved provider, synthetic accounts, one generic live prompt and policy review | BLOCKED BY EXTERNAL DEPENDENCY |
| Validated AI Medicine Scanner | No OCR or inference feature | Offline evaluator scores external predictions | No scanner records | Evaluator preflight/scoring tests only | No model, labeled evaluation set or runtime results | Confirm rubric. Validated recognition needs licensed assets and reproducible evaluation | BLOCKED BY EXTERNAL DEPENDENCY |
| Production backend, migrations and cloud readiness | Configurable HTTPS API origin | Render serves revision `2e695d6`, permission checks on protected routes | Supabase ledger 001–009 and both private tables present | Disposable PostgreSQL migration, SSL contract and HTTPS acceptance script | API/DB health 200, pharmacy list 200, anonymous protected routes 401 | Continue authenticated acceptance separately | COMPLETE AND VERIFIED |
| Signed Android release and packaging | Separate staging and production flavors | Staging demo points to the live API | No release-specific writes | APK/AAB verification and archive checks available | Earlier staging APK/AAB signatures verified | Rebuild from this worktree. Install cleanly and log in on approved device. Production Firebase client configuration absent | PARTIALLY IMPLEMENTED |

## Security review

- Flutter API paths match their mounted Express routers for auth, patients,
  medicines, schedules, outcomes, prescriptions, pharmacies, community,
  reports, AI and admin. App release URLs require HTTPS.
- The backend validates Firebase tokens with revocation checks. Account
  status, patient ownership and the administrator UID allowlist are enforced
  server-side. The Firebase project must match between app and backend.
- A read-only production catalog query found 15 public and two private
  application tables. Neither `anon` nor `authenticated` had effective
  table-level read/write access with schema usage. Those tables have no RLS.
  Follow-up catalog checks found no effective column privileges or callable
  security-definer functions for those two roles in the application schemas,
  and no Storage object policies. The separate Data API exposure settings
  were not established. Preserve the existing grants and review exposure
  before any future role or schema change.
- Storage uses a private bucket and backend credential. The file endpoint
  resolves ownership before reads and omits private object keys from public
  metadata. Metadata deletion enqueues eventual object removal.
- The audit found a local-session gap in the dashboard dose loader. It reads
  the current UID after asynchronous requests and could attribute an older
  plan to a replacement account. Bind requests and reminder publication to the
  initiating session. Existing backend ownership checks still apply.
- Source logs use sanitized error categories. Keep credentials, real records,
  dumps, signing files and Firebase client configuration out of submission
  archives. This is a current-source and metadata review; historical secret
  rotation and access-log review remain operator checks.
