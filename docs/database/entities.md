# MediMate Database Entity Specification

## Database
- DBMS: PostgreSQL 18
- Project: MediMate
- Status: Schema reference for migrations 001–007
- Architecture: Relational Database

## Core Entities

### 1. users
Stores user account and identity information.

### 2. patient_profiles
Stores both the account owner's SELF profile and managed
family member profiles. Each medicine belongs to one profile.

### 3. medicines
Stores medication information and ownership.

### 4. dose_schedules
Stores prescribed or user-entered reminder schedules.

### 5. dose_logs
Records scheduled dose outcomes.

### 6. prescriptions
Stores prescription metadata and private file references.

### 7. pharmacies
Stores pharmacy information.

### 8. pharmacy_reviews
Stores pharmacy ratings and reviews.

### 9. posts
Stores community posts.

### 10. comments
Stores community comments.

### 11. post_reactions
Stores post likes and dislikes.

### 12. notification_tokens
Stores device push notification tokens.

### 13. community_reports
Stores authenticated reports against community posts or comments.

### 14. admin_audit_log
Stores append-only administrator moderation actions.

## Key Business Rules

1. A user may manage multiple family members.
2. Every medicine belongs to one patient profile.
3. Each medicine may have multiple dose schedules.
4. Dose logs refer to specific scheduled occurrences.
5. A scheduled occurrence must not have duplicate
   active outcome records.
6. Prescription files must have access controls.
7. Community reactions must avoid duplicate votes.
8. Sensitive health data must not be publicly exposed.
9. Reminder calculations must consider timezones.
10. Medical records must enforce account authorization.
11. Community reports do not delete the reported content.
12. Administrator moderation changes are recorded in an append-only audit log.

## Implementation and verification status

- User, profile, medicine, prescription, schedule, dose-log, pharmacy, review,
  community, and notification tables are defined in migrations 001–004.
- Refill thresholds are added in migration 005. Community reports, soft-hide
  state, and append-only admin audit events are added in migration 006.
- Account suspension state and the expanded administrator audit actions are
  added in migration 007; existing accounts default to ACTIVE.
- See [`ERD.md`](ERD.md) for a migration-derived relationship diagram.
- Migration files and passing automated tests do not establish that a target
  database has been migrated or that a live restore has been tested.
- Review the migration SQL and actual target schema before production use.
