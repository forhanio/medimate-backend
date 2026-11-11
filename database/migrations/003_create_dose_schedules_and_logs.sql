-- MediMate Migration 003
-- Dose schedules and dose logs
-- Requires Migrations 001 and 002
-- Target: PostgreSQL 18

BEGIN;

CREATE TABLE public.dose_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    medicine_id UUID NOT NULL
        REFERENCES public.medicines(id)
        ON DELETE RESTRICT,

    dose_amount NUMERIC(12,3) NOT NULL,
    dose_unit VARCHAR(30) NOT NULL,

    scheduled_time TIME NOT NULL,
    timezone VARCHAR(64) NOT NULL,

    frequency_type VARCHAR(30) NOT NULL,
    days_of_week SMALLINT[],

    start_date DATE NOT NULL,
    end_date DATE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT dose_amount_positive
        CHECK (dose_amount > 0),

    CONSTRAINT dose_unit_not_blank
        CHECK (LENGTH(BTRIM(dose_unit)) > 0),

    CONSTRAINT schedule_timezone_not_blank
        CHECK (LENGTH(BTRIM(timezone)) > 0),

    CONSTRAINT schedule_date_order_valid
        CHECK (
            end_date IS NULL
            OR end_date >= start_date
        ),

    CONSTRAINT schedule_frequency_valid
        CHECK (
            frequency_type IN ('DAILY', 'WEEKLY')
        ),

    CONSTRAINT weekly_days_required
        CHECK (
            (
                frequency_type = 'DAILY'
                AND days_of_week IS NULL
            )
            OR
            (
                frequency_type = 'WEEKLY'
                AND days_of_week IS NOT NULL
                AND cardinality(days_of_week) BETWEEN 1 AND 7
            )
        ),

    CONSTRAINT schedule_weekdays_valid
        CHECK (
            days_of_week IS NULL
            OR (
                array_position(days_of_week, NULL) IS NULL
                AND days_of_week <@ ARRAY[
                    1, 2, 3, 4, 5, 6, 7
                ]::SMALLINT[]
            )
        )
);

CREATE INDEX dose_schedules_medicine_idx
    ON public.dose_schedules(medicine_id);

CREATE TABLE public.dose_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    dose_schedule_id UUID NOT NULL
        REFERENCES public.dose_schedules(id)
        ON DELETE RESTRICT,

    scheduled_for TIMESTAMPTZ NOT NULL,

    status VARCHAR(20) NOT NULL
        DEFAULT 'PENDING',

    taken_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT dose_log_status_valid
        CHECK (
            status IN (
                'PENDING',
                'TAKEN',
                'MISSED',
                'SKIPPED'
            )
        ),

    CONSTRAINT taken_timestamp_consistent
        CHECK (
            (status = 'TAKEN' AND taken_at IS NOT NULL)
            OR
            (status <> 'TAKEN' AND taken_at IS NULL)
        ),

    CONSTRAINT dose_log_occurrence_unique
        UNIQUE (dose_schedule_id, scheduled_for)
);

CREATE INDEX dose_logs_schedule_time_idx
    ON public.dose_logs(
        dose_schedule_id,
        scheduled_for DESC
    );

INSERT INTO public.schema_migrations (
    version,
    description
)
VALUES (
    '003',
    'Create dose schedules and dose logs'
);

COMMIT;
