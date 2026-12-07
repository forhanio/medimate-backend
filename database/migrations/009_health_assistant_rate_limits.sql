BEGIN;

CREATE TABLE medimate_private.health_assistant_rate_limits (
    user_key BYTEA PRIMARY KEY CHECK (octet_length(user_key) = 32),
    expires_at TIMESTAMPTZ NOT NULL,
    requests INTEGER NOT NULL CHECK (requests > 0)
);

CREATE INDEX health_assistant_rate_limits_expiry_idx
    ON medimate_private.health_assistant_rate_limits (expires_at);

INSERT INTO public.schema_migrations (version, description)
VALUES ('009', 'Share AI health assistant request limits across API instances');

COMMIT;
