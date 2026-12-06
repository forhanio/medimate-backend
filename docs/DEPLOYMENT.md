# MediMate Backend Deployment Preparation

This is a provider-neutral production deployment template. It does not create
a public endpoint, provision hosting, open firewall ports, or run migrations.
Hosting has not been provisioned; substitute real infrastructure values only
after an operator approves a target.

## Trust boundaries

```text
Android client
    │ HTTPS (TLS terminates at the approved edge proxy)
    ▼
Private reverse proxy / load balancer
    │ private container network; no public app port
    ▼
MediMate API container (non-root)
    ├── verified TLS ── PostgreSQL
    ├── Firebase Admin via workload identity / ADC
    └── persistent private volume ── prescription documents
```

The API container does not implement TLS itself. Expose it only behind an
approved HTTPS reverse proxy or managed load balancer. Do not publish port
5000 directly to the Internet. Enforce inbound network policy at the hosting
layer and restrict egress to the database, Firebase services, and approved
providers.

## Production environment

Set these non-secret values in the platform's environment configuration:

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=5000
CORS_ALLOWED_ORIGINS=https://your-approved-web-origin.example
DB_SSL_MODE=verify-full
# Optional, only when the database CA is not in the runtime trust store:
# DB_SSL_CA=/run/secrets/postgres-ca.pem
PRESCRIPTION_STORAGE_DIR=/var/lib/medimate/prescriptions
ENABLE_LOCAL_PRESCRIPTION_UPLOAD=false
ENABLE_PRESCRIPTION_UPLOAD=false
FIREBASE_PROJECT_ID=your-production-firebase-project-id
```

Omit `CORS_ALLOWED_ORIGINS` when the service is only used by native Android
clients. Browser origins are denied outside development unless the exact
origins are explicitly allowlisted.

Supply `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` through the
hosting platform's secret manager. `DB_SSL_CA` is optional for databases using
a CA already trusted by the runtime; when used, it must be an absolute path to
a mounted CA certificate. The API validates the server certificate chain and
hostname. It fails startup for a production TLS downgrade or invalid CA path.

### Render/Supabase DNS blocker

An `error_code=DNS` log means the configured `DB_HOST` could not be resolved.
It does not mean TLS must be disabled. In the Render dashboard:

1. Open the MediMate production web service.
2. Open **Environment**.
3. Set `DB_HOST` to the exact PostgreSQL hostname from the approved Supabase
   project's **Connect** page. Do not include `postgresql://`, a database name,
   port, query parameters, quotes, or a path.
4. Set `DB_PORT` to the port shown for that exact Supabase connection method.
5. Set `DB_SSL_MODE=verify-full`. Do not set `disable` or remove certificate
   validation.
6. Keep `DB_NAME`, `DB_USER`, and `DB_PASSWORD` set to the matching approved
   Supabase database values. Secrets must remain in Render's secret
   environment fields, not in source or logs.
7. Save changes and redeploy. If the direct and pooler hostnames differ, use
   only the hostname shown for the connection mode selected in Supabase; do
   not guess or substitute another project's host.
8. The first valid verification result must show the API starting, not the
   `DNS` code. Confirm Supabase DNS and network policy from the provider
   dashboard if a copied provider hostname still does not resolve.

Configure Firebase Admin Application Default Credentials through workload
identity or the hosting provider's secret integration. Do not bake service
account JSON into the image, repository, environment documentation, or logs.
The backend `FIREBASE_PROJECT_ID` must be the same Firebase project that
issues the Android client's ID tokens.

`ENABLE_LOCAL_PRESCRIPTION_UPLOAD` is development-only. The separate
`ENABLE_PRESCRIPTION_UPLOAD` flag is an explicit opt-in for staging or
production with the private filesystem adapter. Keep it `false` until storage
ownership/permissions, encryption, quotas, backup/restore, retention, and
owner-only upload/download have passed staging acceptance. The Docker image
sets it to `false` by default.

## Container image

Build from the backend project directory:

```bash
docker build --pull --tag medimate-api:<release-version> .
```

The Dockerfile:

- uses the production Node environment and verified PostgreSQL TLS;
- installs locked production dependencies only;
- runs as the unprivileged `node` user;
- creates a private prescription-volume mount point;
- contains no application secrets or deployment-specific hostnames.

Before publishing an image, scan it with the organization's approved
container scanner and pin the approved base-image digest in the release build
pipeline. The checked-in base tag is a maintenance baseline, not a guarantee
that a future registry tag resolves to identical bytes.

## Private runtime pattern

Create a private container network and durable volume using the approved
platform's equivalent controls. The application container should join the
proxy's private network without a public port mapping. A Docker-shaped example
(not a command to run until the named network, secret file, volume, and proxy
are provisioned) is:

```bash
docker run --name medimate-api \
  --network medimate-private \
  --restart unless-stopped \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --env-file /secure/path/medimate-production.env \
  --mount type=volume,source=medimate-prescriptions,target=/var/lib/medimate/prescriptions \
  medimate-api:<release-version>
```

Do not add `-p 5000:5000` for an Internet-facing deployment. If the proxy runs
outside the container network, bind any host-side mapping to loopback only and
firewall it so only the proxy can connect.

If the database uses a private CA, mount its certificate read-only at the path
configured by `DB_SSL_CA` (for example
`/run/secrets/postgres-ca.pem`). Omit both the mount and `DB_SSL_CA` when the
database certificate chains to a CA trusted by the runtime.

The persistent volume must be encrypted at rest by the provider, private to
this service, backed up independently from the database, and included in a
tested restore drill. Keep uploaded documents out of image layers, public
object URLs, and request logs. The database and document volume must be
restored to a consistent recovery point.

## Database rollout

1. Provision PostgreSQL with a least-privilege application role and verified
   TLS.
2. Take a backup before schema changes.
3. Review the SQL files in `database/migrations/` against the target schema.
4. Apply migrations 001–007 in order using a controlled operator/CI job before
    deploying backend code that checks `users.account_status`; the API
    container does not run schema migrations automatically.
5. Verify the migration history and constraints using approved SQL checks.
6. Exercise connection failure and certificate rejection before enabling
   application traffic.
7. Verify backup and restore, including prescription-volume restore.

Never point a migration command at an existing database until its target and
backup have been verified. This document contains no command that deletes or
resets data.

## HTTPS edge requirements

- Use a stable DNS name and a publicly trusted certificate (or approved
  private trust configuration for staging).
- Redirect HTTP to HTTPS at the edge; do not allow cleartext API access.
- Use modern TLS policy and renew certificates automatically.
- Keep health checks private or rate-limited as appropriate.
- Forward only trusted proxy headers; do not trust arbitrary client-supplied
  `X-Forwarded-*` headers in app authorization decisions.
- Configure request-size limits, timeouts, DDoS controls, and rate limiting at
  the edge. The current backend does not provide a general API rate limiter.
- Restrict admin/database/metrics endpoints from public ingress.

## Release acceptance (must be completed after hosting exists)

- [ ] Production/staging API is reachable only through approved HTTPS ingress.
- [ ] An invalid/untrusted DB certificate prevents connection.
- [ ] A real development Firebase ID token receives HTTP 401 from staging.
- [ ] A real staging Firebase ID token succeeds on the correct API project.
- [ ] Follow the approval-gated [staging Firebase identity and
      cross-project test procedure](STAGING_FIREBASE_IDENTITY_ACCEPTANCE.md);
      do not use developer `.env` values as staging evidence.
- [ ] CORS responds only to exact approved browser origins.
- [ ] PostgreSQL least-privilege access and database backups are verified.
- [ ] Prescription storage is private, durable, owner-checked, backed up, and
      restored in a drill before uploads are enabled.
- [ ] Signed Android release APK uses the verified staging Firebase project
      and real HTTPS API URL.
- [ ] Device smoke tests pass before distribution.

Passing automated tests or building a container does not satisfy these
environment-specific checks.
