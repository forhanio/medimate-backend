-- MediMate Migration 006
-- Add user reports, community moderation state, and administrator audit events.
-- Requires migrations 001 through 005.

BEGIN;

ALTER TABLE public.posts
    ADD COLUMN moderation_status VARCHAR(16) NOT NULL DEFAULT 'VISIBLE',
    ADD CONSTRAINT posts_moderation_status_valid
        CHECK (moderation_status IN ('VISIBLE', 'HIDDEN'));

ALTER TABLE public.comments
    ADD COLUMN moderation_status VARCHAR(16) NOT NULL DEFAULT 'VISIBLE',
    ADD CONSTRAINT comments_moderation_status_valid
        CHECK (moderation_status IN ('VISIBLE', 'HIDDEN'));

CREATE TABLE public.community_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_user_id UUID NOT NULL
        REFERENCES public.users(id)
        ON DELETE RESTRICT,
    content_type VARCHAR(16) NOT NULL,
    content_id UUID NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
    resolution_note VARCHAR(500),
    resolved_by_firebase_uid VARCHAR(128),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    CONSTRAINT community_report_content_type_valid
        CHECK (content_type IN ('POST', 'COMMENT')),
    CONSTRAINT community_report_reason_not_blank
        CHECK (LENGTH(BTRIM(reason)) > 0),
    CONSTRAINT community_report_status_valid
        CHECK (status IN ('OPEN', 'ACTIONED', 'DISMISSED')),
    CONSTRAINT community_report_resolution_consistent
        CHECK (
            (status = 'OPEN' AND resolved_at IS NULL AND resolved_by_firebase_uid IS NULL)
            OR
            (status <> 'OPEN' AND resolved_at IS NOT NULL AND resolved_by_firebase_uid IS NOT NULL)
        )
);

CREATE INDEX community_reports_open_created_idx
    ON public.community_reports(created_at, id)
    WHERE status = 'OPEN';

CREATE UNIQUE INDEX community_reports_one_open_per_reporter_idx
    ON public.community_reports(reporter_user_id, content_type, content_id)
    WHERE status = 'OPEN';

CREATE TABLE public.admin_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_firebase_uid VARCHAR(128) NOT NULL,
    action VARCHAR(32) NOT NULL,
    target_type VARCHAR(16) NOT NULL,
    target_id UUID NOT NULL,
    report_id UUID
        REFERENCES public.community_reports(id)
        ON DELETE RESTRICT,
    reason VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT admin_audit_admin_uid_not_blank
        CHECK (LENGTH(BTRIM(admin_firebase_uid)) > 0),
    CONSTRAINT admin_audit_action_valid
        CHECK (action IN (
            'HIDE_POST',
            'RESTORE_POST',
            'HIDE_COMMENT',
            'RESTORE_COMMENT',
            'DISMISS_REPORT'
        )),
    CONSTRAINT admin_audit_target_type_valid
        CHECK (target_type IN ('POST', 'COMMENT', 'REPORT'))
);

CREATE INDEX admin_audit_log_created_idx
    ON public.admin_audit_log(created_at DESC, id DESC);

CREATE FUNCTION public.reject_admin_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Administrator audit records are append-only';
END;
$$;

CREATE TRIGGER admin_audit_log_no_update_or_delete
    BEFORE UPDATE OR DELETE ON public.admin_audit_log
    FOR EACH ROW EXECUTE FUNCTION public.reject_admin_audit_mutation();

CREATE TRIGGER admin_audit_log_no_truncate
    BEFORE TRUNCATE ON public.admin_audit_log
    FOR EACH STATEMENT EXECUTE FUNCTION public.reject_admin_audit_mutation();

REVOKE UPDATE, DELETE, TRUNCATE
    ON public.admin_audit_log FROM medimate_app;

INSERT INTO public.schema_migrations (version, description)
VALUES ('006', 'Add community moderation and administrator audit');

COMMIT;
