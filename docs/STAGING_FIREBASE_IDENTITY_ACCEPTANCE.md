# Staging Firebase identity and cross-project token acceptance

Public staging checks have run against the Render origin. Authenticated
checks require designated synthetic accounts and runtime Firebase confirmation.

## Safety rules

- Obtain approval for the exact staging environment and test window.
- Use only designated synthetic development and staging Firebase accounts;
  never reset, delete, or change existing Firebase users.
- Do not print, paste into a shell command, or log Firebase ID tokens,
  authorization headers, private keys, or response bodies.
- Do not disable TLS verification or follow redirects. Stop if the certificate
  or endpoint identity is unexpected.
- Send no patient data. Do not run mutation requests as part of this test.

## Verify the backend's runtime Firebase project

1. In the protected staging deployment console or secret/configuration
   inventory, have the authorized operator verify the backend's effective
   `FIREBASE_PROJECT_ID`. Do not infer this value from a developer `.env`, a
   source file, or the mobile client configuration.
2. Verify that the configured workload identity / Application Default
   Credentials are scoped to that same staging Firebase project. Never export
   or print credential material.
3. Compare the sanitized project ID with the `project_id` in the approved
   staging Android Firebase client configuration and staging Dart options.
   Record only the non-secret project IDs and the evidence source.
4. Confirm the application has not reused an initialized Firebase Admin app
   configured for another project. The local test
   `node --test tests/firebase-admin.test.js` checks the process-level
   project-mismatch guard; it does not inspect a live staging runtime.
5. If any value is unavailable or mismatched, stop. Do not change runtime
   configuration or Firebase users as part of this check.

## Cross-project token rejection test

Run only after runtime identity is verified and the staging owner approves the
test. Use an HTTP test harness that obtains test credentials through an
approved secret/identity channel and prints only the response status and a
test-case identifier. The harness must discard response bodies and redact
request headers from logs.

1. Connect to the exact approved staging HTTPS origin with ordinary
   certificate and hostname validation enabled. Disable redirect following
   for the test request.
2. With the designated development-project synthetic account, obtain a
   short-lived Firebase ID token through the normal Firebase client SDK in
   memory. Do not persist or print it.
3. Make one read-only request to `GET /api/auth/me` with that token. The
   expected result is **HTTP 401**. The test harness must not print the body;
   this route is chosen because it does not mutate account state.
4. With the designated staging-project synthetic account, make the same
   request. The expected result is **HTTP 200**. The harness must still discard
   the profile response body.
5. Verify the staging application logs contain neither token nor
   authorization header. Record only the timestamp, test case, HTTP status,
   app build/config revision, and sanitized staging project ID.
6. If the development token is not rejected with 401, stop immediately. Do
   not retry against data-bearing or mutation routes; preserve sanitized
   evidence and have the staging owner investigate.

The local Firebase Admin/auth middleware tests are not a substitute for this
live project-to-project check. Do not mark the check complete until both the
runtime identity and HTTP outcomes are observed against the approved staging
deployment.

## Read-only smoke command

```sh
MEDIMATE_STAGING_URL=https://your-staging-origin npm run check:staging
```

Inject the optional values from the protected test environment before running.
The command prints case names and HTTP status codes. Unavailable account or
fixture checks appear as `SKIP`.

| Variable | Staging input |
|---|---|
| `MEDIMATE_STAGING_EXPECTED_REVISION` | Expected backend Git SHA or its prefix |
| `MEDIMATE_QA_DEV_TOKEN` | Short-lived token from the synthetic development account |
| `MEDIMATE_QA_OWNER_TOKEN` | Short-lived token from a synchronized ordinary staging account |
| `MEDIMATE_QA_OTHER_TOKEN` | Short-lived token from a second ordinary staging account |
| `MEDIMATE_QA_ADMIN_TOKEN` | Short-lived token from an allowlisted staging admin |
| `MEDIMATE_QA_PHARMACY_ID` | Existing designated staging pharmacy fixture |
| `MEDIMATE_QA_PRESCRIPTION_ID`, `MEDIMATE_QA_PRESCRIPTION_SHA256` | Synthetic prescription created as the owner and the SHA-256 of its file |

To verify file persistence, upload the synthetic fixture on staging, redeploy
the API, and run the command with both ordinary test accounts and the fixture
details. The owner must receive the original bytes. The second account must
receive HTTP 404. Use the app for write acceptance, including review
submission, community reactions and moderation, and prescription deletion.
