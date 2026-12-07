'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const {
  createHealthAssistantService,
  HealthAssistantError,
  DISCLAIMER,
} = require('../src/services/health-assistant.service');
const {
  createHealthAssistantRouter,
  createUserRateLimiter,
} = require('../src/routes/health-assistant.routes');

const config = {
  AI_CHAT_COMPLETIONS_URL: 'https://provider.example/v1/chat/completions',
  AI_API_KEY: 'test-secret',
  AI_MODEL: 'test-model',
  NODE_ENV: 'test',
};

test('requires an explicitly configured provider and model', async () => {
  let called = false;
  const service = createHealthAssistantService({
    env: { NODE_ENV: 'test' },
    fetchImpl: async () => {
      called = true;
    },
  });

  await assert.rejects(
    service.ask('General health question'),
    (error) =>
      error instanceof HealthAssistantError &&
      error.code === 'NOT_CONFIGURED'
  );
  assert.equal(called, false);
});

test('refuses insecure or credential-bearing provider URLs', async () => {
  for (const endpoint of [
    'http://provider.example/chat',
    'https://user:pass@provider.example/chat',
    'https://provider.example/chat?key=secret',
  ]) {
    const service = createHealthAssistantService({
      env: { ...config, AI_CHAT_COMPLETIONS_URL: endpoint },
      fetchImpl: async () => {
        assert.fail('invalid provider URL must not be contacted');
      },
    });
    await assert.rejects(
      service.ask('Question'),
      (error) =>
        error instanceof HealthAssistantError &&
        error.code === 'INVALID_CONFIGURATION'
    );
  }
});

test('allows HTTP only for a loopback development provider', async () => {
  const service = createHealthAssistantService({
    env: {
      ...config,
      NODE_ENV: 'development',
      AI_CHAT_COMPLETIONS_URL: 'http://127.0.0.1:8080/v1/chat/completions',
    },
    fetchImpl: async () => Response.json({
      choices: [{ message: { content: 'General information.' } }],
    }),
  });
  assert.equal((await service.ask('Question')).answer, 'General information.');
});

test('sends only the submitted question with safety instructions', async () => {
  let request;
  const service = createHealthAssistantService({
    env: config,
    fetchImpl: async (url, options) => {
      request = { url: url.toString(), options };
      return Response.json({
        choices: [{ message: { content: 'Consult a clinician.' } }],
      });
    },
  });

  const reply = await service.ask('What is a medicine expiry date?');
  const body = JSON.parse(request.options.body);
  assert.equal(request.url, config.AI_CHAT_COMPLETIONS_URL);
  assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
  assert.equal(request.options.redirect, 'error');
  assert.equal(body.model, 'test-model');
  assert.equal(body.messages[1].content, 'What is a medicine expiry date?');
  assert.match(body.messages[0].content, /Do not diagnose/);
  assert.equal(body.messages.length, 2);
  assert.equal(reply.disclaimer, DISCLAIMER);
  assert.equal(reply.model, 'test-model');
});

test('rejects provider errors and malformed answers without fallback text', async () => {
  const failed = createHealthAssistantService({
    env: config,
    fetchImpl: async () => ({ ok: false }),
  });
  await assert.rejects(
    failed.ask('Question'),
    (error) => error.code === 'PROVIDER_UNAVAILABLE'
  );

  const malformed = createHealthAssistantService({
    env: config,
    fetchImpl: async () => Response.json({ choices: [] }),
  });
  await assert.rejects(
    malformed.ask('Question'),
    (error) => error.code === 'INVALID_PROVIDER_RESPONSE'
  );
});

test('classifies provider failures without parsing or returning provider error bodies', async () => {
  for (const [status, code] of [
    [400, 'PROVIDER_REQUEST_REJECTED'], [401, 'PROVIDER_ACCESS_DENIED'],
    [402, 'PROVIDER_BILLING'], [403, 'PROVIDER_ACCESS_DENIED'],
    [404, 'PROVIDER_MODEL_OR_ROUTE'], [429, 'PROVIDER_QUOTA_OR_THROTTLE'],
    [503, 'PROVIDER_UNAVAILABLE'],
  ]) {
    const service = createHealthAssistantService({
      env: config,
      fetchImpl: async () => new Response('PRIVATE PROVIDER ERROR', { status }),
    });
    await assert.rejects(service.ask('Question'), { code, message: code });
  }
});

test('uses reasoning-compatible request fields only when configured', async () => {
  const service = createHealthAssistantService({
    env: { ...config, AI_REQUEST_FORMAT: 'openai-reasoning' },
    fetchImpl: async (url, { body }) => {
      const request = JSON.parse(body);
      assert.equal(request.max_completion_tokens, 1200);
      assert.equal(Object.hasOwn(request, 'temperature'), false);
      assert.equal(Object.hasOwn(request, 'max_tokens'), false);
      return Response.json({ choices: [{ message: { content: 'General information.' } }] });
    },
  });
  assert.equal((await service.ask('Question')).answer, 'General information.');
});

test('distinguishes timeout while keeping the provider URL and prompt private', async () => {
  const service = createHealthAssistantService({
    env: config, timeoutMs: 1,
    fetchImpl: async (_url, { signal }) => new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Test timeout did not fire')), 100);
      signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    }),
  });
  await assert.rejects(service.ask('Private test input'), { code: 'PROVIDER_TIMEOUT' });
});

test('rejects an oversized provider body even if the answer itself is short', async () => {
  const service = createHealthAssistantService({
    env: config,
    fetchImpl: async () => Response.json({
      choices: [{ message: { content: 'General information.' } }],
      extra: 'a'.repeat(64 * 1024),
    }),
  });
  await assert.rejects(service.ask('Question'), { code: 'INVALID_PROVIDER_RESPONSE' });
});

async function request({
  body = { message: 'General health question' },
  authenticated = true,
  consent = true,
  service,
  rateLimiter,
} = {}) {
  const app = express();
  app.use(express.json());
  app.use('/assistant', createHealthAssistantRouter({
    authMiddleware: (req, res, next) => {
      if (!authenticated) return res.status(401).json({ success: false });
      req.auth = { uid: 'user-1' };
      return next();
    },
    service,
    rateLimiter,
  }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/assistant`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(consent ? { 'X-MediMate-AI-Consent': '1' } : {}),
        },
        body: JSON.stringify(body),
      }
    );
    return {
      status: response.status,
      body: await response.json(),
      cacheControl: response.headers.get('cache-control'),
      retryAfter: response.headers.get('retry-after'),
    };
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
}

test('requires authentication and validates strict request fields', async () => {
  assert.equal((await request({ authenticated: false })).status, 401);
  assert.equal((await request({ body: { message: ' ', user_id: 'other' } })).status, 422);
  assert.equal((await request({ body: { message: 'x'.repeat(4001) } })).status, 422);
});

test('requires provider consent before checking the quota or sending the question', async () => {
  const result = await request({
    consent: false,
    rateLimiter: () => assert.fail('rate limit must follow consent'),
    service: { ask: () => assert.fail('provider must not be called without consent') },
  });
  assert.equal(result.status, 403);
  assert.equal(result.body.code, 'AI_CONSENT_REQUIRED');
});

test('returns provider answer and prevents intermediary caching', async () => {
  const result = await request({
    service: {
      ask: async () => ({
        answer: 'Talk with a clinician.',
        disclaimer: DISCLAIMER,
        model: 'configured-model',
      }),
    },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.data.answer, 'Talk with a clinician.');
  assert.equal(result.cacheControl, 'no-store');
});

test('reports missing provider configuration instead of fake answers', async () => {
  const result = await request({
    service: {
      ask: async () => {
        throw new HealthAssistantError('NOT_CONFIGURED');
      },
    },
  });
  assert.equal(result.status, 503);
  assert.equal(result.body.success, false);
  assert.equal(result.body.data, undefined);
});

test('limits each authenticated user and reports retry delay', async () => {
  const limiter = createUserRateLimiter({ maxRequests: 1, windowMs: 60000 });
  const app = express();
  app.use('/limited', (req, res, next) => {
    req.auth = { uid: 'same-user' };
    return next();
  }, limiter, (_req, res) => res.status(200).end());
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/limited`;
    assert.equal((await fetch(url)).status, 200);
    const limited = await fetch(url);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  }
});
