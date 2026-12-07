# MediMate r5 Git and deployment readiness

A read-only GitHub check showed that both remote dev branches match their working baselines. Flutter is `c28bc5f1d88e258d513f844a9760ba238eeec162`; backend is `2e695d6452d17b53318f84576e0d76114d4c3a26`. Both main branches exist separately. The public Render service still reports the exact backend dev baseline. The release includes Git patches and isolated candidate commit evidence. Keep publication and rollout approval-gated.

The previously reviewed backend candidate is `5fb88ef4377d5b28bcc1fba6f5d4630fe2e64d39`. r5 adds documentation and offline model validation tooling. The server runtime source, lockfiles and production migration files are unchanged from that candidate. The new r5 Android XML export uses the existing authenticated outcomes route, so the client export does not depend on deploying the Crystal API endpoint.

## Awaiting rollout

GraphQL, Firebase RTDB relays, the pharmacy ratings SSE endpoint and updated 24-hour metadata, FCM device endpoints, the direct owner-scoped Crystal XML endpoint, and the new AI provider diagnostics are local differences from live `2e695d6`. The older live API continues to serve existing routes.

- Preserve Firebase verified-JWT checks, patient ownership, Supabase TLS/role controls and the private `prescriptions` bucket configuration. No migration replay or grants change is required. The last read-only catalog check verified 001–009, private feature tables, a private 10 MiB bucket and zero checked application tables with effective DML grants for client roles.
- Opt-in cross-instance updates require the approved server-only Firebase RTDB URL and direct-client denial. Push delivery needs the same Firebase project and a separately enabled signed test build. The Google SDK needs a separately restricted key and device test.
- Local AI environment verification reports `NOT_CONFIGURED`, and the prior Render read-only check returned no directly set provider endpoint/model/key names. Linked group values remained opaque. Without an authorized endpoint, matching model, credentials and approved billing/quota, a real provider response is outside current evidence. A configuration error or shared-limiter outage can return 503; mapped upstream request, auth, billing, quota and timeout tests exercise safe errors. No new request to a live LLM was sent.
- Review both release patches against the remote dev heads again before publication. If either head moves, reassess against the approved tree before synchronization. Pushes, provider/Render configuration and production data changes require approval.

## Rollout and rollback

Record the known-good deployment ID for `2e695d6` and configuration in Render. After approval, publish and deploy only the approved full SHA. Run public health/readiness, revision, pharmacy and anonymous route smoke, then approved synthetic owner/second-account prescription, reports, rating/community, GraphQL and FCM checks. On regression, select the recorded known-good deployment in Render’s rollback view and re-run read-only smoke on the restored revision. Preserve its migration ledger and reapply only separately approved config changes.

[Exact r4 environment, approved commands and rollback procedure](DEPLOYMENT_READINESS_R4.md) · [Current regression](TEST_REPORT_R5.md)
