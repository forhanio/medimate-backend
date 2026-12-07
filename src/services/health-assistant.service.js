'use strict';

const { readBoundedResponse } = require('./read-bounded-response');

const SAFETY_PROMPT = [
  'You provide general health education, not medical care.',
  'Do not diagnose, prescribe, change medication, or calculate a dose.',
  "Do not claim access to the user's medical records.",
  'Encourage the user to consult a licensed clinician or pharmacist for personal decisions.',
  'If the message describes an emergency or potentially life-threatening symptoms, tell the user to contact local emergency services or go to the nearest emergency department now.',
  'Answer in the language used by the user, use plain language, and state uncertainty.',
].join(' ');

const DISCLAIMER =
  'General health information only; not a diagnosis or a substitute for professional medical advice.';

class HealthAssistantError extends Error {
  constructor(code) {
    super(code);
    this.name = 'HealthAssistantError';
    this.code = code;
  }
}

function readProviderConfig(env) {
  const rawEndpoint = env.AI_CHAT_COMPLETIONS_URL?.trim();
  const apiKey = env.AI_API_KEY?.trim();
  const model = env.AI_MODEL?.trim();
  const format = env.AI_REQUEST_FORMAT?.trim() || 'standard';
  if (!rawEndpoint || !apiKey || !model) {
    throw new HealthAssistantError('NOT_CONFIGURED');
  }

  let endpoint;
  try {
    endpoint = new URL(rawEndpoint);
  } catch {
    throw new HealthAssistantError('INVALID_CONFIGURATION');
  }

  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      (endpoint.protocol !== 'https:' &&
        !(env.NODE_ENV === 'development' && endpoint.protocol === 'http:' && isLoopback)) ||
      !['standard', 'openai-reasoning'].includes(format)) {
    throw new HealthAssistantError('INVALID_CONFIGURATION');
  }
  return { endpoint, apiKey, model, format };
}

const providerStatusCodes = new Map([
  [400, 'PROVIDER_REQUEST_REJECTED'],
  [401, 'PROVIDER_ACCESS_DENIED'],
  [402, 'PROVIDER_BILLING'],
  [403, 'PROVIDER_ACCESS_DENIED'],
  [404, 'PROVIDER_MODEL_OR_ROUTE'],
  [408, 'PROVIDER_TIMEOUT'],
  [422, 'PROVIDER_REQUEST_REJECTED'],
  [429, 'PROVIDER_QUOTA_OR_THROTTLE'],
  [504, 'PROVIDER_TIMEOUT'],
]);

function createHealthAssistantService({
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = 20000,
} = {}) {
  async function ask(message) {
    const { endpoint, apiKey, model, format } = readProviderConfig(env);

    if (typeof fetchImpl !== 'function') {
      throw new HealthAssistantError('PROVIDER_UNAVAILABLE');
    }

    let response;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        redirect: 'error',
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: SAFETY_PROMPT },
            { role: 'user', content: message },
          ],
          ...(format === 'openai-reasoning'
            ? { max_completion_tokens: 1200 }
            : { temperature: 0.2, max_tokens: 700 }),
        }),
        signal,
      });
    } catch {
      throw new HealthAssistantError(signal.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE');
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new HealthAssistantError(providerStatusCodes.get(response.status) ?? 'PROVIDER_UNAVAILABLE');
    }

    let payload;
    try {
      const bytes = await readBoundedResponse(response, 64 * 1024);
      payload = JSON.parse(bytes.toString('utf8'));
    } catch {
      throw new HealthAssistantError(signal.aborted ? 'PROVIDER_TIMEOUT' : 'INVALID_PROVIDER_RESPONSE');
    }

    const answer = payload?.choices?.[0]?.message?.content;
    if (
      typeof answer !== 'string' ||
      !answer.trim() ||
      answer.length > 12000
    ) {
      throw new HealthAssistantError('INVALID_PROVIDER_RESPONSE');
    }

    return Object.freeze({
      answer: answer.trim(),
      disclaimer: DISCLAIMER,
      model,
    });
  }

  return Object.freeze({ ask });
}

module.exports = {
  createHealthAssistantService,
  readProviderConfig,
  HealthAssistantError,
  DISCLAIMER,
};
