# MediMate Backend Deployment Preparation

Use this guide to roll out the API and private storage. The existing Render
service is used for staging checks. Confirm the target environment and
its Firebase project before applying changes.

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
    └── private Supabase bucket or mounted volume ── prescription documents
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

The existing MediMate production ledger already contains migrations 001–009.
For this submission, deployment checks are read-only. Use the following
procedure for a fresh or separately approved target.

1. Provision PostgreSQL with a least-privilege application role and verified
   TLS.
2. Take a backup before schema changes.
3. Review the SQL files in `database/migrations/` against the target schema.
4. Apply migrations 001–009 in order for a fresh database. If 001–007 are
   already recorded, apply 008 and 009. The API container leaves migration rollout
   to the deployment operator.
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

## Optional Firebase relay and push

For an approved backend environment, set
`FIREBASE_COMMUNITY_EVENTS_DATABASE_URL` to that environment's Firebase
Realtime Database HTTPS origin. Use a dedicated instance with client
reads/writes denied and a Firebase Admin credential authorized to the
instance. Only opaque post-change hints cross the relay. PostgreSQL stores
community content and the API authorizes SSE subscribers. Confirm delivery
between two instances and local SSE operation during relay downtime.

The FCM build flag is off in the distributed APK. Set
`MEDIMATE_PUSH_ENABLED=true` when building for an approved environment that
has the new device registration routes. Register and remove one approved
test device from Profile. Use the authorized Firebase Admin SDK to deliver
one generic test message to that installation ID. The installation ID is
stored as the protected device token field. Keep it out of logs and chats.
Device registration does not transmit messages.

## Supabase prescription storage

Create a dedicated private bucket. Allow PDF, JPEG, and PNG and set its file
size limit to `10485760` bytes. Keep the bucket inaccessible to anonymous and
ordinary Supabase clients. Review existing broad Storage policies before
writing any documents. Firebase authentication and patient ownership checks
run in MediMate before Storage is contacted. Downloads flow through the API
with `Cache-Control: no-store`. See [Supabase bucket security](https://supabase.com/docs/guides/storage/buckets/fundamentals).

Configure these values in the backend deployment environment.

```dotenv
PRESCRIPTION_STORAGE_DRIVER=supabase
SUPABASE_STORAGE_URL=https://your-project-ref.supabase.co
SUPABASE_STORAGE_BUCKET=prescriptions
SUPABASE_STORAGE_SECRET_KEY=
ENABLE_PRESCRIPTION_UPLOAD=false
```

Set the key value from the deployment secret store. Use a backend-only
`sb_secret_` key. Supabase secret keys have elevated project-wide access.
Keep `medimate_private` out of the Supabase Data API exposed schemas.
If the API connects as a separate database role, grant it access to the
deletion queue and shared AI request limits. Replace `medimate_app` with that role.

```sql
GRANT USAGE ON SCHEMA medimate_private TO medimate_app;
GRANT SELECT, INSERT, UPDATE, DELETE
ON medimate_private.prescription_file_deletions TO medimate_app;
GRANT SELECT, INSERT, UPDATE, DELETE
ON medimate_private.health_assistant_rate_limits TO medimate_app;
```

Set `ENABLE_PRESCRIPTION_UPLOAD=true` in staging after the bucket and real
backup paths are ready. With two synthetic Firebase accounts, upload a document,
compare its downloaded bytes, verify unauthenticated and cross-account reads
are denied, and verify cross-account deletion is denied. Restart or redeploy
the API and download the same document again. Delete it as its owner, check
that the API no longer returns it, and confirm the bucket object disappears.
The API removes metadata and records the deletion job in one PostgreSQL
statement. If Storage is unavailable the worker retries the job.
Keep the API runtime available for retries. If the host sleeps, queued jobs
resume when the service wakes.

For the current live service, the release owner reports
`PRESCRIPTION_STORAGE_DRIVER=supabase`,
`SUPABASE_STORAGE_BUCKET=prescriptions`,
`ENABLE_PRESCRIPTION_UPLOAD=true` and
`ENABLE_LOCAL_PRESCRIPTION_UPLOAD=false`. Read-only checks confirmed the
private 10 MiB bucket and a healthy backend on revision `2e695d6`.
Authenticated file acceptance remains tracked in
[Final submission status](FINAL_SUBMISSION_STATUS.md).

Legacy filesystem records continue using `PRESCRIPTION_STORAGE_DIR`. Keep
the old private volume available until every referenced file is accounted for.
Before changing a bucket name or Supabase project, copy and verify every
referenced object with writes paused. Preserve the object names and update
the configuration together. To pause new uploads, turn off their flag and
keep the configured storage driver available for existing reads and deletes.
An intentionally provisioned mounted-volume deployment sets
`PRESCRIPTION_STORAGE_DRIVER=local` before enabling uploads.

## Credential rotation and recovery

Rotate the exposed PostgreSQL credential through the database control plane
and update the Render secret for the same database role. Coordinate the switch
with all services using that role. Record when the old credential was revoked,
the current deploy revision, and successful HTTPS API and database readiness
checks. Use Render's `/api/health/database` health check and an external check
for the public API if available. `/api/health` includes a Git revision when
provided by `RENDER_GIT_COMMIT` or `MEDIMATE_REVISION`. Alert on repeated API or
database failures and on `MediMate prescription file removal scheduled for retry`.
Check queue age using aggregate counts and timestamps. Keep credentials,
authorization headers, document identifiers, and request bodies out of logs.

Choose and record the recovery point and recovery time objectives before
production. Back up PostgreSQL and private files to an encrypted, access-
restricted destination. Include `medimate_private` with `public` in any
schema-filtered database backup. Supabase database backups contain database
metadata. Back up the actual bucket objects separately using the Storage API
or the Supabase S3 endpoint. See [Supabase backup behavior](https://supabase.com/docs/guides/platform/backups).

For a coordinated backup or restore drill, pause prescription writes and
deletions, drain the queue, and stop its workers before capturing the database
and object copies as one recovery point. Investigate unresolved queue items or
unreferenced objects before declaring the backup complete. Restore into a
separate database and private bucket. Point an isolated API at the restored
resources. Confirm migration history, referenced-object counts, sample file
checksums, owner-only access, and time to restore. Record only aggregate
results and use a synthetic recovery fixture where possible. The disposable
drill runs with `npm run test:isolated` and restores both the PostgreSQL fixture
and its matching private prescription file.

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
