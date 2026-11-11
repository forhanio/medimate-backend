-- MediMate Database Integrity Tests
-- Requires migrations 001, 002 and 003.
-- All test records are rolled back.
-- Run only against medimate_dev.

\set ON_ERROR_STOP on

BEGIN;

DO $tests$
DECLARE
    v_user UUID;
    v_profile UUID;
    v_medicine UUID;
    v_schedule UUID;
    v_occurrence TIMESTAMPTZ :=
        '2030-01-15 08:00:00+06';
BEGIN
    -- 1. Create valid test records.
    INSERT INTO public.users (
        username, email, firebase_uid
    )
    VALUES (
        'integrity_test_user',
        'integrity-test@example.invalid',
        gen_random_uuid()::TEXT
    )
    RETURNING id INTO v_user;

    INSERT INTO public.patient_profiles (
        user_id, display_name, relationship, timezone
    )
    VALUES (
        v_user, 'Test Patient', 'SELF', 'Asia/Dhaka'
    )
    RETURNING id INTO v_profile;

    INSERT INTO public.medicines (
        patient_profile_id, name,
        stock_quantity, stock_unit
    )
    VALUES (
        v_profile, 'Test Medicine', 10, 'tablets'
    )
    RETURNING id INTO v_medicine;

    INSERT INTO public.dose_schedules (
        medicine_id, dose_amount, dose_unit,
        scheduled_time, timezone, frequency_type,
        days_of_week, start_date
    )
    VALUES (
        v_medicine, 1, 'tablet',
        '08:00', 'Asia/Dhaka', 'DAILY',
        NULL, '2030-01-01'
    )
    RETURNING id INTO v_schedule;

    RAISE NOTICE 'PASS: Valid records accepted';

    -- 2. Negative stock must fail.
    BEGIN
        INSERT INTO public.medicines (
            patient_profile_id, name,
            stock_quantity, stock_unit
        )
        VALUES (
            v_profile, 'Invalid Stock', -5, 'tablets'
        );

        RAISE EXCEPTION
            'FAIL: Negative stock accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Negative stock rejected';
    END;

    -- 3. Zero dose amount must fail.
    BEGIN
        INSERT INTO public.dose_schedules (
            medicine_id, dose_amount, dose_unit,
            scheduled_time, timezone, frequency_type,
            start_date
        )
        VALUES (
            v_medicine, 0, 'tablet',
            '09:00', 'Asia/Dhaka', 'DAILY',
            '2030-01-01'
        );

        RAISE EXCEPTION
            'FAIL: Zero dose amount accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Zero dose rejected';
    END;

    -- 4. Invalid weekday must fail.
    BEGIN
        INSERT INTO public.dose_schedules (
            medicine_id, dose_amount, dose_unit,
            scheduled_time, timezone, frequency_type,
            days_of_week, start_date
        )
        VALUES (
            v_medicine, 1, 'tablet',
            '09:00', 'Asia/Dhaka', 'WEEKLY',
            ARRAY[1, 8]::SMALLINT[], '2030-01-01'
        );

        RAISE EXCEPTION
            'FAIL: Invalid weekday accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Invalid weekday rejected';
    END;

    -- 5. Weekly schedule without days must fail.
    BEGIN
        INSERT INTO public.dose_schedules (
            medicine_id, dose_amount, dose_unit,
            scheduled_time, timezone, frequency_type,
            start_date
        )
        VALUES (
            v_medicine, 1, 'tablet',
            '10:00', 'Asia/Dhaka', 'WEEKLY',
            '2030-01-01'
        );

        RAISE EXCEPTION
            'FAIL: Weekly schedule without days accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Missing weekdays rejected';
    END;

    -- 6. A valid TAKEN log must succeed.
    INSERT INTO public.dose_logs (
        dose_schedule_id, scheduled_for,
        status, taken_at
    )
    VALUES (
        v_schedule, v_occurrence,
        'TAKEN', v_occurrence
    );

    RAISE NOTICE 'PASS: Valid TAKEN log accepted';

    -- 7. TAKEN without taken_at must fail.
    BEGIN
        INSERT INTO public.dose_logs (
            dose_schedule_id, scheduled_for, status
        )
        VALUES (
            v_schedule,
            v_occurrence + INTERVAL '1 day',
            'TAKEN'
        );

        RAISE EXCEPTION
            'FAIL: TAKEN without timestamp accepted';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'PASS: Missing taken_at rejected';
    END;

    -- 8. Duplicate occurrence must fail.
    BEGIN
        INSERT INTO public.dose_logs (
            dose_schedule_id, scheduled_for,
            status, taken_at
        )
        VALUES (
            v_schedule, v_occurrence,
            'TAKEN', v_occurrence
        );

        RAISE EXCEPTION
            'FAIL: Duplicate dose occurrence accepted';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'PASS: Duplicate occurrence rejected';
    END;

    -- 9. Invalid FK must fail.
    BEGIN
        INSERT INTO public.dose_logs (
            dose_schedule_id, scheduled_for, status
        )
        VALUES (
            gen_random_uuid(),
            v_occurrence,
            'PENDING'
        );

        RAISE EXCEPTION
            'FAIL: Invalid foreign key accepted';
    EXCEPTION
        WHEN foreign_key_violation THEN
            RAISE NOTICE 'PASS: Invalid foreign key rejected';
    END;

    RAISE NOTICE
        'All database integrity assertions passed';
END;
$tests$;

-- Do not persist any test records.
ROLLBACK;
