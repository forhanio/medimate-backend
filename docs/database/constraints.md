# MediMate Database Constraints and Security

Version: 0.1
Status: Design draft
DBMS: PostgreSQL 18

## 1. Ownership Model

- users represents application accounts.
- patient_profiles represents patients.
- One user may manage multiple patient profiles.
- A user may have at most one SELF profile.
- Family profiles belong to the managing account.
- Every medicine references one patient profile.
- Every prescription references one patient profile.

Allowed initial relationships:
SELF, MOTHER, FATHER, SPOUSE, CHILD, OTHER.

The database stores ownership relationships.
The backend must enforce authorization on every request.

## 2. Unique Constraints

### users
- Case-insensitive unique email.
- Case-insensitive unique username.
- Unique firebase_uid when present.
- At least one authentication method must be configured.
- Authentication implementation requires a separate review.

### patient_profiles
- Unique SELF profile per user.
- Proposed PostgreSQL partial unique index:

  CREATE UNIQUE INDEX one_self_profile_per_user
  ON patient_profiles (user_id)
  WHERE relationship = 'SELF';

### dose_logs
- UNIQUE (dose_schedule_id, scheduled_for).
- Each occurrence has one authoritative outcome record.

### pharmacy_reviews
- UNIQUE (pharmacy_id, user_id).

### post_reactions
- UNIQUE (post_id, user_id).

### notification_tokens
- Unique token identifier.
- Avoid exposing or logging token values.

## 3. Check Constraints

### medicines
- stock_quantity >= 0

### dose_schedules
- dose_amount > 0
- end_date IS NULL OR end_date >= start_date
- frequency_type IN ('DAILY', 'WEEKLY')
- WEEKLY schedules require a nonempty weekday list.
- Weekday values must be between 1 and 7.
- Timezone must be validated against IANA identifiers.

### dose_logs
- status IN ('PENDING', 'TAKEN', 'MISSED', 'SKIPPED')
- TAKEN requires taken_at IS NOT NULL.
- Non-TAKEN statuses require taken_at IS NULL.

### prescriptions
- file_size_bytes > 0

### pharmacy_reviews
- rating BETWEEN 1 AND 5

### post_reactions
- reaction_type IN ('LIKE', 'DISLIKE')

## 4. Foreign-Key Deletion Policies

Medical history is protected from accidental deletion.

- users -> patient_profiles: RESTRICT
- patient_profiles -> medicines: RESTRICT
- medicines -> dose_schedules: RESTRICT
- dose_schedules -> dose_logs: RESTRICT
- patient_profiles -> prescriptions: RESTRICT
- users -> posts: RESTRICT
- users -> pharmacy_reviews: RESTRICT
- users -> comments: RESTRICT
- users -> post_reactions: RESTRICT
- posts -> comments: RESTRICT initially
- posts -> post_reactions: RESTRICT initially
- pharmacies -> pharmacy_reviews: RESTRICT
- users -> notification_tokens: CASCADE

Account deletion and community moderation require
separate controlled workflows.

## 5. Indexing Strategy

Foreign-key columns should be indexed where useful.

Candidate indexes:
- patient_profiles(user_id)
- medicines(patient_profile_id)
- dose_schedules(medicine_id)
- dose_logs(dose_schedule_id, scheduled_for)
- prescriptions(patient_profile_id)
- pharmacy_reviews(pharmacy_id)
- posts(user_id, created_at)
- comments(post_id, created_at)
- post_reactions(post_id)
- notification_tokens(user_id)

Indexes supporting UNIQUE constraints should not
be duplicated unnecessarily.

## 6. Normalization Review

Target: Third Normal Form (3NF) for core entities.

- Users and patient profiles are separate.
- Medicines and schedules are separate.
- Scheduled occurrences and dose outcomes are separate.
- Posts and comments are separate.
- Pharmacy reviews reference users and pharmacies.
- Repeated patient-specific data should not be
  duplicated in dose log rows.

PostgreSQL arrays for weekly schedule days are an
intentional limited exception to a fully normalized
weekday relationship.

If scheduling becomes more complex, introduce a
dedicated schedule_days table.

## 7. Authorization Requirements

- All private health endpoints require authentication.
- Verify account ownership through patient_profiles.user_id.
- A user cannot access another user's medicine records.
- A user cannot access another user's prescriptions.
- Public community routes must exclude private medical data.
- Review access before issuing private file URLs.
- Validate user input at API boundaries.
- Use parameterized SQL queries.
- Use least-privilege database credentials.

## 8. Reminder Integrity

- Store actual occurrence instants as TIMESTAMPTZ.
- Store recurring wall-clock time separately.
- Store a valid IANA timezone on schedules.
- Handle daylight-saving transitions explicitly.
- Do not silently overwrite historical dose logs.
- Define a missed-dose grace-period policy.
- Prevent duplicate outcome records.

## 9. Deferred Decisions

- Account deletion and medical retention policy.
- Historical schedule versioning.
- Complex recurring frequency patterns.
- Dose rescheduling and timezone travel behavior.
- Pharmacy verification workflow.
- Community moderation and soft deletion.
- Device-token lifecycle and rotation.
- Privacy controls and audit logging.

## 10. Implementation Plan

Day 4: Complete schema documentation and ERD.
Day 5: Implement PostgreSQL migrations.
Day 6: Connect Express API to PostgreSQL.
Day 7: Test Flutter and backend communication.

All proposed constraints must be verified with
database migration tests before production usage.
