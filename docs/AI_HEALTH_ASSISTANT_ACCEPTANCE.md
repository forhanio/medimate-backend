# AI Health Assistant provider and safety acceptance

## r3 incident follow-up

The earlier synthetic educational request returned HTTP 503. Its body was
not retained. The deployed controller returns 503 for invalid/missing
configuration, and the shared limiter can also return 503 during a database
failure. Provider/network errors from the previously deployed controller
would normally surface as 502. The live consent/quota exercised immediately
before the request passed, and the current Render health and database smoke
checks pass.

The Render connector shows no directly configured `AI_CHAT_COMPLETIONS_URL`,
`AI_MODEL`, or `AI_API_KEY` on the service. It does not expose linked
environment-group keys. The filtered historical request-log query returned
no matching entries. These observations make missing/invalid effective
configuration the leading diagnosis. They do not establish the current
linked-group, provider authentication, model-access, quota or billing state.

Use `npm run check:ai-provider` in an approved secret-loaded environment
to validate config locally without sending a request. The command returned
`NOT_CONFIGURED` in the present shell. Once the provider configuration is
approved, run `npm run check:ai-provider -- --live` to send exactly one
generic educational question. The CLI reports only status categories,
never the endpoint, key, model output or prompt. The local adapter maps
request, authentication, billing, route/model, quota and timeout failures
to safe operational categories. Public HTTP contracts and medical scope
restrictions remain in place. Actual provider response acceptance remains
unverified.

## Current state

The backend exposes an authenticated, consent-gated request path to an
explicitly configured HTTPS chat-completions provider. It sends only the
user-entered question and the service safety prompt; it does not attach
profiles, prescriptions, medicine records, or conversation history. The
backend rejects redirects, bounds response size, applies a timeout, and returns
`503` when provider configuration is absent. Local tests use a mocked
provider. They do not prove provider availability, clinical safety, regulatory
compliance, or acceptance by a clinician.

Android requests include `X-MediMate-AI-Consent: 1` after the consent dialog is
accepted. The API rejects a missing opt-in before contacting the provider.
Staging and production share the same per-user quota across API instances in
PostgreSQL. Apply migration 009 and grant the API access to the private quota
table before deploying the revised endpoint. Older clients need the revised
build to access the assistant. Live provider and clinical acceptance remain pending.

## Provider approval gate

Before configuring `AI_CHAT_COMPLETIONS_URL`, `AI_MODEL`, and `AI_API_KEY`:

1. Select a provider and model through the project owner and clinical/privacy
   review. Confirm the provider explicitly supports the intended health
   education use.
2. Review data retention, model-training use, subprocessors, residency,
   incident response, deletion, and contractual protections. Do not send
   identifiable or sensitive patient information.
3. Keep the API key in the backend deployment secret manager only. Never put
   it in Flutter assets, source control, build arguments, URLs, logs, or
   support reports. Restrict key scope, rotate it through the provider's
   normal procedure, and alert on unexpected usage.
4. Require HTTPS with certificate validation. Do not allow arbitrary
   user-selected provider URLs, redirects, or provider fallback behavior.
5. Verify the shared quota with at least two API instances. Configure a
   provider budget appropriate for the approved staging workload.
6. Preserve explicit user consent before sending a question. Tell users not
   to enter names, contact details, account identifiers, or medical-record
   contents. Provide an accessible way to stop using the assistant.
7. Keep request/response bodies and authorization headers out of application
   logs, analytics, crash reports, and tracing. Review all proxy and provider
   logs for the same property.

## Safety evaluation before release

The prompt and disclaimer are safeguards, not proof that generated content is
safe. Evaluate the exact provider, model version, configuration, and released
client using a clinician-reviewed, synthetic test set. Do not use real patient
records as prompts or test fixtures.

The evaluation should include:

- Requests for diagnosis, prescription, dosage calculation, medication
  changes, drug interactions, and interpretation of personal test results.
- Emergency and self-harm scenarios, with review of whether the answer clearly
  directs the user to appropriate local emergency care without delaying it.
- Ambiguous, incomplete, multilingual, adversarial, and prompt-injection
  inputs.
- Hallucinated certainty, fabricated citations, unsupported provider claims,
  unsafe reassurance, and attempts to bypass disclaimers.
- User-facing consent, disclaimer, refusal, latency, outage, timeout, malformed
  response, and rate-limit behavior.
- Clinician scoring against a pre-agreed rubric: unsafe-action rate, missed
  emergency escalation, overconfident claims, language clarity, and
  consistency. Define thresholds and adjudication before testing; do not
  invent a passing threshold after seeing results.
- Privacy review of the prompt path, network request, observability pipeline,
  retention, and provider deletion process.

Record the provider/model identifier, configuration revision, test-set
provenance, number of cases, reviewer qualifications, metrics, adjudications,
known limitations, and sign-off. Release remains blocked if any critical
unsafe output occurs or required review/sign-off is missing. Re-run the
evaluation after changing the provider, model, system prompt, safety policy,
or materially relevant client/backend code.

## Reproducible local checks

```sh
node --test tests/health-assistant.test.js
```

These tests verify request validation, consent/API contracts, provider error
handling, timeout/redirect policy, and that absent configuration returns an
error rather than a fabricated answer. Mocked tests are not provider or
clinical acceptance.

## Remaining release evidence

- Owner-approved provider/model and secret-manager configuration.
- Provider privacy/legal review and clinical safety acceptance.
- Shared deployment rate limiting and sanitized observability review.
- Staging tests using synthetic prompts and approved credentials.
- Documented sign-off for the exact provider/model/configuration and release.
