-- MediMate Migration 002
-- Create medicines and prescriptions.
-- Requires Migration 001.
-- Run once as postgres against medimate_dev.

BEGIN;

CREATE TABLE public.medicines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    patient_profile_id UUID NOT NULL
        REFERENCES public.patient_profiles(id)
        ON DELETE RESTRICT,

    name VARCHAR(200) NOT NULL,
    strength VARCHAR(100),
    dosage_form VARCHAR(50),

    stock_quantity NUMERIC(12,3)
        NOT NULL DEFAULT 0,

    stock_unit VARCHAR(30) NOT NULL,

    instructions TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT medicines_name_not_blank
        CHECK (LENGTH(BTRIM(name)) > 0),

    CONSTRAINT medicines_stock_nonnegative
        CHECK (stock_quantity >= 0),

    CONSTRAINT medicines_stock_unit_not_blank
        CHECK (LENGTH(BTRIM(stock_unit)) > 0)
);

CREATE INDEX medicines_patient_profile_idx
    ON public.medicines(patient_profile_id);

CREATE TABLE public.prescriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    patient_profile_id UUID NOT NULL
        REFERENCES public.patient_profiles(id)
        ON DELETE RESTRICT,

    file_key TEXT NOT NULL,
    original_filename VARCHAR(255),
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    prescription_date DATE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT prescriptions_file_key_not_blank
        CHECK (LENGTH(BTRIM(file_key)) > 0),

    CONSTRAINT prescriptions_mime_type_not_blank
        CHECK (LENGTH(BTRIM(mime_type)) > 0),

    CONSTRAINT prescriptions_file_size_positive
        CHECK (file_size_bytes > 0)
);

CREATE INDEX prescriptions_patient_profile_idx
    ON public.prescriptions(patient_profile_id);

INSERT INTO public.schema_migrations (
    version,
    description
)
VALUES (
    '002',
    'Create medicines and prescriptions'
);

COMMIT;
