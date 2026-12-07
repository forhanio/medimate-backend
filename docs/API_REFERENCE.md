# MediMate HTTP API

The Android app sends HTTPS requests to the configured MediMate origin.
Current live origin: `https://medimate-api-j0kl.onrender.com`. Paths below
are relative to `/api`. Unless marked public, use a verified, active Firebase
session and an `Authorization: Bearer <Firebase ID token>` header. The app
registers and verifies email through Firebase, then calls `POST /auth/sync`.

JSON successes use `success: true` and include resource data where applicable.
Failures have `success: false` and a safe message. Authentication failures
return 401. A verified session without the required role or with a suspended
account receives 403. Private resources commonly return 404 when absent or
outside the caller's ownership. Invalid resource inputs use the validation
status defined by the relevant handler. Exact field contracts are in
`src/validators/` and the corresponding HTTP tests.

| Area | Endpoints and contract |
|---|---|
| Health (public) | `GET /health` exposes readiness and deployed revision. `GET /health/database` verifies database readiness without returning metadata or patient data. |
| Firebase mapping and profile | `POST /auth/sync`, `GET /auth/me`, `PATCH /auth/username`, public `GET /auth/username-availability?username=...`. |
| Patients and family | `GET /patients`, `POST /patients`, `GET /patients/:id`, `PATCH /patients/:id`, `DELETE /patients/:id` for an eligible owned family record. Linked records can prevent removal. |
| Medicines | `GET /medicines?patient_id=...`, `POST /medicines`, `GET /medicines/:id`, `PATCH /medicines/:id`, `PATCH /medicines/:id/deactivate` for lifecycle removal while keeping historical records. |
| Schedule and dose outcomes | `GET /dose-schedules?medicine_id=...`, `POST /dose-schedules`, `GET/PATCH /dose-schedules/:id`, `POST /dose-schedules/:id/deactivate`, `GET/POST /dose-schedules/:id/dose-logs`. Schedules carry recurrence and a timezone. A dose outcome is associated with its occurrence. |
| Prescriptions | `GET /prescriptions?patient_id=...`, `GET /prescriptions/:id`, `GET /prescriptions/:id/file` for a private binary response with `Cache-Control: no-store`, and `DELETE /prescriptions/:id` to remove metadata and queue the file. Flag-enabled `POST /prescriptions` takes multipart `file`, `patient_id` and optional `prescription_date`. One validated PDF, JPEG or PNG, up to 10 MiB. File keys stay server-side. |
| Pharmacies | Public `GET /pharmacies`, `GET /pharmacies/:id`, `GET /pharmacies/:id/reviews` and `GET /pharmacy-discovery/nearby`. The updated nearby contract emits optional `open24Hours: true` for OSM's explicit `opening_hours=24/7` tag. Authenticated `POST /pharmacies/:id/reviews` records the caller's review and rejects a duplicate. The new authenticated `GET /pharmacies/:id/rating-events` sends SSE `ready` then `rating-changed` hints. Redisplay the authoritative aggregate via GET after a hint or reconnect. Review content and reviewer identity are omitted from event frames. |
| Community | `GET/POST /community/posts`, `GET /community/posts/:id`, `GET/POST /community/posts/:id/comments`, `POST /community/posts/:id/reaction`, `POST /community/reports`, and authenticated SSE at `GET /community/posts/:id/events`. Lists use bounded pagination. |
| Reports | `GET /reports/outcomes` aggregates the caller's date-bounded dose outcomes. The new local `GET /reports/crystal-adherence?patient_id=...&month=YYYY-MM` uses the same owner-scoped data and downloads typed XML without names or identifiers. |
| AI Health Assistant | `POST /ai/health-assistant` with JSON `message` and `X-MediMate-AI-Consent: 1`. Missing consent returns 403. Invalid input returns 422. Quota returns 429 with `Retry-After`. Provider/configuration failures return safe 502/503 responses. |
| Admin | `GET /admin/overview`, `GET /admin/reports`, `GET /admin/users`, `GET /admin/audit`, `PUT /admin/users/:id/status`, `POST /admin/reports/:id/resolve`, `PUT /admin/content/:type/:id/visibility`. All routes require the server-side Firebase UID allowlist. |
| GraphQL (new local source) | Authenticated `POST /graphql` with JSON `query` and optional `operationName`. Read-only `viewer` and `patients`. The latter always resolves from the verified caller's identity. Example query `{ viewer { emailVerified } patients { id displayName relationship } }`. Returns a GraphQL `data` or `errors` envelope. Availability starts with an approved deployment of this source. |
| FCM device registration (new local source) | Authenticated `POST /notifications/device` and `POST /notifications/device/remove` accept a JSON `token` from an opted-in Android installation. Successful requests return 204. A token owned by a different account cannot be reassigned through the API. The API never returns a registration token. |

## Repeatable checks

- `npm run test:isolated` runs the API/data tests against disposable local
  PostgreSQL, with controlled Firebase and service substitutes where needed.
- `npm run check:staging` runs the saved read-only HTTP assertions against
  `MEDIMATE_STAGING_URL`, with optional `MEDIMATE_STAGING_EXPECTED_REVISION`
  and approved tokens/fixtures. It identifies checks that were skipped.
- `npm run check:synthetic -- --synthetic-writes` exercises approved synthetic
  owner/second-account prescriptions with byte and ownership assertions.
  Use the protected environment and live-write approval procedure in
  [Final submission status](FINAL_SUBMISSION_STATUS.md).
