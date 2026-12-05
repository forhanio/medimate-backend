'use strict';

const repositoryDefault = require('../repositories/admin.repository');
const schemas = require('../validators/admin.validator');
const eventsDefault = require('../services/community-events.service');
const {
  parseAdminFirebaseUids,
} = require('../middleware/admin.middleware');

function createAdminController({
  repository = repositoryDefault,
  events = eventsDefault,
  adminFirebaseUids = parseAdminFirebaseUids(),
} = {}) {
  function parse(schema, value, res) {
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
    res.status(400).json({
      success: false,
      message: 'Invalid administrator request',
      errors: parsed.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return null;
  }

  function fail(res, error) {
    if (error?.code === 'REPORT_ALREADY_RESOLVED') {
      return res.status(409).json({
        success: false,
        message: 'Community report has already been resolved',
      });
    }
    if (error?.code === 'CONTENT_NOT_FOUND') {
      return res.status(409).json({
        success: false,
        message: 'Reported community content is unavailable',
      });
    }
    return res.status(503).json({
      success: false,
      message: 'Administrator service unavailable',
    });
  }

  return {
    overview: async (_req, res) => {
      const data = await repository.overview();
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({ success: true, data });
    },
    listReports: async (req, res) => {
      const page = parse(schemas.pagination, req.query, res);
      if (!page) return;
      try {
        const data = await repository.listOpenReports(page);
        res.set('Cache-Control', 'no-store');
        return res.status(200).json({ success: true, data });
      } catch (error) {
        return fail(res, error);
      }
    },
    listAudit: async (req, res) => {
      const page = parse(schemas.pagination, req.query, res);
      if (!page) return;
      try {
        const data = await repository.listAudit(page);
        res.set('Cache-Control', 'no-store');
        return res.status(200).json({ success: true, data });
      } catch (error) {
        return fail(res, error);
      }
    },
    searchAccounts: async (req, res) => {
      const search = parse(schemas.accountSearch, req.query, res);
      if (!search) return;
      try {
        const data = await repository.searchAccounts(search);
        res.set('Cache-Control', 'no-store');
        return res.status(200).json({ success: true, data });
      } catch (error) {
        return fail(res, error);
      }
    },
    setAccountStatus: async (req, res) => {
      const userId = parse(schemas.uuid, req.params.id, res);
      if (!userId) return;
      const input = parse(schemas.accountStatus, req.body, res);
      if (!input) return;
      try {
        const result = await repository.setAccountStatus({
          userId,
          adminFirebaseUid: req.auth.uid,
          protectedFirebaseUids: [
            req.auth.uid,
            ...adminFirebaseUids,
          ],
          status: input.status,
          note: input.note ?? null,
        });
        if (!result) {
          return res.status(404).json({
            success: false,
            message: 'Account not found',
          });
        }
        return res.status(200).json({ success: true, data: result });
      } catch (error) {
        if (error?.code === 'PROTECTED_ADMIN_TARGET') {
          return res.status(409).json({
            success: false,
            message: 'Administrator accounts cannot be suspended',
          });
        }
        return fail(res, error);
      }
    },
    resolveReport: async (req, res) => {
      const reportId = parse(schemas.uuid, req.params.id, res);
      if (!reportId) return;
      const input = parse(schemas.resolveReport, req.body, res);
      if (!input) return;
      try {
        const result = await repository.resolveReport({
          reportId,
          adminFirebaseUid: req.auth.uid,
          decision: input.decision,
          note: input.note ?? null,
        });
        if (!result) {
          return res.status(404).json({
            success: false,
            message: 'Community report not found',
          });
        }
        if (result.postId && input.decision === 'HIDE') {
          events.publish(result.postId, 'moderation');
        }
        return res.status(200).json({ success: true, data: result });
      } catch (error) {
        return fail(res, error);
      }
    },
    setContentVisibility: async (req, res) => {
      const contentType = req.params.type?.toUpperCase();
      if (!['POST', 'COMMENT'].includes(contentType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid content type',
        });
      }
      const contentId = parse(schemas.uuid, req.params.id, res);
      if (!contentId) return;
      const input = parse(schemas.visibility, req.body, res);
      if (!input) return;
      try {
        const result = await repository.setContentVisibility({
          contentType,
          contentId,
          adminFirebaseUid: req.auth.uid,
          status: input.status,
          note: input.note ?? null,
        });
        if (!result) {
          return res.status(404).json({
            success: false,
            message: 'Community content not found',
          });
        }
        if (result.changed) events.publish(result.postId, 'moderation');
        return res.status(200).json({ success: true, data: result });
      } catch (error) {
        return fail(res, error);
      }
    },
  };
}

module.exports = { createAdminController };
