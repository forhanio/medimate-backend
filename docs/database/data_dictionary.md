# MediMate Database Data Dictionary

Version: 0.1
DBMS: PostgreSQL 18
Status: Logical design draft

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
| username | VARCHAR(50) | NOT NULL, UNIQUE |
| email | VARCHAR(255) | NOT NULL, UNIQUE |
| password_hash | TEXT | NULLABLE |
| firebase_uid | VARCHAR(128) | UNIQUE, NULLABLE |
| is_verified | BOOLEAN | DEFAULT FALSE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Notes:
- Passwords must never be stored in plaintext.
- NULL password_hash supports future Firebase-only users.
- Firebase identities must be verified by the backend.
- Username/email case-insensitive uniqueness is required.
- Authentication strategy will be finalized in Week 2.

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
| stock_unit | VARCHAR(30) | NOT NULL |
| instructions | TEXT | NULLABLE |
| is_active | BOOLEAN | DEFAULT TRUE |
| created_at | TIMESTAMPTZ | NOT NULL |
| updated_at | TIMESTAMPTZ | NOT NULL |

Rules:
- Every medicine belongs to exactly one profile.
- Stock quantity must be nonnegative.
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

## Pending Supporting Tables

- pharmacies
- pharmacy_reviews
- posts
- comments
- post_reactions
- notification_tokens
- medicine_stock_events (optional)
- audit_logs (optional)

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

## Next Steps

1. Design supporting tables.
2. Define indexes and foreign-key delete policies.
3. Validate normalization and constraints.
4. Create ERD diagram.
5. Implement SQL migrations on Day 5.

## Supporting Tables — Draft v0.2

### pharmacies
- id: UUID, PK
- name: VARCHAR(200), NOT NULL
- address: TEXT, NOT NULL
- phone: VARCHAR(30), nullable
- latitude: NUMERIC(10,7), nullable
- longitude: NUMERIC(10,7), nullable
- is_verified: BOOLEAN, default FALSE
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
- is_published: BOOLEAN, default FALSE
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

Security notes:
- Notification tokens are sensitive credentials.
- Avoid logging or exposing device tokens.
- Community content requires input validation and moderation.
- Health information is private by default.
- Public pharmacy listing details need verification.
