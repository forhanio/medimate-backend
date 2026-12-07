BEGIN;

CREATE SCHEMA medimate_private;
REVOKE ALL ON SCHEMA medimate_private FROM PUBLIC;

CREATE TABLE medimate_private.prescription_file_deletions (
    file_key TEXT PRIMARY KEY,
    queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX prescription_file_deletions_due_idx
    ON medimate_private.prescription_file_deletions (next_attempt_at, queued_at);
CREATE INDEX prescriptions_file_key_idx ON public.prescriptions (file_key);

INSERT INTO public.schema_migrations (version, description)
VALUES ('008', 'Retry prescription file deletions after removing metadata');

COMMIT;
