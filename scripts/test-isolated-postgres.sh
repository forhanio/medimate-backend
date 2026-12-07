#!/usr/bin/env bash
set -euo pipefail

backend_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ "$(id -u)" -eq 0 ]]; then
  echo "Run the isolated PostgreSQL test script as an unprivileged user" >&2
  exit 1
fi
pg_bin="${PG_BIN:-$(pg_config --bindir)}"
for binary in initdb pg_ctl pg_dump createdb pg_restore; do
  if [[ ! -x "$pg_bin/$binary" ]]; then
    echo "Missing PostgreSQL binary: $pg_bin/$binary" >&2
    exit 1
  fi
done

test_root="$(mktemp -d "${TMPDIR:-/tmp}/medimate-pgtest.XXXXXX")"
server_started=0

cleanup() {
  local result=$?
  trap - EXIT
  if [[ "$server_started" -eq 1 ]]; then
    "$pg_bin/pg_ctl" -D "$test_root/data" -m fast stop >/dev/null 2>&1 || true
  fi
  rm -rf -- "$test_root"
  exit "$result"
}
trap cleanup EXIT

umask 077
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex') + '\n')" \
  > "$test_root/admin.pass"
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex') + '\n')" \
  > "$test_root/app.pass"

"$pg_bin/initdb" \
  -D "$test_root/data" \
  -U medimate_test_admin \
  --auth-local=trust \
  --auth-host=scram-sha-256 \
  --pwfile="$test_root/admin.pass" \
  > "$test_root/initdb.log"
mkdir -m 700 "$test_root/socket"

port="$(node -e "const server=require('node:net').createServer(); server.listen(0,'127.0.0.1',()=>{process.stdout.write(String(server.address().port)); server.close()})")"
"$pg_bin/pg_ctl" \
  -D "$test_root/data" \
  -o "-h 127.0.0.1 -p $port -k $test_root/socket" \
  -l "$test_root/server.log" \
  start >/dev/null
server_started=1

IFS= read -r app_password < "$test_root/app.pass"
printf "CREATE ROLE medimate_app LOGIN PASSWORD '%s';\nCREATE DATABASE medimate_integration_test OWNER medimate_app;\n" \
  "$app_password" > "$test_root/bootstrap.sql"
psql -X -v ON_ERROR_STOP=1 \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d postgres \
  -f "$test_root/bootstrap.sql" >/dev/null

echo "Disposable database: medimate_integration_test on 127.0.0.1:$port"
for migration in \
  database/migrations/001_create_users_and_patient_profiles.sql \
  database/migrations/002_create_medicines_and_prescriptions.sql \
  database/migrations/003_create_dose_schedules_and_logs.sql \
  database/migrations/004_create_pharmacy_community_notifications.sql \
  database/migrations/005_add_medicine_refill_threshold.sql \
  database/migrations/006_community_moderation_and_admin_audit.sql \
  database/migrations/007_admin_user_moderation.sql \
  database/migrations/008_prescription_file_deletions.sql \
  database/migrations/009_health_assistant_rate_limits.sql; do
  if [[ "$migration" == *"/005_"* ]]; then
    psql -X -v ON_ERROR_STOP=1 \
      -h "$test_root/socket" -p "$port" \
      -U medimate_test_admin -d medimate_integration_test \
      -c "WITH new_user AS (INSERT INTO public.users (username, email, firebase_uid) VALUES ('migration_preserve_user', 'migration-preserve@example.invalid', 'migration-preserve-test') RETURNING id), new_patient AS (INSERT INTO public.patient_profiles (user_id, display_name, relationship, timezone) SELECT id, 'Migration Preservation Test', 'OTHER', 'Asia/Dhaka' FROM new_user RETURNING id) INSERT INTO public.medicines (patient_profile_id, name, stock_quantity, stock_unit) SELECT id, 'Migration Preservation Test Medicine', 4, 'tablets' FROM new_patient" \
      >/dev/null
  fi
  if [[ "$migration" == *"/006_"* ]]; then
    psql -X -v ON_ERROR_STOP=1 \
      -h "$test_root/socket" -p "$port" \
      -U medimate_test_admin -d medimate_integration_test \
      -c "WITH new_user AS (INSERT INTO public.users (username, email, firebase_uid) VALUES ('moderation_preserve_user', 'moderation-preserve@example.invalid', 'moderation-preserve-test') RETURNING id) INSERT INTO public.posts (user_id, title, content) SELECT id, 'Migration Preservation Test Post', 'Existing community post' FROM new_user" \
      >/dev/null
  fi
  psql -X -v ON_ERROR_STOP=1 \
    -h "$test_root/socket" -p "$port" \
    -U medimate_test_admin -d medimate_integration_test \
    -f "$backend_dir/$migration" >/dev/null
done

printf "GRANT USAGE ON SCHEMA public TO medimate_app;\nGRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO medimate_app;\nGRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO medimate_app;\nREVOKE ALL ON public.schema_migrations FROM medimate_app;\nREVOKE UPDATE, DELETE, TRUNCATE ON public.admin_audit_log FROM medimate_app;\n" \
  > "$test_root/grants.sql"
printf 'GRANT USAGE ON SCHEMA medimate_private TO medimate_app;\nGRANT SELECT, INSERT, UPDATE, DELETE ON medimate_private.prescription_file_deletions TO medimate_app;\n' \
  >> "$test_root/grants.sql"
printf 'GRANT SELECT, INSERT, UPDATE, DELETE ON medimate_private.health_assistant_rate_limits TO medimate_app;\n' \
  >> "$test_root/grants.sql"
psql -X -v ON_ERROR_STOP=1 \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -f "$test_root/grants.sql" >/dev/null

history="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT string_agg(version, ',' ORDER BY version) FROM public.schema_migrations")"
if [[ "$history" != "001,002,003,004,005,006,007,008,009" ]]; then
  echo "Unexpected migration history: $history" >&2
  exit 1
fi
echo "Verified migration history: $history"

column_shape="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT data_type || '|' || numeric_precision || '|' || numeric_scale || '|' || is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='medicines' AND column_name='refill_threshold'")"
if [[ "$column_shape" != "numeric|12|3|YES" ]]; then
  echo "Unexpected refill_threshold column shape: $column_shape" >&2
  exit 1
fi
echo "Verified refill_threshold column: $column_shape"

constraint="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.medicines'::regclass AND conname='medicines_refill_threshold_nonnegative'")"
if [[ "$constraint" != *"refill_threshold IS NULL"* || "$constraint" != *"refill_threshold >= (0)::numeric"* ]]; then
  echo "Unexpected refill_threshold constraint: $constraint" >&2
  exit 1
fi
echo 'Verified refill_threshold constraint: nullable or nonnegative'

preserved_row="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT count(*) || '|' || COALESCE(bool_and(stock_quantity = 4 AND refill_threshold IS NULL)::text, 'false') FROM public.medicines WHERE name='Migration Preservation Test Medicine'")"
if [[ "$preserved_row" != "1|true" ]]; then
  echo "Migration 005 did not preserve the pre-existing medicine row: $preserved_row" >&2
  exit 1
fi
echo 'Verified migration 005 preserved the existing medicine row and left its threshold NULL'

set +e
psql -X -v ON_ERROR_STOP=1 \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -f "$backend_dir/database/migrations/005_add_medicine_refill_threshold.sql" \
  >/dev/null 2>&1
replay_status=$?
set -e
if [[ "$replay_status" -eq 0 ]]; then
  echo 'Migration 005 unexpectedly succeeded on replay' >&2
  exit 1
fi
history_after_replay="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT string_agg(version, ',' ORDER BY version) FROM public.schema_migrations")"
if [[ "$history_after_replay" != "$history" ]]; then
  echo "Migration replay changed history: $history_after_replay" >&2
  exit 1
fi
echo 'Verified migration 005 is one-shot and failed replay leaves migration history unchanged'

preserved_post="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT count(*) || '|' || COALESCE(bool_and(moderation_status = 'VISIBLE')::text, 'false') FROM public.posts WHERE title='Migration Preservation Test Post'")"
if [[ "$preserved_post" != "1|true" ]]; then
  echo "Migration 006 did not preserve the existing community post: $preserved_post" >&2
  exit 1
fi
echo 'Verified migration 006 preserved an existing community post as visible'

preserved_user_status="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT account_status FROM public.users WHERE firebase_uid='migration-preserve-test'")"
if [[ "$preserved_user_status" != "ACTIVE" ]]; then
  echo "Migration 007 did not preserve the existing user as active: $preserved_user_status" >&2
  exit 1
fi
echo 'Verified migration 007 preserved an existing user as active'

status_audit_trigger="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "SELECT count(*) FROM pg_trigger WHERE tgrelid='public.users'::regclass AND tgname='users_account_status_requires_audit' AND tgconstraint <> 0 AND NOT tgisinternal")"
if [[ "$status_audit_trigger" != "1" ]]; then
  echo "Migration 007 did not install the deferred account audit trigger: $status_audit_trigger" >&2
  exit 1
fi
echo 'Verified migration 007 requires account status audit actions at transaction commit'

fixture_key=839bb936beaa48b0a2d207c9c889eaa1
mkdir -m 700 "$test_root/private-files" "$test_root/restored-files"
printf '%%PDF-1.4\n%% synthetic restore fixture\n%%%%EOF\n' > "$test_root/private-files/$fixture_key"
fixture_size="$(wc -c < "$test_root/private-files/$fixture_key")"
psql -X -v ON_ERROR_STOP=1 \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "INSERT INTO public.prescriptions (patient_profile_id, file_key, mime_type, file_size_bytes) SELECT id, '$fixture_key', 'application/pdf', $fixture_size FROM public.patient_profiles WHERE display_name='Migration Preservation Test'" \
  >/dev/null

tar -cf "$test_root/medimate-private-files.tar" -C "$test_root/private-files" "$fixture_key"
backup_file="$test_root/medimate-synthetic.dump"
"$pg_bin/pg_dump" \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  --format=custom --file="$backup_file"
if [[ ! -s "$backup_file" ]]; then
  echo 'Synthetic database backup was not created' >&2
  exit 1
fi
"$pg_bin/pg_restore" --list "$backup_file" > "$test_root/backup.list"
if ! grep -q 'TABLE DATA public medicines' "$test_root/backup.list" ||
   ! grep -q 'TABLE DATA public schema_migrations' "$test_root/backup.list" ||
   ! grep -q 'TABLE DATA public prescriptions' "$test_root/backup.list" ||
   ! grep -q 'TABLE DATA medimate_private prescription_file_deletions' "$test_root/backup.list"; then
  echo 'Synthetic database backup is missing expected table data' >&2
  exit 1
fi
"$pg_bin/createdb" \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -O medimate_test_admin \
  medimate_restore_test
"$pg_bin/pg_restore" \
  --exit-on-error --no-owner \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_restore_test \
  "$backup_file"
tar -xf "$test_root/medimate-private-files.tar" -C "$test_root/restored-files"
cmp "$test_root/private-files/$fixture_key" "$test_root/restored-files/$fixture_key"
restored_state="$(psql -X -At \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_restore_test \
  -c "SELECT (SELECT count(*) FROM public.medicines WHERE name='Migration Preservation Test Medicine') || '|' || (SELECT count(*) FROM public.posts WHERE title='Migration Preservation Test Post') || '|' || (SELECT count(*) FROM public.prescriptions WHERE file_key='$fixture_key' AND file_size_bytes=$fixture_size) || '|' || (SELECT string_agg(version, ',' ORDER BY version) FROM public.schema_migrations)")"
if [[ "$restored_state" != "1|1|1|$history" ]]; then
  echo "Synthetic database restore verification failed: $restored_state" >&2
  exit 1
fi
echo 'Verified synthetic PostgreSQL backup/restore, migration history, and the matching prescription file'

psql -X -v ON_ERROR_STOP=1 \
  -h "$test_root/socket" -p "$port" \
  -U medimate_test_admin -d medimate_integration_test \
  -c "DELETE FROM public.prescriptions WHERE file_key='$fixture_key'; DELETE FROM public.posts WHERE title='Migration Preservation Test Post'; DELETE FROM public.users WHERE firebase_uid='moderation-preserve-test'; DELETE FROM public.medicines WHERE name='Migration Preservation Test Medicine'; DELETE FROM public.patient_profiles WHERE display_name='Migration Preservation Test'; DELETE FROM public.users WHERE firebase_uid='migration-preserve-test'" \
  >/dev/null

export NODE_ENV=test
export MEDIMATE_ALLOW_DISPOSABLE_DB_TESTS=true
export DB_HOST=127.0.0.1
export DB_PORT="$port"
export DB_NAME=medimate_integration_test
export DB_USER=medimate_app
export DB_PASSWORD="$app_password"
export DB_SSL_MODE=disable
unset app_password

cd "$backend_dir"
echo 'Running medicine PostgreSQL integration tests first'
node --test tests/medicine-repository.integration.test.js
echo 'Running admin moderation PostgreSQL integration tests'
node --test tests/admin-moderation.integration.test.js
echo 'Running complete unfiltered backend test suite'
npm test

if [[ "${MEDIMATE_ACCEPTANCE_JOURNEY:-false}" == true ]]; then
  echo 'Running the Firebase Auth Emulator and disposable PostgreSQL acceptance journey'
  PRESCRIPTION_STORAGE_DIR="$test_root/acceptance-prescriptions" node scripts/check-local-user-journey.js
fi
