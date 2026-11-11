-- MediMate Migration 004
-- Pharmacy, community and notification tables.
-- Requires migrations 001, 002 and 003.
-- Run once as postgres against medimate_dev.

BEGIN;

-- 1. Pharmacies
CREATE TABLE public.pharmacies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(200) NOT NULL,
    address TEXT NOT NULL,
    city VARCHAR(100),
    phone VARCHAR(30),

    latitude NUMERIC(10,7),
    longitude NUMERIC(10,7),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT pharmacies_name_not_blank
        CHECK (LENGTH(BTRIM(name)) > 0),

    CONSTRAINT pharmacies_address_not_blank
        CHECK (LENGTH(BTRIM(address)) > 0),

    CONSTRAINT pharmacies_latitude_valid
        CHECK (
            latitude IS NULL
            OR latitude BETWEEN -90 AND 90
        ),

    CONSTRAINT pharmacies_longitude_valid
        CHECK (
            longitude IS NULL
            OR longitude BETWEEN -180 AND 180
        ),

    CONSTRAINT pharmacies_coordinates_pair
        CHECK (
            (latitude IS NULL AND longitude IS NULL)
            OR
            (latitude IS NOT NULL AND longitude IS NOT NULL)
        )
);

CREATE INDEX pharmacies_city_idx
    ON public.pharmacies(city);

-- 2. Pharmacy reviews
CREATE TABLE public.pharmacy_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    pharmacy_id UUID NOT NULL
        REFERENCES public.pharmacies(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    rating SMALLINT NOT NULL,
    review_text TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT pharmacy_rating_valid
        CHECK (rating BETWEEN 1 AND 5),

    CONSTRAINT pharmacy_review_unique
        UNIQUE (pharmacy_id, user_id)
);

CREATE INDEX pharmacy_reviews_user_idx
    ON public.pharmacy_reviews(user_id);

-- 3. Community posts
CREATE TABLE public.posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    title VARCHAR(200) NOT NULL,
    content TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT posts_title_not_blank
        CHECK (LENGTH(BTRIM(title)) > 0),

    CONSTRAINT posts_content_not_blank
        CHECK (LENGTH(BTRIM(content)) > 0)
);

CREATE INDEX posts_user_idx
    ON public.posts(user_id);

CREATE INDEX posts_created_at_idx
    ON public.posts(created_at DESC);

-- 4. Community comments
CREATE TABLE public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    post_id UUID NOT NULL
        REFERENCES public.posts(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    content TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT comments_content_not_blank
        CHECK (LENGTH(BTRIM(content)) > 0)
);

CREATE INDEX comments_post_created_idx
    ON public.comments(post_id, created_at);

CREATE INDEX comments_user_idx
    ON public.comments(user_id);

-- 5. Post reactions
CREATE TABLE public.post_reactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    post_id UUID NOT NULL
        REFERENCES public.posts(id)
        ON DELETE RESTRICT,

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,

    reaction_type VARCHAR(10) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT post_reaction_type_valid
        CHECK (
            reaction_type IN ('LIKE', 'DISLIKE')
        ),

    CONSTRAINT post_reaction_unique
        UNIQUE (post_id, user_id)
);

CREATE INDEX post_reactions_user_idx
    ON public.post_reactions(user_id);

-- 6. Notification device tokens
CREATE TABLE public.notification_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE CASCADE,

    token TEXT NOT NULL UNIQUE,
    platform VARCHAR(20) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT notification_token_not_blank
        CHECK (LENGTH(BTRIM(token)) > 0),

    CONSTRAINT notification_platform_valid
        CHECK (
            platform IN ('ANDROID', 'IOS', 'WEB')
        )
);

CREATE INDEX notification_tokens_user_idx
    ON public.notification_tokens(user_id);

-- Migration history
INSERT INTO public.schema_migrations (
    version,
    description
)
VALUES (
    '004',
    'Create pharmacy community and notification tables'
);

COMMIT;
