# Staging database rollout: migrations 005–007

**Status: PREPARED, NOT EXECUTED**  
**Required approval:** explicit approval for the named staging target and this
exact migration set.

## Approval and scope

This document is a rollout procedure only. No existing database was inspected
or changed while preparing it. **Do not run the apply steps without explicit
approval from the staging database owner.** The disposable test run is not a
staging approval or a substitute for an operator backup.

The approved target must be positively identified as the staging database by
the operator before connecting. Do not use a production, development, or
personal database as a substitute.

## Migration review

### Migration 005 — medicine refill threshold

- Adds nullable `medicines.refill_threshold NUMERIC(12,3)`.
- Adds a `CHECK` allowing `NULL` or values greater than or equal to zero.
- Does not update existing medicine rows; existing thresholds remain `NULL`.
- Runs in a transaction and records version `005`.
- Is **one-shot, not idempotent**: replay fails on the existing column; the
  transaction prevents a duplicate history insert.
- The disposable PostgreSQL integration run verified the column shape,
  constraint, preservation of a pre-existing medicine row, and atomic replay
  failure.

### Migration 006 — community reports and audit

- Adds `VISIBLE` moderation status to existing posts/comments with a default;
  existing content is retained and defaults to visible.
- Creates user-submitted reports and an append-only administrator audit log.
- Constrains report/action states and adds indexes for open reports and audit
  history.
- Prevents app-role update/delete/truncate of audit records and adds database
  triggers rejecting mutation.
- Runs in a transaction and records version `006`.
- Is **one-shot, not idempotent**. It assumes migrations 001–005 and the
  `medimate_app` database role already exist.
- The disposable PostgreSQL integration run verified an existing post remains
  visible, moderation actions persist, and the app role cannot update audit
  rows.

### Migration 007 — administrator account moderation

- Adds `users.account_status` with a `NOT NULL DEFAULT 'ACTIVE'` value and a
  constraint allowing only `ACTIVE` or `SUSPENDED`; existing users remain
  active.
- Expands administrator audit action and target constraints to include user
  account suspension and restoration.
- Adds an index for account status and username searches.
- Adds a deferred database constraint trigger requiring each account-status
  transition to have the matching `SUSPEND_USER` or `RESTORE_USER` audit action
  in the same transaction. This preserves an audit event even if a status
  update bypasses the repository method.
- Runs in a transaction and records version `007`.
- Is **one-shot, not idempotent**. It assumes migrations 001–006 and the
  existing audit constraints are present.
- The disposable PostgreSQL integration run verified existing users remain
  active, that unaudited status changes are rejected, and that
  suspension/restoration and audit writes succeed together.
- The isolated test workflow additionally created and verified a custom-format
  backup of synthetic migration fixtures, restored it into a second disposable
  database, and checked migration history plus representative rows. This is
  not evidence of a hosted backup, retention policy, or prescription-volume
  recovery.

These migrations are additive and preserve existing row values. They are not
zero-lock operations: `ALTER TABLE` requires PostgreSQL table locks, so the
operator must check staging activity and schedule an acceptable maintenance
window. The disposable tests do not establish lock duration or staging load
impact.

The new API authentication middleware reads `users.account_status` for each
verified account. Apply migration 007 **before** deploying that backend code;
without the column, authenticated API requests fail closed. The previous API
version can run against the additive schema, but it does not enforce account
suspensions. Do not roll back to it after suspensions unless access implications
have been reviewed and the accounts are safely handled.

## Before applying

1. Obtain explicit staging-owner approval for this exact migration set and
   deployment window. Approval must name the staging database; it does not
   authorize changes to development, production, or any other database.
2. Configure a protected libpq service entry named for the approved staging
   target and verify its TLS policy. Do not put a password or URI in the
   command line or shell history. Keep any credential files owner-readable
   only.
3. Perform the read-only identity and history preflight below. Confirm the
   expected database name, host, user, PostgreSQL version, current migration
   history, role privileges, and that no concurrent deployment/migration is
   running. Stop on any mismatch.
4. Take a consistent database backup to an encrypted, access-restricted
   location. Record the backup identifier and retention location outside
   application logs. Independently snapshot the private prescription storage
   volume if it contains data; database backup alone is not a full application
   recovery point.
5. Verify the backup archive can be listed, then perform a restore drill into a
   separate disposable database and verify application/schema consistency.
   Never restore over any existing database as part of this procedure.
6. Confirm `medimate_app` has only effective `SELECT`/`INSERT` privileges on
   `admin_audit_log`; check inherited roles as well. The migration operator
   must use a separate authorized migration role.
7. Test the exact migration files and deployment artifact in an isolated
   staging-like database using the local disposable workflow. Do not infer
   migration readiness from unit tests alone.
8. Freeze the reviewed migration files. Record their SHA-256 digests in the
   change record and verify the same digests in the exact deployment artifact:

   ```sh
   sha256sum database/migrations/005_add_medicine_refill_threshold.sql \
     database/migrations/006_community_moderation_and_admin_audit.sql \
     database/migrations/007_admin_user_moderation.sql
   ```

   Do not edit an approved migration after review. Any correction must be
   separately reviewed as a new forward-only migration.

Do not put a database password or full secret-bearing DSN in shell history,
logs, screenshots, issue comments, or this document. Use the approved secret
manager or protected `psql` service configuration.

## Read-only preflight

Run this only after the staging owner has approved access to the named target.
These commands perform read-only checks; they do not apply migrations. The
service name must resolve to the explicitly approved staging endpoint.

```sh
PGSERVICE=medimate_staging_migration psql -X -v ON_ERROR_STOP=1 \
  --tuples-only --no-align --command="
    SELECT current_database(), current_user,
           current_setting('server_version'),
           inet_server_addr(), inet_server_port();
    SELECT version, description
    FROM public.schema_migrations
    ORDER BY version;
    SELECT has_table_privilege(
             'medimate_app', 'public.admin_audit_log', 'SELECT'),
           has_table_privilege(
             'medimate_app', 'public.admin_audit_log', 'INSERT'),
           has_table_privilege(
             'medimate_app', 'public.admin_audit_log', 'UPDATE'),
           has_table_privilege(
             'medimate_app', 'public.admin_audit_log', 'DELETE'),
           has_table_privilege(
             'medimate_app', 'public.admin_audit_log', 'TRUNCATE');
  "
```

Record only sanitized database identity, PostgreSQL version, migration
versions, and boolean privilege results. Do not capture row data, patient
information, credentials, or Firebase tokens. Verify the returned database
name and endpoint against the approval record out-of-band before proceeding.

Migration history must be a contiguous prefix of `001`–`007`. Apply only the
missing suffix:

| Verified current history | Allowed next migrations |
|---|---|
| `001`–`004` | `005`, then `006`, then `007` |
| `001`–`005` | `006`, then `007` |
| `001`–`006` | `007` |
| `001`–`007` | No-op; do not replay |
| Any gap, unknown version, unexpected description, or absent history table | Stop and obtain maintainer review |

Never edit migration history manually or rerun a migration because the client
lost its connection. First inspect the committed migration history and schema
read-only, then determine whether the transaction committed.

## Backup and restore evidence

The backup destination must already be encrypted and access-restricted. Use a
protected libpq service configuration and a private output path; keep terminal
logging disabled for commands that could reveal infrastructure details.

```sh
umask 077
PGSERVICE=medimate_staging_migration pg_dump \
  --format=custom \
  --file=/approved/encrypted/backup/location/medimate-staging-before-005-007.dump \
  --dbname=medimate_staging
PGSERVICE=medimate_staging_migration pg_restore \
  --list /approved/encrypted/backup/location/medimate-staging-before-005-007.dump
```

The example path is a placeholder and must be replaced with a verified
encrypted destination before use. `pg_restore --list` checks archive
readability, not recoverability. Complete a restore drill using a separately
named, disposable database and an isolated service configuration. Confirm the
restored schema and application checks without printing personal data. Include
the private prescription volume in the recovery plan and verify its backup
independently. Never use a restore command with an existing target database.

## Apply sequence

The operator should use the approved staging connection and run each migration
once, in order, as the authorized migration role. Apply all three as a
controlled rollout before deploying backend code that checks account status:

```sh
PGSERVICE=medimate_staging_migration \
PGOPTIONS='-c lock_timeout=5s -c statement_timeout=2min' \
psql -X -v ON_ERROR_STOP=1 --dbname=medimate_staging \
  -f database/migrations/005_add_medicine_refill_threshold.sql
PGSERVICE=medimate_staging_migration \
PGOPTIONS='-c lock_timeout=5s -c statement_timeout=2min' \
psql -X -v ON_ERROR_STOP=1 --dbname=medimate_staging \
  -f database/migrations/006_community_moderation_and_admin_audit.sql
PGSERVICE=medimate_staging_migration \
PGOPTIONS='-c lock_timeout=5s -c statement_timeout=2min' \
psql -X -v ON_ERROR_STOP=1 --dbname=medimate_staging \
  -f database/migrations/007_admin_user_moderation.sql
```

Run only the commands corresponding to the missing suffix from the verified
preflight. The service must be bound to the approved target; the explicit
database name is a second guard. The commands above were not run during
preparation. Stop on any error or lock timeout. Each migration is
transactional, but the three-migration sequence is not one transaction: earlier
migrations may already be committed if a later one fails. Recheck history and
schema before deciding the next step; do not rerun blindly.

The `lock_timeout` makes a busy target fail quickly rather than wait
indefinitely. A timeout is a stop condition, not a reason to increase the limit
without operator review. Do not deploy the new backend version until migration
007 is verified: its authentication middleware checks `users.account_status`
and fails closed if the column is unavailable.

## Post-apply verification

Run read-only checks against the approved target and record sanitized results:

```sql
SELECT version, description
FROM public.schema_migrations
WHERE version IN ('005', '006', '007')
ORDER BY version;

SELECT data_type, numeric_precision, numeric_scale, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'medicines'
  AND column_name = 'refill_threshold';

SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'users'
  AND column_name = 'account_status';

SELECT count(*) AS account_status_audit_trigger_count
FROM pg_trigger
WHERE tgrelid = 'public.users'::regclass
  AND tgname = 'users_account_status_requires_audit'
  AND tgconstraint <> 0
  AND NOT tgisinternal;

SELECT has_table_privilege('medimate_app', 'public.admin_audit_log', 'SELECT')
       AS can_select,
       has_table_privilege('medimate_app', 'public.admin_audit_log', 'INSERT')
       AS can_insert,
       has_table_privilege('medimate_app', 'public.admin_audit_log', 'UPDATE')
       AS can_update,
       has_table_privilege('medimate_app', 'public.admin_audit_log', 'DELETE')
       AS can_delete,
       has_table_privilege('medimate_app', 'public.admin_audit_log', 'TRUNCATE')
       AS can_truncate;
```

Expected final history is exactly `001`–`007`; the versions newly recorded
must match the preflight missing suffix. Threshold is nullable
`numeric(12,3)`; `account_status` is non-null with default `ACTIVE`;
the deferred account-status audit trigger count is `1`;
`can_select` and `can_insert` are true; `can_update`, `can_delete`, and
`can_truncate` are false. Also verify the named check constraints, moderation
columns/tables, and indexes with read-only catalog queries.

After schema checks:

1. Run `npm run test:isolated` from the backend repository as a separate local
   regression check. It uses a fresh loopback-only disposable database; it is
   not a test of the staging database.
2. Deploy the backend only after migration 007 is confirmed. Verify the
   authenticated `/api/health`/readiness endpoint over the approved staging
   HTTPS route and inspect sanitized application health logs.
3. Run staging smoke checks only with designated, non-patient test fixtures
   and approved staging credentials. Verify medicine threshold reads/writes,
   report queue reads, admin audit reads, and account-status enforcement.
   Do not suspend an existing user, submit real patient data, or invoke
   production services for these checks.
4. Verify the app database role still cannot mutate audit rows and confirm
   backup identifiers and prescription-volume recovery evidence are recorded.

Do not print row contents, patient data, report reasons, Firebase tokens, or
credentials in the verification report. The live smoke checks require a
separately approved staging target and credentials and were not performed
during preparation.

## Rollback and recovery

There are deliberately no automatic down migrations. Dropping the threshold
would lose user-configured refill values; dropping reports/audit would destroy
moderation evidence. Do not drop columns or tables as a rollback.

The safe default is **application rollback with migrations/data retained**.
The previous application version can run against the additive schema, but
does not enforce account suspensions. Once account or community moderation
actions have occurred, an older API may ignore those states and grant access
or expose hidden content. In that state, do not roll back to that API version
without a reviewed compatibility plan. Prefer a forward fix.

Applied SQL migrations are forward-only. Do not create or run down migrations
that drop the refill threshold, reports, audit evidence, moderation state, or
account status. If a defect is found, stop the rollout, preserve the current
backup and logs, and prepare a reviewed higher-numbered corrective migration.
Do not alter an already-applied migration file or manually change
`schema_migrations`.

Restoring the pre-migration backup is a destructive replacement of the
staging database and can discard post-backup changes. It requires separate
explicit owner approval, an impact review, and a verified recovery point.
Never restore this backup to or over any other environment.

## Current evidence

Migrations 001–007, including the 005 replay/preservation checks, 006
content/audit checks, and 007 existing-account and account-moderation checks,
passed on the disposable local
`medimate_integration_test` PostgreSQL database. This is not evidence that
staging has these migrations or that a staging backup/restore has been tested.
No existing database was queried or changed during preparation; the rollout
steps remain approval-gated.
