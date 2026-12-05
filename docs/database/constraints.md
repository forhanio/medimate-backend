# MediMate Database Constraints and Security

Version: 1.0
Status: Migration-aligned reference; production schema review pending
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
- Implemented in migration 001:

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
- refill_threshold IS NULL OR refill_threshold >= 0
- A refill alert is active when refill_threshold is non-null and
  stock_quantity <= refill_threshold.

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

### community moderation
- posts.moderation_status and comments.moderation_status are VISIBLE or HIDDEN.
- community_reports.content_type is POST or COMMENT.
- community_reports.status is OPEN, ACTIONED, or DISMISSED.
- An open report requires resolution fields to remain NULL.
- A resolved report requires a moderator UID and resolution timestamp.
- Only one OPEN report per reporter/content pair.
- Administrator audit action and target values are constrained by migration 006.
- `users.account_status` is `ACTIVE` or `SUSPENDED`; migration 007 defaults
  existing users to `ACTIVE`.
- Migration 007 extends the append-only audit action/target constraints for
  account suspension and restoration.
- Audit rows cannot be updated, deleted, or truncated by the application role.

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

Account deletion requires a separate controlled workflow. Community moderation
uses soft hiding, authenticated reports, and administrator audit events.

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
- User-account moderation and content retention duration.
- Device-token lifecycle and rotation.
- Privacy controls and audit-log retention/export policy.

## 10. Implementation and release verification

- Migrations 001–007 define the schema for the entities above.
- Repository and API tests cover selected persistence and ownership behavior.
- The ERD is documented in [`ERD.md`](ERD.md).
- No live target database, production role configuration, or restore drill was
  verified while updating this document.
- Review the exact migration state, TLS settings, least-privilege roles,
  backup/restore process, and retention policy before production use.
