# Synthetic production cleanup review

No deletion ran during r3. The existing mode-0600 private SQL and the two
test identities in the earlier operator receipt were reviewed together.
The four candidate operations each match one test row by an exact key.
The SQL, full identifiers and verification details are held outside the
archives in the project owner's private workspace.

## Read-only evidence

The live catalog check on 7 December 2026 matched two application users on
all three of exact application UUID, generated Firebase UID and reserved
`@example.com` test email. Both Firebase identities were removed in r2.
Two rate-limit rows matched the SHA-256 values of those same synthetic UIDs.

| Checked related records | Count |
|---|---:|
| Self and family patient profiles | 0 |
| Medicines, schedules and dose logs | 0 |
| Prescription records | 0 |
| Notification tokens | 0 |
| Pharmacy reviews | 0 |
| Community posts, comments, reactions and reports | 0 |
| Audit rows owned by or targeting either fixture | 0 |

PostgreSQL uses `ON DELETE RESTRICT` for the user references from patient
profiles, community content, reviews and reports. The notification-token
user foreign key uses `ON DELETE CASCADE`; the present test-owned count is
zero. Patient-to-medicine/prescription and downstream dose references are
restricted. Admin audit report references are restricted. The audit's UID
and target fields were checked separately because they are not user foreign
keys. The quota table has a hashed key and no user foreign key. The earlier
test file and family profile were removed through the normal owner flow.

## Exact approval gate

1. Review the two target triples and two matching SHA-256 hashes in the
   private receipt. Request separate approval for those exact rows only.
2. In one approved transaction, lock and reselect the two matching user rows.
   Repeat every zero-dependent count above while the user rows are locked.
   Abort and roll back if a target differs, if a dependent exists or if
   test ownership cannot be confirmed. Quota may legitimately expire before
   cleanup. Confirm only the exact matching hashed rows are selected.
3. Delete those hashed quota entries, then the two users by their exact
   UUID–UID–email triples. Verify target row counts before commit. Any
   residual or unexpected dependent requires a rollback and review.
4. After commit, rerun the exact read-only target checks for zero remaining
   rows. This action includes no other table changes, migration or Storage
   operation. The r2 connector declined the earlier exact SQL.
