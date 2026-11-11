-- MediMate Integrity Test 002
-- Pharmacy, community and notification constraints
-- All records rolled back.

\set ON_ERROR_STOP on

BEGIN;

DO $tests$
DECLARE
    v_user UUID;
    v_pharmacy UUID;
    v_post UUID;
    v_token_user UUID;
    v_count INTEGER;
BEGIN
    INSERT INTO public.users (
        username, email, firebase_uid
    )
    VALUES (
        'community_integrity_user',
        'community-integrity@example.invalid',
        gen_random_uuid()::TEXT
    )
    RETURNING id INTO v_user;

    INSERT INTO public.pharmacies (
        name, address, city
    )
    VALUES (
        'Integrity Test Pharmacy',
        'Test Address',
        'Test City'
    )
    RETURNING id INTO v_pharmacy;

    INSERT INTO public.pharmacy_reviews (
        pharmacy_id, user_id, rating
    )
    VALUES (v_pharmacy, v_user, 5);

    RAISE NOTICE 'PASS: Valid pharmacy review';

    BEGIN
        INSERT INTO public.pharmacy_reviews (
            pharmacy_id, user_id, rating
        )
        VALUES (v_pharmacy, v_user, 6);

        RAISE EXCEPTION 'FAIL: Invalid rating accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Invalid rating rejected';
    END;

    BEGIN
        INSERT INTO public.pharmacy_reviews (
            pharmacy_id, user_id, rating
        )
        VALUES (v_pharmacy, v_user, 4);

        RAISE EXCEPTION 'FAIL: Duplicate review accepted';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS: Duplicate review rejected';
    END;

    INSERT INTO public.posts (
        user_id, title, content
    )
    VALUES (
        v_user, 'Test Post', 'Test community content'
    )
    RETURNING id INTO v_post;

    INSERT INTO public.post_reactions (
        post_id, user_id, reaction_type
    )
    VALUES (v_post, v_user, 'LIKE');

    RAISE NOTICE 'PASS: Valid post and reaction';

    BEGIN
        INSERT INTO public.post_reactions (
            post_id, user_id, reaction_type
        )
        VALUES (v_post, v_user, 'LOVE');

        RAISE EXCEPTION 'FAIL: Invalid reaction accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Invalid reaction rejected';
    END;

    BEGIN
        INSERT INTO public.post_reactions (
            post_id, user_id, reaction_type
        )
        VALUES (v_post, v_user, 'DISLIKE');

        RAISE EXCEPTION 'FAIL: Duplicate reaction accepted';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS: Duplicate reaction rejected';
    END;

    BEGIN
        INSERT INTO public.notification_tokens (
            user_id, token, platform
        )
        VALUES (
            v_user, 'invalid-platform-test', 'DESKTOP'
        );

        RAISE EXCEPTION 'FAIL: Invalid platform accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Invalid platform rejected';
    END;

    INSERT INTO public.users (
        username, email, firebase_uid
    )
    VALUES (
        'cascade_integrity_user',
        'cascade-integrity@example.invalid',
        gen_random_uuid()::TEXT
    )
    RETURNING id INTO v_token_user;

    INSERT INTO public.notification_tokens (
        user_id, token, platform
    )
    VALUES (
        v_token_user,
        'cascade-integrity-test-token',
        'ANDROID'
    );

    DELETE FROM public.users
    WHERE id = v_token_user;

    SELECT COUNT(*) INTO v_count
    FROM public.notification_tokens
    WHERE token = 'cascade-integrity-test-token';

    IF v_count <> 0 THEN
        RAISE EXCEPTION
            'FAIL: Token not deleted by cascade';
    END IF;

    RAISE NOTICE 'PASS: Notification token cascade';
    RAISE NOTICE 'All community integrity tests passed';
END;
$tests$;

ROLLBACK;
