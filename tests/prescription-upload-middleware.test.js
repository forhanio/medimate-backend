'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const {
  parsePrescriptionUpload,
} = require('../src/middleware/prescription-upload.middleware');

const patientId = '123e4567-e89b-42d3-a456-426614174000';

const pdf = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n'
);

async function withServer(callback) {
  const app = express();

  // Test-only endpoint. Not registered in production app.
  app.post(
    '/test-upload',
    parsePrescriptionUpload,
    (req, res) => {
      const upload = req.prescriptionUpload;

      res.status(200).json({
        success: true,
        patientId: upload.patientId,
        mimeType: upload.mimeType,
        size: upload.size,
        prescriptionDate: upload.prescriptionDate,
      });
    }
  );

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1');
    listener.once('listening', () => resolve(listener));
    listener.once('error', reject);
  });

  try {
    const url =
      `http://127.0.0.1:${server.address().port}/test-upload`;

    await callback(url);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) =>
        error ? reject(error) : resolve()
      );
    });
  }
}

function makeForm({
  patient = patientId,
  file = pdf,
  mime = 'application/pdf',
  filename = 'synthetic.pdf',
} = {}) {
  const form = new FormData();

  form.set('patient_id', patient);

  if (file !== null) {
    form.append(
      'file',
      new Blob([file], { type: mime }),
      filename
    );
  }

  return form;
}

test('accepts a bounded synthetic PDF upload', async () => {
  await withServer(async (url) => {
    const form = makeForm();
    form.set('prescription_date', '2026-11-15');

    const response = await fetch(url, {
      method: 'POST',
      body: form,
    });

    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.patientId, patientId);
    assert.equal(body.mimeType, 'application/pdf');
    assert.equal(body.size, pdf.length);
    assert.equal(body.prescriptionDate, '2026-11-15');
    assert.equal(Object.hasOwn(body, 'buffer'), false);
  });
});

test('rejects non-multipart requests', async () => {
  await withServer(async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: '{}',
    });

    assert.equal(response.status, 415);
  });
});

test('rejects missing prescription files', async () => {
  await withServer(async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      body: makeForm({ file: null }),
    });

    assert.equal(response.status, 400);
  });
});

test('rejects patient ID spoofing fields', async () => {
  await withServer(async (url) => {
    const form = makeForm();
    form.set('user_id', 'forged');

    const response = await fetch(url, {
      method: 'POST',
      body: form,
    });

    assert.equal(response.status, 400);
  });
});

test('rejects MIME and signature mismatch', async () => {
  await withServer(async (url) => {
    const response = await fetch(url, {
      method: 'POST',
      body: makeForm({ mime: 'image/png' }),
    });

    assert.equal(response.status, 422);
  });
});

test('rejects multiple uploaded files', async () => {
  await withServer(async (url) => {
    const form = makeForm();

    form.append(
      'file',
      new Blob([pdf], { type: 'application/pdf' }),
      'second.pdf'
    );

    const response = await fetch(url, {
      method: 'POST',
      body: form,
    });

    assert.equal(response.status, 400);
  });
});

test('rejects files exceeding 10 MiB', async () => {
  await withServer(async (url) => {
    const oversized = Buffer.alloc(
      10 * 1024 * 1024 + 1,
      0x41
    );

    pdf.copy(oversized, 0);

    const response = await fetch(url, {
      method: 'POST',
      body: makeForm({ file: oversized }),
    });

    assert.equal(response.status, 413);
  });
});
