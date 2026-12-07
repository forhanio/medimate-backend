# MediMate Database ERD

This ERD summarizes the relationships and private operational tables in
migrations `001`–`009`. The 7 December 2026 Supabase catalog check confirmed
the migration ledger and both private tables.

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
    prescription_file_deletions {
        text file_key PK
        timestamptz queued_at
        timestamptz next_attempt_at
    }
    health_assistant_rate_limits {
        bytea user_key PK
        timestamptz expires_at
        integer requests
    }
```

## Ownership and access

- Patient profiles are owned by an application user.
- Medicines and prescriptions are linked to a patient profile.
- Schedule and dose-log ownership is derived through medicine and patient
  profile relationships.
- Community and pharmacy-review authorship is linked to an application user.
- The API enforces authenticated ownership on private requests.
- The two standalone tables are in `medimate_private`. The deletion queue
  must outlive prescription metadata and has no foreign key to it. The
  quota table stores a hash of the Firebase UID and has no user foreign key.

## Review status

The checked-in [expanded relationship diagram](diagrams/medimate_erd.svg)
illustrates the public foreign-key relationships. See migrations 008 and 009
for the private tables and indexes.

The [scalable vector PDF ERD](diagrams/MediMate_Database_ERD.pdf) contains the
public and private relationships across migrations 001–009. Build it from
[`medimate_erd.dot`](diagrams/medimate_erd.dot) with Graphviz. The dashed
queue edge is an application relationship. The physical foreign-key edges
are solid.
