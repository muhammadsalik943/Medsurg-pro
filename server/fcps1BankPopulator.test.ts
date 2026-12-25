import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { populateFcps1OneLinerBank } from './fcps1BankPopulator.ts';
import { QuestionBankStore } from './questionBankStore.ts';
import { FCPS1_ONELINER_SUBJECTS, FCPS1_ONELINER_TARGET_TOTAL } from '../src/data/fcps1OneLinerPlan.ts';

test('populateFcps1OneLinerBank inserts exact 10,000 unique verified one-liners across all 15 subjects and persists on disk', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medsurge-fcps1-populator-'));
  const dbPath = path.join(tmpDir, 'bank.json');

  try {
    const store = new QuestionBankStore(dbPath);
    const report = await populateFcps1OneLinerBank(store, { batchSize: 400 });

    assert.equal(report.targetTotal, FCPS1_ONELINER_TARGET_TOTAL);
    assert.equal(report.afterPublished, 10000);
    assert.equal(report.remaining, 0);
    assert.equal(report.duplicates, 0);
    assert.equal(report.invalid, 0);
    assert.ok(report.batchesProcessed >= 20);

    assert.equal(report.verifiedBySubject.length, 15);
    for (const spec of FCPS1_ONELINER_SUBJECTS) {
      const row = report.verifiedBySubject.find((s) => s.subject === spec.subject);
      assert.ok(row, `Missing subject ${spec.subject}`);
      assert.equal(row.published, spec.target, `Mismatch for ${spec.subject}`);
    }

    const statsAfter = store.getFcps1OneLinerStats();
    assert.equal(statsAfter.published, 10000);
    assert.equal(statsAfter.duplicatesBlocked, 0);
    assert.equal(statsAfter.autoGenState.activeSection, 'Completed (10,000)');

    // Idempotent second pass
    const secondPass = await populateFcps1OneLinerBank(store, { batchSize: 400 });
    assert.equal(secondPass.inserted, 0);
    assert.equal(secondPass.afterPublished, 10000);

    // Reload from disk and verify full persistence
    const reloadedStore = new QuestionBankStore(dbPath);
    const reloadedStats = reloadedStore.getFcps1OneLinerStats();
    assert.equal(reloadedStats.published, 10000);
    assert.equal(reloadedStats.remaining, 0);

    const ophQuery = reloadedStore.queryFcps1OneLiners({ subject: 'Ophthalmology', page: 1, pageSize: 20 });
    assert.equal(ophQuery.total, 350);
    const entQuery = reloadedStore.queryFcps1OneLiners({ subject: 'ENT', page: 1, pageSize: 20 });
    assert.equal(entQuery.total, 300);
    const behQuery = reloadedStore.queryFcps1OneLiners({
      subject: 'Behavioural Sciences',
      page: 1,
      pageSize: 20,
    });
    assert.equal(behQuery.total, 300);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('populateFcps1OneLinerBank retries failed batches automatically and converges to 10,000', async () => {
  const store = new QuestionBankStore(null);
  let failuresRemaining = 2;

  const report = await populateFcps1OneLinerBank(store, {
    batchSize: 500,
    maxRetries: 3,
    insertBatchFn: (batch, source) => {
      if (failuresRemaining > 0) {
        failuresRemaining--;
        throw new Error('Simulated transient disk write error');
      }
      return store.addOneLinerBatch(batch, source);
    },
  });

  assert.equal(report.retriesUsed, 2);
  assert.equal(report.afterPublished, 10000);
  assert.equal(report.remaining, 0);
  assert.equal(report.duplicates, 0);
});
