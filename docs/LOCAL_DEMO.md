# Local MediMate demo

This workflow starts only the local development API. It does not start,
configure, or connect to staging/production, apply migrations, or enable
prescription uploads. It is not an always-on hosted service.

## Prerequisites

- Node.js/npm and PostgreSQL 18.
- A local `medimate_dev` database with migrations `001`–`009` already applied.
- A non-superuser `medimate_app` login restricted to the local PostgreSQL
  instance.
- Firebase Application Default Credentials (ADC) for
  `medimate-dev-forhan`. The credentials must be available through the normal
  gcloud ADC file or `GOOGLE_APPLICATION_CREDENTIALS`; never print or copy
  credential contents into the repository.
- A private prescription-storage directory outside both repositories. Uploads
  remain disabled by this workflow.

## One-command API startup

From a terminal:

```bash
cd ~/Development/MediMate/medimate_backend
npm ci
cp .env.example .env
chmod 600 .env
${EDITOR:-vi} .env
npm run demo:local
```

In the ignored `.env`, configure a loopback PostgreSQL host, database
`medimate_dev`, role `medimate_app`, the local database password, Firebase
project `medimate-dev-forhan`, and an absolute prescription storage path
outside the workspace. Keep both prescription upload flags `false`. The
file must remain a regular file owned by the developer with mode `0600`; the
startup command does not print environment values.

If gcloud ADC is not already configured for the development project, set it
up using the approved developer account before starting. The launcher checks
that ADC is a private user-owned regular file and that an explicit credential
`project_id`, when present, matches the development project. It does not change Firebase
configuration or make a Firebase network call during startup.

Before launching the API, `demo:local` verifies that the API listener is
loopback-only and available, confirms the exact local PostgreSQL identity,
checks the current PostgreSQL version, non-superuser app role, and contiguous
migration history `001`–`009` in a `READ ONLY` transaction. It refuses staging
or production database/Firebase identities, enabled prescription uploads,
and prescription storage inside the workspace. It never applies migrations.
Press Ctrl-C to stop the API.

In another terminal, confirm the local service is ready:

```bash
curl --fail --silent --show-error http://127.0.0.1:5000/api/health
curl --fail --silent --show-error http://127.0.0.1:5000/api/health/database
```

The database health route returns only a generic status, not records.

## Android demo connection

The Android client requires a running API because patient, medicine, schedule,
prescription metadata, community, reports, pharmacy reviews, and admin data
are served by the backend. A built APK alone does not include PostgreSQL data
or run an API server.

Use the development Android Firebase configuration and matching development
backend identity. The Android Google Services config must be provisioned
locally for the production flavor and must match `medimate-dev-forhan`; keep
it out of source control and distributable archives when it is local/private.
Do not use the staging Firebase client with this development database.

For an Android emulator, run the development flavor in debug mode so Android's
debug manifest permits local HTTP:

```bash
cd ~/Development/MediMate/medimate_app
flutter run \
  --flavor production \
  --target lib/main.dart \
  --dart-define=MEDIMATE_API_BASE_URL=http://10.0.2.2:5000
```

For a physical USB-connected device, keep the API bound to host loopback and
create a reversible ADB port forward:

```bash
adb reverse tcp:5000 tcp:5000
flutter run \
  --flavor production \
  --target lib/main.dart \
  --dart-define=MEDIMATE_API_BASE_URL=http://127.0.0.1:5000
```

Remove only that forwarding rule when the demo ends:

```bash
adb reverse --remove tcp:5000
```

Do not use these debug HTTP URLs for release builds. Release builds require an
approved HTTPS API endpoint and matching Firebase project configuration.

## Limitations

- This command is a local development convenience, not cloud hosting,
  monitoring, automatic restarts, or an SLA.
- Authentication needs valid development Firebase credentials and a client
  built with the matching development Firebase project.
- Migrations are deliberately not run at startup.
- Prescription upload remains disabled; secure retrieval and local private
  storage checks remain separate.
- Staging and production require their own explicit operator procedures and
  must not be used as substitutes for this local workflow.
