# MediMate Backend

See the [final submission status](docs/FINAL_SUBMISSION_STATUS.md),
[full feature audit](docs/FULL_FEATURE_AUDIT.md), and
[HTTP API reference](docs/API_REFERENCE.md) for current release evidence and
the reproducible checks.

The [instructor's original 24 requirements](docs/INSTRUCTOR_REQUIREMENTS_R3.md)
and [14 roadmap milestones](docs/ROADMAP_MILESTONES_R3.md) have separate
acceptance matrices. Open the [Crystal Reports Windows handoff](docs/CRYSTAL_REPORTS_WINDOWS_HANDOFF.md)
for the typed monthly export and synthetic report data.

Node.js/Express REST API for the MediMate Android medication-management
application. The Flutter client is maintained separately in `medimate_app`.

## Current implementation

- Firebase ID-token verification with verified-email enforcement.
- PostgreSQL-backed user sync, patient profiles, medicines, dose schedules,
  dose outcomes, prescriptions, pharmacies, community, and outcome reports.
- Ownership checks on private health records and private prescription files.
- Exact-origin CORS allowlisting in production; development remains permissive
  unless `CORS_ALLOWED_ORIGINS` is set; other environments deny browser origins
  unless explicitly configured.
- Prescription upload is disabled by default. Development requires explicit
  loopback opt-in; staging/production require a separate explicit opt-in and
  preflight-validated private storage.

The code and automated test suite are not evidence of a deployed production
service. See the [project status and release tracker](docs/PROJECT_STATUS_AND_RELEASE_READINESS.md)
for the combined workspace's verified results and open release gates.

## Requirements

- Node.js with npm
- PostgreSQL 18 (the migrations target PostgreSQL 18)
- Firebase Admin credentials available through Application Default
  Credentials, configured for the same Firebase project as the API

## Local setup

```bash
cd medimate_backend
npm ci
cp .env.example .env
```

Set the values in `.env` for a local PostgreSQL role/database and the Firebase
project used by the local client. Never commit `.env` or service-account
credentials. The backend requires `DB_HOST`, `DB_NAME`, `DB_USER`,
`DB_PASSWORD`, and `FIREBASE_PROJECT_ID`. `HOST` defaults to loopback in the
example configuration.

Apply migrations in order to a newly provisioned development database:

```bash
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/001_create_users_and_patient_profiles.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/002_create_medicines_and_prescriptions.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/003_create_dose_schedules_and_logs.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/004_create_pharmacy_community_notifications.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/005_add_medicine_refill_threshold.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/006_community_moderation_and_admin_audit.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/007_admin_user_moderation.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/008_prescription_file_deletions.sql
psql -h 127.0.0.1 -U postgres -d medimate_dev \
  -v ON_ERROR_STOP=1 -f database/migrations/009_health_assistant_rate_limits.sql
```

Use the actual database host/name for your environment. The SQL files contain
their own transactions and are intended to be applied once, in numeric order.
The existence of a migration file does not establish that it has been applied
to a particular database.

If a separate role runs the app, grant it access to the private deletion
queue and AI request limit table as described in [the deployment guide](docs/DEPLOYMENT.md#supabase-prescription-storage).

## Configuration

| Variable | Purpose | Default / notes |
|---|---|---|
| `NODE_ENV` | Runtime environment | `development` in `.env.example` |
| `HOST` | Listener interface | `127.0.0.1`; do not expose a server without a deployment proxy/firewall plan |
| `PORT` | Listener port | `5000` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated exact browser origins | Empty means no browser origins outside explicit development mode |
| `DB_HOST`, `DB_PORT` | PostgreSQL endpoint | Local DB in example |
| `DB_SSL_MODE` | PostgreSQL TLS policy | `disable` in local example; production defaults to and requires `verify-full` |
| `DB_SSL_CA` | Optional private PostgreSQL CA file | Absolute path; use for a CA not in the runtime trust store |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL credentials | Supply through local/deployment secret management |
| `DB_POOL_MAX` | Maximum pool size | `10` |
| `DB_IDLE_TIMEOUT_MS` | Idle connection timeout | `30000` |
| `DB_CONNECTION_TIMEOUT_MS` | Connection timeout | `5000` |
| `FIREBASE_PROJECT_ID` | Expected Firebase token project | Must match the project issuing client ID tokens |
| `ADMIN_FIREBASE_UIDS` | Firebase UIDs allowed to use admin APIs | Comma-separated server-side allowlist; empty disables admin access |
| `AI_CHAT_COMPLETIONS_URL` | OpenAI-compatible chat completions endpoint | Optional; HTTPS required except loopback in development |
| `AI_MODEL` | Provider model identifier | Optional; no model is assumed or substituted |
| `AI_API_KEY` | Provider credential | Optional; backend secret only, never put in Flutter or source control |
| `PRESCRIPTION_STORAGE_DIR` | Private document directory | Absolute path outside the repository |
| `PRESCRIPTION_STORAGE_DRIVER` | Write target, `local` or `supabase` | Set explicitly before enabling staging or production uploads |
| `SUPABASE_STORAGE_URL`, `SUPABASE_STORAGE_BUCKET` | Supabase project URL and private bucket | For the `supabase` driver |
| `SUPABASE_STORAGE_SECRET_KEY` | Backend-only Supabase secret key | Store in the deployment secret manager |
| `ENABLE_LOCAL_PRESCRIPTION_UPLOAD` | Development-only local upload switch | Must be `true` with `NODE_ENV=development` and loopback `HOST` |
| `ENABLE_PRESCRIPTION_UPLOAD` | Explicit staging/production upload switch | Defaults to `false`; only enable after durable private storage, permissions, and backup/restore are verified |

`CORS_ALLOWED_ORIGINS` accepts origins only (for example,
`https://app.example.org`), not paths or wildcard patterns. CORS is not
authentication; private routes still require Firebase authentication and
server-side ownership checks. Native Android clients do not rely on browser
CORS.

### Admin Dashboard

The admin API requires a verified Firebase ID token and a server-side
`ADMIN_FIREBASE_UIDS` allowlist match; client-supplied roles are not trusted.
`GET /api/admin/overview` returns aggregate operational counts only and sets
`Cache-Control: no-store`. Users can report community posts and comments.
Administrators can review the open queue, hide or dismiss reports, restore
hidden content, and inspect recent actions. Migration 006 adds soft-moderation
state, reports, and an append-only audit log; the app database role cannot
update, delete, or truncate audit records. Migration 007 adds account status,
authenticated suspension/restoration, administrator-target protection, and
audited account changes. A deferred database trigger rejects any account
status transition without the corresponding audit action in the same
transaction. The new API checks account status during
authentication, so migration 007 must be applied before deploying that API
version. Staging administrator configuration and live acceptance remain
unverified.

Routes:

- `POST /api/community/reports` — authenticated report with `content_type`,
  `content_id`, and a reason; content IDs are checked server-side.
- `GET /api/admin/reports` — allowlisted administrator's open community queue.
- `POST /api/admin/reports/:id/resolve` — `HIDE` or `DISMISS`, with an optional
  resolution note.
- `PUT /api/admin/content/:type/:id/visibility` — allowlisted administrator
  restore/hide action; each actual change is recorded.
- `GET /api/admin/users?query=...` — search accounts by username, returning
  only account ID, username, status, and creation time.
- `PUT /api/admin/users/:id/status` — set `ACTIVE` or `SUSPENDED` with a
  required audit note; current/configured administrator accounts cannot be
  suspended.
- `GET /api/admin/audit` — paginated recent moderation actions.

### AI Health Assistant

The authenticated `POST /api/ai/health-assistant` endpoint accepts only
`{"message":"..."}` (1-4000 characters) and proxies that single question to
the explicitly configured OpenAI-compatible chat-completions endpoint. The
server does not store conversation history or send profile/medicine records.
The Flutter screen asks for consent before sending a question and warns users
not to include identifying information. The API returns `503` when provider
configuration is absent; it does not generate placeholder answers.

Configure the provider URL, model, and API key only after reviewing the
provider's medical-use limitations, data-retention terms, and applicable
privacy requirements. A safety-oriented system prompt and fixed disclaimer
are not a substitute for clinical validation or a guarantee that a model
cannot produce unsafe content. The local per-process limit is 8 requests per
authenticated user per minute; deploy a shared gateway rate limit for
multi-instance hosting. This feature has automated contract tests, but no
provider credentials or live model were available for clinical/provider
acceptance testing.

See [AI provider and safety acceptance](docs/AI_HEALTH_ASSISTANT_ACCEPTANCE.md)
for provider/privacy gates and the clinician-reviewed evaluation protocol.

### TFLite medicine recognition

Recognition remains blocked until a real licensed model and evaluation
dataset, labels, and preprocessing contract are supplied. The project includes
a standard-library evaluator for scoring predictions from a separately
validated TFLite runner:

```bash
python3 -m unittest discover -s scripts -p 'test_*.py'
python3 scripts/evaluate_medicine_recognition.py \
  --model /secure/path/validated-model.tflite \
  --predictions-csv /secure/path/locked-eval-predictions.csv \
  --dataset-reference APPROVED_DATASET_REVISION \
  --dataset-license APPROVED_LICENSE_REFERENCE
```

The script checks the model file identifier and reports hashes and aggregate
classification metrics. It does not load the model, perform inference, verify
dataset provenance, or establish clinical acceptance. Unit fixtures are
synthetic and are not model results. See
[TFLite model acceptance](docs/TFLITE_MODEL_ACCEPTANCE.md).

## Run and test

```bash
npm run test:isolated
npm audit
npm run demo:local
```

`npm run demo:local` starts a loopback-only local development API after
checking the development Firebase identity, local `medimate_dev` database,
PostgreSQL 18, migration history 001–009, and disabled prescription uploads.
It does not run migrations or connect to staging/production. See the
[local demo guide](docs/LOCAL_DEMO.md) for private local setup and Android
emulator/device connection instructions.

`npm run test:isolated` creates a temporary loopback-only PostgreSQL cluster,
uses a dedicated application role, applies migrations 001–009 only to its
disposable `medimate_integration_test` database, runs the medicine integration
tests first, then admin moderation persistence tests, then the full unfiltered
backend suite. It stops and removes the temporary cluster afterward. It
requires local PostgreSQL 18 tools
(`pg_config`, `initdb`, `pg_ctl`, and `psql`) and must not be run as root.
PostgreSQL integration tests fail closed unless explicitly configured for this
local disposable database; they do not silently target `medimate_dev`.

Run `npm run check:staging` with `MEDIMATE_STAGING_URL` set to the staging HTTPS
origin for read-only smoke checks. The [staging identity procedure](docs/STAGING_FIREBASE_IDENTITY_ACCEPTANCE.md)
lists the optional synthetic accounts and test fixtures.

Use `npm run check:synthetic -- --synthetic-writes` for authenticated
acceptance with two distinct, verified, synchronized QA accounts. Supply
`MEDIMATE_STAGING_URL`, `MEDIMATE_STAGING_EXPECTED_REVISION`,
`MEDIMATE_QA_OWNER_TOKEN`, and `MEDIMATE_QA_OTHER_TOKEN` through a protected
shell environment. The runner creates a synthetic family profile and
prescription, checks ownership and file integrity, and attempts cleanup.
`--ai-provider` uses one general educational question. `--ai-quota` requires
a fresh second account's quota window and tests it without prompting the
provider.

The server checks the configured prescription storage before listening.
The filesystem driver requires a private directory. The Supabase driver
checks that its bucket is private before startup and each write. Reads and
deletes use the format of the stored key to find legacy or cloud files.

## Database documentation

- [Entity overview](docs/database/entities.md)
- [Data dictionary](docs/database/data_dictionary.md)
- [Constraints and authorization notes](docs/database/constraints.md)
- [ERD](docs/database/ERD.md)
- [Dose Log API and Flutter integration](docs/DOSE_LOG_API_FLUTTER_INTEGRATION.md)
- [Provider-neutral production deployment preparation](docs/DEPLOYMENT.md)
- [Project status and release tracker](docs/PROJECT_STATUS_AND_RELEASE_READINESS.md)

## Deployment and release limitations

- Use a stable HTTPS endpoint and a trusted TLS-terminating deployment
  platform/proxy before serving real clients.
- Configure the API's `FIREBASE_PROJECT_ID` to the staging/production Firebase
  project that issued the client token; verify with real tokens before release.
- Configure exact browser CORS origins if a browser client needs access.
- Follow the [private storage and recovery procedure](docs/DEPLOYMENT.md#supabase-prescription-storage)
  before enabling document uploads for real users.
- Configure database TLS, least-privilege roles, network policy, backups,
  monitoring, and rate limiting as part of deployment review.

These are release gates, not properties guaranteed by passing unit tests.
