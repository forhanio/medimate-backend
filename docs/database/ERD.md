# MediMate Database ERD

This ERD summarizes foreign-key relationships in migrations `001`–`007`.
It describes the schema in source; it does not prove that these migrations
have been applied to any live database.

```mermaid
erDiagram
    users ||--o{ patient_profiles : manages
    patient_profiles ||--o{ medicines : owns
    patient_profiles ||--o{ prescriptions : owns
    medicines ||--o{ dose_schedules : schedules
    dose_schedules ||--o{ dose_logs : records
    users ||--o{ pharmacy_reviews : writes
    pharmacies ||--o{ pharmacy_reviews : receives
    users ||--o{ posts : authors
    users ||--o{ comments : authors
    posts ||--o{ comments : has
    users ||--o{ post_reactions : reacts
    posts ||--o{ post_reactions : receives
    users ||--o{ notification_tokens : registers
    users ||--o{ community_reports : files
    community_reports ||--o{ admin_audit_log : records
```

## Ownership and access

- Patient profiles are owned by an application user.
- Medicines and prescriptions are linked to a patient profile.
- Schedule and dose-log ownership is derived through medicine and patient
  profile relationships.
- Community and pharmacy-review authorship is linked to an application user.
- The API must enforce the authenticated user's ownership on every private
  request; foreign keys alone are not authorization.

## Review status

The diagram was generated from the checked-in migrations and is awaiting
maintainer/schema review. Confirm column details, deletion policies, indexes,
and production migration state against the target database before release.
