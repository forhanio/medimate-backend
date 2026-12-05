# MediMate Database Design Review

Version: 1.0
Status: Schema design reference; production approval pending

## 1. Scope

Database: PostgreSQL 18
Schema tables: migrations 001–007
ERD source: ERD.md (relationships derived from migrations 001–007)
Rendered diagram: Not verified in this workspace

## 2. Final Naming

- Use patient_profiles as the database table name.
- Do not create a separate family_members table in v1.
- A SELF profile represents the account owner.
- Other patient profiles represent managed family members.

## 3. Relationships

- users -> patient_profiles
- patient_profiles -> medicines
- patient_profiles -> prescriptions
- medicines -> dose_schedules
- dose_schedules -> dose_logs
- users -> pharmacy_reviews
- pharmacies -> pharmacy_reviews
- users -> posts
- users -> comments
- users -> post_reactions
- posts -> comments
- posts -> post_reactions
- users -> notification_tokens
- users -> community_reports
- community_reports -> admin_audit_log

## 4. Integrity Requirements

- UUID primary keys.
- Foreign keys on dependent records.
- Case-insensitive unique email and username.
- At most one SELF profile per account.
- Nonnegative medicine stock.
- Positive dose amounts.
- Unique dose schedule occurrence per log.
- Valid dose status and timestamp combinations.
- Pharmacy ratings between 1 and 5.
- One reaction per user per post.
- Community reports retain moderator decisions without deleting content.
- Admin audit rows are append-only for the application role.

## 5. Security Requirements

- Private medical data requires authentication.
- Backend queries must enforce account ownership.
- Prescription files use private storage references.
- Password hashes and notification tokens are secret.
- Use parameterized SQL queries.
- Use least-privilege database credentials.

## 6. Decisions Required Before Final Migrations

- Final local password vs Firebase authentication policy.
- Database enforcement of IANA timezones.
- Schedule versioning and historical dose changes.
- Handling daylight-saving ambiguous local times.
- Account deletion and medical-data retention rules.
- User creation and SELF profile transaction behavior.
- Appropriate FK indexes and deletion restrictions.
- Whether device token uniqueness needs hashing.

## 7. Normalization

- Core entities target Third Normal Form.
- Patient profiles are separated from users.
- Schedules are separated from medicines.
- Dose logs are separated from schedules.
- Community posts and comments are separate.
- Weekly days currently use a PostgreSQL array.
- Complex scheduling may require separate tables.

## 8. Current Verification

- Migrations 001–007 exist in `database/migrations/`.
- `ERD.md` summarizes their foreign-key relationships and still requires
  maintainer/schema review.
- Automated backend tests passed in the workspace; no live schema inspection,
  production migration, backup/restore drill, or deployment was verified.

## 9. Remaining Review

- Resolve the decisions in section 6.
- Review the migration SQL against the actual target database.
- Review database TLS, least-privilege roles, backups, retention, and restore
  procedures before production.

Do not treat this schema reference or passing automated tests as production
approval.
