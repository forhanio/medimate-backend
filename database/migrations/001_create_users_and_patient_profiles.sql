-- MediMate Migration 001
-- Create users and patient profiles
-- PostgreSQL 18

BEGIN;

CREATE TABLE public.schema_migrations (
    version VARCHAR(50) PRIMARY KEY,
    description TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    username VARCHAR(50) NOT NULL,
    email VARCHAR(255) NOT NULL,

    password_hash TEXT,
    firebase_uid VARCHAR(128) UNIQUE,

    is_verified BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_username_not_blank
        CHECK (LENGTH(BTRIM(username)) > 0),

    CONSTRAINT users_email_not_blank
        CHECK (LENGTH(BTRIM(email)) > 0),

    CONSTRAINT users_auth_method_required
        CHECK (
            password_hash IS NOT NULL
            OR firebase_uid IS NOT NULL
        ),

    CONSTRAINT users_password_hash_not_blank
        CHECK (
            password_hash IS NULL
            OR LENGTH(BTRIM(password_hash)) > 0
        )
);

CREATE UNIQUE INDEX users_email_lower_unique
    ON public.users (LOWER(email));

CREATE UNIQUE INDEX users_username_lower_unique
    ON public.users (LOWER(username));

CREATE TABLE public.patient_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    display_name VARCHAR(100) NOT NULL,

    relationship VARCHAR(30) NOT NULL,

    date_of_birth DATE,

    timezone VARCHAR(64) NOT NULL
        DEFAULT 'Asia/Dhaka',

    allergies TEXT,
    medical_conditions TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT patient_name_not_blank
        CHECK (LENGTH(BTRIM(display_name)) > 0),

    CONSTRAINT patient_timezone_not_blank
        CHECK (LENGTH(BTRIM(timezone)) > 0),

    CONSTRAINT patient_relationship_valid
        CHECK (
            relationship IN (
                'SELF',
                'MOTHER',
                'FATHER',
                'SPOUSE',
                'CHILD',
                'OTHER'
            )
        )
);

CREATE UNIQUE INDEX patient_one_self_per_user
    ON public.patient_profiles (user_id)
    WHERE relationship = 'SELF';

CREATE INDEX patient_profiles_user_id_idx
    ON public.patient_profiles (user_id);

INSERT INTO public.schema_migrations (
    version,
    description
)
VALUES (
    '001',
    'Create users and patient_profiles'
);

REVOKE ALL ON public.schema_migrations
FROM medimate_app;

COMMIT;
