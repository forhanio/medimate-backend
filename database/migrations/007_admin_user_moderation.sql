-- MediMate Migration 007
-- Add account suspension controls and include user actions in admin audit.
-- Requires migrations 001 through 006.

BEGIN;

ALTER TABLE public.users
    ADD COLUMN account_status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
    ADD CONSTRAINT users_account_status_valid
        CHECK (account_status IN ('ACTIVE', 'SUSPENDED'));

ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_action_valid,
    ADD CONSTRAINT admin_audit_action_valid
        CHECK (action IN (
            'HIDE_POST',
            'RESTORE_POST',
            'HIDE_COMMENT',
            'RESTORE_COMMENT',
            'DISMISS_REPORT',
            'SUSPEND_USER',
            'RESTORE_USER'
        )),
    DROP CONSTRAINT admin_audit_target_type_valid,
    ADD CONSTRAINT admin_audit_target_type_valid
        CHECK (target_type IN ('POST', 'COMMENT', 'REPORT', 'USER'));

CREATE INDEX users_account_status_idx
    ON public.users(account_status, username);

CREATE FUNCTION public.require_account_status_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    expected_action VARCHAR(32);
BEGIN
    IF OLD.account_status IS DISTINCT FROM NEW.account_status THEN
        expected_action := CASE NEW.account_status
            WHEN 'SUSPENDED' THEN 'SUSPEND_USER'
            WHEN 'ACTIVE' THEN 'RESTORE_USER'
        END;

        IF NOT EXISTS (
            SELECT 1
            FROM public.admin_audit_log
            WHERE target_type = 'USER'
              AND target_id = NEW.id
              AND action = expected_action
              AND created_at = transaction_timestamp()
        ) THEN
            RAISE EXCEPTION
                'Account status changes require a matching administrator audit action'
                USING ERRCODE = '23514',
                      CONSTRAINT = 'users_account_status_requires_audit';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER users_account_status_requires_audit
    AFTER UPDATE ON public.users
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    EXECUTE FUNCTION public.require_account_status_audit();

INSERT INTO public.schema_migrations (version, description)
VALUES ('007', 'Add administrator user moderation');

COMMIT;
