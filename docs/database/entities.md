# MediMate Database Entity Specification

## Database
- DBMS: PostgreSQL 18
- Project: MediMate
- Status: Draft v0.1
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

## Next Steps

- Define columns and data types.
- Define primary and foreign keys.
- Create ERD.
- Review database normalization.
- Write PostgreSQL migrations.
