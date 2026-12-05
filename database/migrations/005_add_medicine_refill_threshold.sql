-- MediMate Migration 005
-- Persist optional refill thresholds for medicine stock alerts.
-- Requires Migration 002.

BEGIN;

ALTER TABLE public.medicines
    ADD COLUMN refill_threshold NUMERIC(12,3);

ALTER TABLE public.medicines
    ADD CONSTRAINT medicines_refill_threshold_nonnegative
    CHECK (
        refill_threshold IS NULL
        OR refill_threshold >= 0
    );

INSERT INTO public.schema_migrations (
    version,
    description
)
VALUES (
    '005',
    'Add optional medicine refill thresholds'
);

COMMIT;
