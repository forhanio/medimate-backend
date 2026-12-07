'use strict';

const {
  createHealthAssistantService,
  HealthAssistantError,
} = require('../services/health-assistant.service');
const { questionSchema } = require('../validators/health-assistant.validator');

function createHealthAssistantController({
  service = createHealthAssistantService(),
  logProviderError = code => {
    if (process.env.NODE_ENV !== 'test') console.warn('MediMate AI provider:', code);
  },
} = {}) {
  return async function ask(req, res) {
    const parsed = questionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(422).json({
        success: false,
        message: 'Invalid health question',
      });
    }

    try {
      const data = await service.ask(parsed.data.message);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      if (error instanceof HealthAssistantError) {
        logProviderError(error.code);
        const isConfigurationError =
          error.code === 'NOT_CONFIGURED' ||
          error.code === 'INVALID_CONFIGURATION';
        const status = isConfigurationError ? 503 : 502;
        const message = isConfigurationError
          ? 'AI health assistant is not configured'
          : 'AI health assistant is temporarily unavailable';
        return res.status(status).json({ success: false, message });
      }

      throw error;
    }
  };
}

module.exports = { createHealthAssistantController };
