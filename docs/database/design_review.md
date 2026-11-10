# MediMate Database Design Review

Version: 0.1
Status: Approved for migration prototyping,
        not approved for production

## 1. Scope

Database: PostgreSQL 18
Core tables: 12
ERD source: diagrams/medimate_erd.mmd
Rendered diagram: diagrams/medimate_erd.svg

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

- ERD contains 12 entity definitions.
- ERD contains 13 relationship definitions.
- Mermaid CLI generated an SVG.
- SVG passed XML parsing validation.
- Visual inspection must be confirmed separately.

## 9. Next Development Milestone

Week 1 Day 5:
Implement and test PostgreSQL migrations,
constraints, indexes, and seed data.

Do not treat this draft as production approval.
