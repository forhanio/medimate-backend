'use strict';

const { withTransaction } = require('../database/transaction');

async function processPrescriptionFileDeletion(storage, transaction = withTransaction) {
  return transaction(async (db) => {
    const { rows: [pending] } = await db.query(`
      SELECT q.file_key, EXISTS (
        SELECT 1 FROM public.prescriptions AS pr WHERE pr.file_key = q.file_key
      ) AS still_referenced
      FROM medimate_private.prescription_file_deletions AS q
      WHERE q.next_attempt_at <= NOW()
      ORDER BY q.next_attempt_at, q.queued_at
      LIMIT 1 FOR UPDATE OF q SKIP LOCKED
    `);
    if (!pending) return 'empty';

    if (!pending.still_referenced) {
      try {
        await storage.remove(pending.file_key);
      } catch (error) {
        if (error?.code !== 'ENOENT') {
          await db.query(`
            UPDATE medimate_private.prescription_file_deletions
            SET next_attempt_at = NOW() + INTERVAL '5 minutes'
            WHERE file_key = $1
          `, [pending.file_key]);
          return 'retry';
        }
      }
    }

    await db.query(
      'DELETE FROM medimate_private.prescription_file_deletions WHERE file_key = $1',
      [pending.file_key]
    );
    return 'processed';
  });
}

function startPrescriptionFileDeletionWorker(storage) {
  let active = true;
  let timer;

  async function run() {
    let delay = 1000;
    try {
      const result = await processPrescriptionFileDeletion(storage);
      if (result === 'empty') delay = 15000;
      if (result === 'retry') console.warn('MediMate prescription file removal scheduled for retry');
    } catch {
      console.error('MediMate prescription file deletion queue unavailable');
      delay = 60000;
    }
    if (active) timer = setTimeout(run, delay).unref();
  }

  timer = setTimeout(run, 1000).unref();
  return () => {
    active = false;
    clearTimeout(timer);
  };
}

module.exports = { processPrescriptionFileDeletion, startPrescriptionFileDeletionWorker };
