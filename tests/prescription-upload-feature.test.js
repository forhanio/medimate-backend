'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  isLocalPrescriptionUploadEnabled,
  isPrescriptionUploadEnabled,
} = require('../src/config/prescription-upload-feature');

const {
  createPrescriptionRouter,
} = require('../src/routes/prescription.routes');

const {
  PrescriptionUploadError,
} = require('../src/services/prescription-upload.service');

const patientId = '123e4567-e89b-42d3-a456-426614174000';

const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
);

function localOptions(overrides = {}) {
  return {
    nodeEnv: 'development',
    enabled: 'true',
    host: '127.0.0.1',
    ...overrides,
  };
}

async function withServer({
  enabled,
  uploadBehavior,
}, callback) {
  let authCount = 0;
  let serviceCount = 0;

  const authMiddleware = (req, res, next) => {
    authCount += 1;

    if (req.get('authorization') !== 'Bearer valid') {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    req.auth = {
      uid: 'synthetic-firebase-uid',
    };

    next();
  };

  const service = {
    async upload(input) {
      serviceCount += 1;

      if (uploadBehavior) {
        return uploadBehavior(input);
      }

      assert.equal(
        input.firebaseUid,
        'synthetic-firebase-uid'
      );

      assert.equal(input.upload.patientId, patientId);

      return {
        id: 'synthetic-prescription',
        patient_profile_id: patientId,
        mime_type: 'application/pdf',
      };
    },
  };

  const router = createPrescriptionRouter({
    authMiddleware,
    uploadEnabled: enabled,
    uploadService: service,
    findUser: async () => ({
      id: 'synthetic-user',
    }),
    findPatient: async () => ({
      id: patientId,
    }),
    repository: {
      async listPrescriptionsForPatient() {
        return [];
      },
      async findPrescriptionByIdForUser() {
        return null;
      },
    },
  });

  const app = express();

  app.use('/api/prescriptions', router);

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1');

    listener.once(
      'listening',
      () => resolve(listener)
    );

    listener.once('error', reject);
  });

  try {
    await callback({
      url:
        `http://127.0.0.1:${server.address().port}` +
        '/api/prescriptions',

      get authCount() {
        return authCount;
      },

      get serviceCount() {
        return serviceCount;
      },
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) =>
        error ? reject(error) : resolve()
      );
    });
  }
}

function makeForm({
  mimeType = 'application/pdf',
} = {}) {
  const form = new FormData();

  form.set('patient_id', patientId);

  form.append(
    'file',
    new Blob([pdf], { type: mimeType }),
    'synthetic.pdf'
  );

  return form;
}

async function post(url, {
  token = 'valid',
  form = makeForm(),
} = {}) {
  const headers = {};

  if (token !== null) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: form,
  });

  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
}

test('upload flag is disabled without opt-in', () => {
  assert.equal(
    isLocalPrescriptionUploadEnabled(
      localOptions({ enabled: 'false' })
    ),
    false
  );
});

test('upload flag rejects production environment', () => {
  assert.equal(
    isLocalPrescriptionUploadEnabled(
      localOptions({ nodeEnv: 'production' })
    ),
    false
  );
});

test('upload flag rejects non-loopback hosts', () => {
  for (const host of [
    '0.0.0.0',
    'localhost',
    '192.168.1.10',
  ]) {
    assert.equal(
      isLocalPrescriptionUploadEnabled(
        localOptions({ host })
      ),
      false
    );
  }
});

test('upload flag allows explicit loopback development', () => {
  assert.equal(
    isLocalPrescriptionUploadEnabled(localOptions()),
    true
  );

  assert.equal(
    isLocalPrescriptionUploadEnabled(
      localOptions({ host: '::1' })
    ),
    true
  );
});

test('staging and production uploads are opt-in and ignore the local flag', () => {
  for (const nodeEnv of ['staging', 'production']) {
    assert.equal(
      isPrescriptionUploadEnabled({
        nodeEnv,
        enabled: 'false',
        localEnabled: 'true',
        host: '127.0.0.1',
      }),
      false
    );

    assert.equal(
      isPrescriptionUploadEnabled({
        nodeEnv,
        enabled: 'true',
        localEnabled: 'false',
        host: '0.0.0.0',
      }),
      true
    );
  }
});

test('development upload remains restricted to the existing local flag and loopback', () => {
  assert.equal(
    isPrescriptionUploadEnabled({
      nodeEnv: 'development',
      enabled: 'true',
      localEnabled: 'false',
      host: '127.0.0.1',
    }),
    false
  );

  assert.equal(
    isPrescriptionUploadEnabled({
      nodeEnv: 'development',
      enabled: 'false',
      localEnabled: 'true',
      host: '0.0.0.0',
    }),
    false
  );

  assert.equal(
    isPrescriptionUploadEnabled({
      nodeEnv: 'development',
      enabled: 'false',
      localEnabled: 'true',
      host: '127.0.0.1',
    }),
    true
  );
});

test('disabled POST remains unavailable while GET works', async () => {
  await withServer({ enabled: false }, async (server) => {
    const response = await fetch(
      `${server.url}?patient_id=${patientId}`,
      {
        headers: {
          Authorization: 'Bearer valid',
        },
      }
    );

    assert.equal(response.status, 200);

    const upload = await post(server.url);

    assert.equal(upload.status, 404);
    assert.equal(server.serviceCount, 0);
  });
});

test('enabled POST accepts synthetic PDF and returns 201', async () => {
  await withServer({ enabled: true }, async (server) => {
    const result = await post(server.url);

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(server.serviceCount, 1);
    assert.equal(
      JSON.stringify(result.body).includes('file_key'),
      false
    );
  });
});

test('authentication rejects upload before service', async () => {
  await withServer({ enabled: true }, async (server) => {
    const result = await post(server.url, {
      token: null,
    });

    assert.equal(result.status, 401);
    assert.equal(server.serviceCount, 0);
  });
});

test('multipart mismatch rejects upload before service', async () => {
  await withServer({ enabled: true }, async (server) => {
    const result = await post(server.url, {
      form: makeForm({
        mimeType: 'image/png',
      }),
    });

    assert.equal(result.status, 422);
    assert.equal(server.serviceCount, 0);
  });
});

test('upload ownership failures return safe 404', async () => {
  await withServer({
    enabled: true,
    uploadBehavior: async () => {
      throw new PrescriptionUploadError(
        'PATIENT_NOT_FOUND',
        404
      );
    },
  }, async (server) => {
    const result = await post(server.url);

    assert.equal(result.status, 404);
    assert.equal(result.body.success, false);
    assert.equal(server.serviceCount, 1);
  });
});
