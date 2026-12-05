# MediMate Database Data Dictionary

Version: 1.0
DBMS: PostgreSQL 18
Status: Reference for schema migrations 001–007

## Design Conventions

- Primary keys: UUID
- Foreign keys: UUID
- Dates: DATE
- Local schedule times: TIME WITHOUT TIME ZONE
- Actual timestamps: TIMESTAMPTZ
- Names and labels: VARCHAR or TEXT
- Monetary/decimal quantities: NUMERIC
- Audit timestamps: created_at, updated_at
- Sensitive information: private by default

## 1. users

Purpose: Authentication and account identity.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| username | VARCHAR(50) | NOT NULL, case-insensitive unique index |
| email | VARCHAR(255) | NOT NULL, case-insensitive unique index |
| password_hash | TEXT | NULLABLE |
| firebase_uid | VARCHAR(128) | UNIQUE, NULLABLE |
| is_verified | BOOLEAN | DEFAULT FALSE |
| account_status | VARCHAR(16) | NOT NULL, DEFAULT 'ACTIVE'; ACTIVE or SUSPENDED |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Notes:
- Passwords must never be stored in plaintext.
- NULL password_hash supports Firebase-authenticated users.
- Firebase identities must be verified by the backend.
- Username/email case-insensitive uniqueness is required.
- The current Flutter sign-in flow uses Firebase Authentication.

## 2. patient_profiles

Purpose: Represent the account owner or a family patient.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| user_id | UUID | FK -> users.id, NOT NULL |
| display_name | VARCHAR(100) | NOT NULL |
| relationship | VARCHAR(30) | NOT NULL |
| date_of_birth | DATE | NULLABLE |
| timezone | VARCHAR(64) | NOT NULL |
| allergies | TEXT | NULLABLE |
| medical_conditions | TEXT | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Rules:
- Each account can manage multiple patient profiles.
- One profile represents the account owner (SELF).
- Other profiles represent managed family members.
- An account must not have multiple SELF profiles.
- All medical data is private to authorized users.

## 3. medicines

Purpose: Store medicines assigned to patient profiles.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| patient_profile_id | UUID | FK -> patient_profiles.id |
| name | VARCHAR(200) | NOT NULL |
| strength | VARCHAR(100) | NULLABLE |
| dosage_form | VARCHAR(50) | NULLABLE |
| stock_quantity | NUMERIC(12,3) | DEFAULT 0 |
| refill_threshold | NUMERIC(12,3) | NULLABLE, nonnegative; NULL disables refill alert |
| stock_unit | VARCHAR(30) | NOT NULL |
| instructions | TEXT | NULLABLE |
| is_active | BOOLEAN | DEFAULT TRUE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Rules:
- Every medicine belongs to exactly one profile.
- Stock quantity must be nonnegative.
- Low stock is reported when stock_quantity <= refill_threshold.
- A medicine may have multiple schedules.
- Medicine details are user-entered and require verification.

## 4. dose_schedules

Purpose: Store recurring medicine intake schedules.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| medicine_id | UUID | FK -> medicines.id |
| dose_amount | NUMERIC(12,3) | NOT NULL |
| dose_unit | VARCHAR(30) | NOT NULL |
| scheduled_time | TIME | NOT NULL |
| timezone | VARCHAR(64) | NOT NULL |
| frequency_type | VARCHAR(30) | NOT NULL |
| days_of_week | SMALLINT[] | NULLABLE |
| start_date | DATE | NOT NULL |
| end_date | DATE | NULLABLE |
| is_active | BOOLEAN | DEFAULT TRUE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Rules:
- dose_amount must be greater than zero.
- end_date cannot be earlier than start_date.
- Weekday values use ISO numbering: 1=Monday to 7=Sunday.
- Initial frequency types: DAILY, WEEKLY.
- WEEKLY schedules must specify valid weekdays.
- Complex interval schedules are deferred until designed.
- Timezone must use a valid IANA timezone identifier.
- Each scheduled_time represents one recurring intake time.

## 5. dose_logs

Purpose: Track individual scheduled dose occurrences.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| dose_schedule_id | UUID | FK -> dose_schedules.id |
| scheduled_for | TIMESTAMPTZ | NOT NULL |
| status | VARCHAR(20) | NOT NULL |
| taken_at | TIMESTAMPTZ | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Rules:
- UNIQUE (dose_schedule_id, scheduled_for).
- Initial statuses: PENDING, TAKEN, MISSED, SKIPPED.
- TAKEN records must include taken_at.
- Other statuses normally leave taken_at NULL.
- Missed detection uses a configurable grace period.
- Scheduling and adherence must use the same occurrence.
- Scheduling changes must not destroy historical dose logs.

## 6. prescriptions

Purpose: Store prescription document references.

| Column | Type | Constraint |
|---|---|---|
| id | UUID | PK |
| patient_profile_id | UUID | FK -> patient_profiles.id |
| file_key | TEXT | NOT NULL |
| original_filename | VARCHAR(255) | NULLABLE |
| mime_type | VARCHAR(100) | NOT NULL |
| file_size_bytes | BIGINT | NOT NULL |
| prescription_date | DATE | NULLABLE |
| created_at | TIMESTAMPTZ | NOT NULL |

Rules:
- File size must be greater than zero.
- Store private object references, not public file URLs.
- Upload type, size and access must be validated.
- Prescriptions are accessible only to authorized accounts.

## Supporting Tables (migration 004)

- pharmacies
- pharmacy_reviews
- posts
- comments
- post_reactions
- notification_tokens

## Relationships

- users 1:N patient_profiles
- patient_profiles 1:N medicines
- medicines 1:N dose_schedules
- dose_schedules 1:N dose_logs
- patient_profiles 1:N prescriptions

## Important Security Requirements

- Enforce ownership checks on backend queries.
- Restrict medical records to authorized accounts.
- Never expose password hashes or private storage keys.
- Do not publish health information in community feeds.
- Preserve relevant historical dose records.

## Implementation and verification status

- Supporting pharmacy, review, community, and notification tables are defined
  in migration 004.
- See [`ERD.md`](ERD.md) for the foreign-key relationship overview.
- This document is a source-level schema reference. It is not evidence that a
  database has been migrated, reviewed against production data, or restored
  from backup.
- Confirm each listed column and constraint against the migration SQL before
  relying on it in deployment or external documentation.

## Supporting Table Details

### pharmacies
- id: UUID, PK
- name: VARCHAR(200), NOT NULL
- address: TEXT, NOT NULL
- city: VARCHAR(100), nullable
- phone: VARCHAR(30), nullable
- latitude: NUMERIC(10,7), nullable
- longitude: NUMERIC(10,7), nullable
- is_active: BOOLEAN, default TRUE
- created_at: TIMESTAMPTZ, NOT NULL
- updated_at: TIMESTAMPTZ, NOT NULL

### pharmacy_reviews
- id: UUID, PK
- pharmacy_id: UUID, FK -> pharmacies.id
- user_id: UUID, FK -> users.id
- rating: SMALLINT, 1 through 5
- review_text: TEXT, nullable
- created_at: TIMESTAMPTZ, NOT NULL
- updated_at: TIMESTAMPTZ, NOT NULL
- UNIQUE (pharmacy_id, user_id)

### posts
- id: UUID, PK
- user_id: UUID, FK -> users.id
- title: VARCHAR(200), NOT NULL
- content: TEXT, NOT NULL
- created_at: TIMESTAMPTZ, NOT NULL
- updated_at: TIMESTAMPTZ, NOT NULL

### comments
- id: UUID, PK
- post_id: UUID, FK -> posts.id
- user_id: UUID, FK -> users.id
- content: TEXT, NOT NULL
- created_at: TIMESTAMPTZ, NOT NULL
- updated_at: TIMESTAMPTZ, NOT NULL

### post_reactions
- id: UUID, PK
- post_id: UUID, FK -> posts.id
- user_id: UUID, FK -> users.id
- reaction_type: VARCHAR(10), LIKE or DISLIKE
- created_at: TIMESTAMPTZ, NOT NULL
- UNIQUE (post_id, user_id)

### notification_tokens
- id: UUID, PK
- user_id: UUID, FK -> users.id
- token: TEXT, NOT NULL, UNIQUE
- platform: VARCHAR(20), NOT NULL
- created_at: TIMESTAMPTZ, NOT NULL
- updated_at: TIMESTAMPTZ, NOT NULL

## Community moderation (migration 006)

### community_reports
- id: UUID, PK
- reporter_user_id: UUID, FK -> users.id, RESTRICT
- content_type: VARCHAR(16), POST or COMMENT
- content_id: UUID, target checked by the API (polymorphic reference)
- reason: VARCHAR(500), NOT NULL and nonblank
- status: VARCHAR(16), OPEN, ACTIONED, or DISMISSED
- resolution_note: VARCHAR(500), nullable
- resolved_by_firebase_uid: VARCHAR(128), nullable until resolved
- created_at / updated_at / resolved_at: TIMESTAMPTZ
- At most one open report per user and content item.

### admin_audit_log
- id: UUID, PK
- admin_firebase_uid: VARCHAR(128), nonblank verified allowlisted Firebase UID
- action: HIDE_POST, RESTORE_POST, HIDE_COMMENT, RESTORE_COMMENT,
  DISMISS_REPORT, SUSPEND_USER, or RESTORE_USER
- target_type: POST, COMMENT, REPORT, or USER
- target_id: UUID
- report_id: UUID, nullable FK -> community_reports.id, RESTRICT
- reason: VARCHAR(500), nullable moderator note
- created_at: TIMESTAMPTZ, NOT NULL
- Audit rows are append-only; migration 006 blocks UPDATE, DELETE, and TRUNCATE.

The `posts` and `comments` tables gain `moderation_status`, defaulting to
`VISIBLE`; hidden content is retained rather than deleted and excluded from
community reads and writes.

## Account moderation (migration 007)

- `users.account_status`: `ACTIVE` or `SUSPENDED`; existing users receive the
  `ACTIVE` default.
- Account status changes are written to `admin_audit_log` using `SUSPEND_USER`
  or `RESTORE_USER`.
- A deferred constraint trigger rejects status transitions without the
  matching audit action in the same transaction.
- Authentication checks this status for each verified Firebase identity;
  deploy migration 007 before deploying backend code that performs this
  lookup.

Security notes:
- Notification tokens are sensitive credentials.
- Avoid logging or exposing device tokens.
- Community content requires input validation and moderation.
- Health information is private by default.
- Public pharmacy listing details need verification.
